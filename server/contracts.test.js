import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startFixture } from './fixture.js';

const demo = '/api/matches/demo';
const fan = { name: 'Test Fan', email: 'fan@example.org', password: 'long-passphrase', role: 'admin' };
const browser = { 'X-Krikbuzz-Session': 'cookie' };

async function fixture(t) {
  const { base, stop } = await startFixture();
  t.after(stop);
  async function api(path, status, body, headers = {}) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, status, path);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    const data = await response.json();
    if (status >= 400) assert.equal(typeof data.error, 'string');
    if (status === 429) assert(Number(response.headers.get('retry-after')) > 0);
    return { data, headers: response.headers };
  }
  return { api, ws: base.replace('http:', 'ws:') + '/ws?matchId=demo&since=' };
}

function delivery(b, seq) {
  assert.equal(b.seq, seq);
  assert.equal(b.match_id, 'demo');
  assert(Number.isSafeInteger(b.game) && [1, 2].includes(b.innings));
  assert(Number.isFinite(Date.parse(b.created_at)));
  assert.equal(typeof b.commentary, 'string');
  assert.equal(b.scoreboard.runs, b.total_runs);
  assert.equal(b.scoreboard.wickets, b.total_wickets);
  assert.equal(b.scoreboard.over, b.overs);
  assert.match(b.overs, /^\d+\.[0-5]$/);
  for (const field of ['runs', 'extras', 'total_runs', 'total_wickets', 'over', 'ball'])
    assert(Number.isSafeInteger(b[field]), field);
}

test('HTTP match snapshots, errors and ordered replay satisfy the public contract', async (t) => {
  const { api } = await fixture(t);
  const { data: [match] } = await api('/api/matches', 200);
  assert.equal(match.id, 'demo');
  assert.deepEqual(Object.keys(match.next).sort(), ['game', 'innings', 'over']);
  const { data } = await api(demo + '/state', 200);
  for (const key of ['balls', 'leaders', 'chat']) assert(Array.isArray(data[key]));
  const { data: { balls } } = await api(demo + '/balls?since=' + (match.seq - 2), 200);
  assert(balls.length >= 2);
  balls.forEach((b, i) => delivery(b, match.seq - 1 + i));
  await api(demo + '/balls?since=-1', 400);
  await api('/api/matches/unknown/state', 404);
  await api(demo + '/predictions', 401, match.next);
  await api(demo + '/chat', 401, { text: 'Hello' });
});

test('WS replay precedes ready and live handoff, invalid cursors close with 1008',
  { timeout: 40000 }, async (t) => {
    const { api, ws } = await fixture(t);
    const { data: [match] } = await api('/api/matches', 200);
    const bad = new WebSocket(ws + '-1');
    assert.equal((await once(bad, 'close'))[0], 1008);
    const socket = new WebSocket(ws + (match.seq - 3));
    try {
      const frames = [];
      await new Promise((resolve, reject) => {
        let ready = false;
        const timer = setTimeout(() => reject(Error('No live handoff')), 10000);
        timer.unref();
        socket.on('error', reject);
        socket.on('message', (raw) => {
          const m = JSON.parse(raw);
          if (m.type === 'ready') ready = true;
          else if (m.type !== 'ball') return;
          frames.push(m);
          if (ready && m.type === 'ball') {
            clearTimeout(timer);
            resolve();
          }
        });
      });
      const marker = frames.findIndex((m) => m.type === 'ready');
      assert(marker >= 3);
      frames.slice(0, marker).forEach((b, i) => delivery(b, match.seq - 2 + i));
      assert.deepEqual(frames[marker], { type: 'ready', seq: frames[marker - 1].seq });
      delivery(frames[marker + 1], frames[marker].seq + 1);
    } finally {
      socket.terminate();
    }
  });

test('cookie sessions require the browser header, enforce roles and revoke on logout', async (t) => {
  const { api } = await fixture(t);
  const { data, headers } = await api('/api/auth/signup', 200, fan, browser);
  assert.equal(data.user.role, 'fan');
  assert.equal(data.token, undefined);
  const cookie = headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.match(cookie, /Path=\/api/);
  const auth = { ...browser, Cookie: cookie.split(';')[0] };
  assert.deepEqual((await api('/api/auth/me', 200, undefined, auth)).data, data.user);
  await api('/api/auth/me', 401, undefined, { Cookie: auth.Cookie });
  await api(demo + '/simulate', 403, {}, auth);
  await api('/api/auth/logout', 403, {}, { Cookie: auth.Cookie });
  await api('/api/auth/logout', 200, {}, auth);
  await api('/api/auth/me', 401, undefined, auth);
  const login = await api('/api/auth/login', 200, fan, browser);
  assert.notEqual(login.headers.get('set-cookie').split(';')[0], auth.Cookie);
});

test('signup, login and AI question limits are independent, with retry information', async (t) => {
  const { api } = await fixture(t);
  const { data: { token } } = await api('/api/auth/signup', 200, fan);
  assert.equal(typeof token, 'string');
  const short = { ...fan, password: '123456789' };
  for (let i = 0; i < 4; i++) await api('/api/auth/signup', 400, short);
  await api('/api/auth/signup', 429, short, { 'X-Forwarded-For': '192.0.2.1' });
  for (let i = 0; i < 10; i++) await api('/api/auth/login', 401, { email: 'unknown@example.org' });
  await api('/api/auth/login', 429, fan);
  const auth = { Authorization: 'Bearer ' + token };
  const body = { question: 'Who is the top scorer?' };
  for (let i = 0; i < 10; i++) {
    const { data } = await api(demo + '/ask', 200, body, auth);
    assert.match(data.answer, /leads the scoring/);
    assert(Number.isSafeInteger(data.seq));
    assert.equal(typeof data.overs, 'string');
  }
  await api(demo + '/ask', 429, body, auth);
  await api(demo + '/ask', 401, body);
});

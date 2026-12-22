import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { points } from './game.js';

async function until(predicate) {
  for (let n = 0; n < 350; n++) {
    if (predicate()) return;
    await delay(10);
  }
  throw Error('Timed out waiting for event');
}

// Two cold Node starts and a database restart can exceed 30s on busy Windows hosts.
// Keep the per-ball latency assertion independent of the process startup budget.
test('end-to-end API, replay, live fan-out and restart', { timeout: 120000 }, async (t) => {
  const sockets = [];
  const children = new Set();
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-'));
  const calls = [];
  const llm = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages } = JSON.parse(body);
    const prompt = messages[0].content;
    calls.push(prompt);
    let content = 'unknown';
    if (prompt.includes('commentator')) {
      await delay(1500);
      const { examples, current } = JSON.parse(messages[1].content);
      content = examples.find((line) => line !== current);
    }
    if (prompt.includes('Moderate'))
      content = messages[1].content.includes('test block') ? 'BLOCK' : 'OK';
    if (prompt.includes('fact key') && messages[1].content.includes('top scorer')) content = 'top';
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  llm.listen(0, '127.0.0.1');
  await once(llm, 'listening');
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    for (const child of children) {
      child.kill();
      await once(child, 'exit');
    }
    llm.closeAllConnections();
    llm.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  async function start() {
    const child = spawn(process.execPath, ['index.js'], {
      env: {
        ...process.env,
        PORT: '0',
        DB_PATH: join(dir, 'test.sqlite'),
        ADMIN_PASSWORD: 'admin-test',
        JWT_SECRET: '',
        REDIS_URL: process.env.TEST_REDIS_URL || '',
        LLM_API_KEY: 'test',
        LLM_API_BASE: 'http://127.0.0.1:' + llm.address().port,
      },
    });
    children.add(child);
    let log = '';
    child.stdout.on('data', (data) => {
      log += data;
    });
    child.stderr.on('data', (data) => {
      if (!String(data).includes('ExperimentalWarning')) process.stderr.write(data);
    });
    await until(() => log.includes('http://'));
    if (process.env.TEST_REDIS_URL) await until(() => log.includes('Redis fan-out ready'));
    return { base: log.match(/http:\/\/localhost:\d+/)[0], child };
  }
  let { base, child } = await start();
  const peer = process.env.TEST_REDIS_URL ? await start() : { base };
  const call = async (path, body, token, status = 200) => {
    const res = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, status, path + ' ' + JSON.stringify(data).slice(0, 120));
    return data;
  };
  const route = (path, ...args) => call('matches/demo/' + path, ...args);
  assert.deepEqual(await call('health'), { status: 'ok' });
  const fan = { email: 'a@example.org', name: 'Demo Fan', password: 'test-password', role: 'admin' };
  const signup = await call('auth/signup', fan);
  assert.equal(signup.user.role, 'fan');
  const { token } = await call('auth/login', fan);
  const admin = (await call('auth/login', { email: 'admin@krikbuzz.local', password: 'admin-test' }))
    .token;
  await route('simulate', {}, token, 403);
  await route('simulate', {}, null, 401);
  await call('matches/fake/chat', { text: 'hi' }, token, 404);
  const match = (await call('matches'))[0];
  const seq = match.seq;
  const pick = { ...match.next, bucket: '6-10' };
  await route('predictions', pick, token);
  await route('predictions', pick, token, 409);
  await route('predictions', { ...pick, over: match.current_over }, token, 409);
  function connect(since, url = base) {
    const socket = new WebSocket(url.replace('http', 'ws') + '/ws?matchId=demo&since=' + since);
    const stream = { balls: [], messages: [] };
    sockets.push(socket);
    socket.on('message', (data) => {
      const m = JSON.parse(data);
      if (m.type === 'ball') stream.balls.push({ ...m, received: Date.now() });
      else stream.messages.push(m);
    });
    return stream;
  }
  const streams = Array.from({ length: 24 }, (_, i) => connect(seq - 4, i % 2 ? peer.base : base));
  await until(() => streams.every((s) => s.messages.some((m) => m.type === 'ready')));
  const next = async () => (await route('simulate', {}, admin)).seq;
  const live = await next();
  await until(() => streams.every((s) => s.balls.at(-1)?.seq >= live));
  const elapsed = streams.map((s) => {
    const b = s.balls.find((x) => x.seq === live);
    return b.received - Date.parse(b.created_at);
  });
  t.diagnostic('24 local sockets, slow model, max latency ' + Math.max(...elapsed) + 'ms');
  assert(Math.max(...elapsed) < 1000);
  for (const s of streams) {
    s.balls.forEach((b, i) => {
      assert.equal(b.seq, seq - 3 + i);
      assert(b.commentary && b.scoreboard);
    });
  }
  const gap = connect(live - 3);
  await next();
  await until(() => gap.balls.length >= 4);
  assert.deepEqual(
    gap.balls.slice(0, 4).map((b) => b.seq),
    [live - 2, live - 1, live, live + 1],
  );
  const isDemo = (m) => m.type === 'chat' && m.sample === 1;
  await until(() => streams.every((s) => s.messages.some(isDemo)));
  const demo = streams[0].messages.find(isDemo);
  assert(demo.text && demo.user_name && demo.created_at);
  for (const s of streams) {
    assert.deepEqual(s.messages.filter((m) => isDemo(m) && m.id === demo.id), [demo]);
  }
  const history = (await route('chat')).messages;
  assert(history.some((m) => m.id === demo.id && m.text === demo.text && m.sample === 1));
  const topic = 'Who is the top scorer?';
  assert.match((await route('ask', { question: topic }, token)).answer, /leads the scoring/);
  assert.match(
    (await route('ask', { question: 'Who will win in 2040?' }, token)).answer,
    /can’t answer/,
  );
  await route('chat', { text: 'test block' }, token, 422);
  await route('chat', { text: 'you idiot' }, token, 422);
  const sender = (await call('auth/signup', { ...fan, email: 'b@example.org' })).token;
  for (let i = 0; i < 5; i++) await route('chat', { text: 'Great shot ' + i }, sender);
  await route('chat', { text: 'sixth' }, sender, 429);
  await until(() => streams.every((s) => s.messages.some(
    (m) => m.type === 'chat' && !m.sample && m.text === 'Great shot 4',
  )));
  for (let n = 0; n < 16; n++) {
    if ((await route('leaderboard')).length) break;
    await next();
  }
  const { balls } = await route('balls?since=' + seq);
  const last = balls.findLast((b) => b.over === pick.over);
  assert.equal((await route('leaderboard'))[0].total_points, points(pick.bucket, last.over_runs));
  assert(calls.some((c) => c.includes('commentator')) && calls.some((c) => c.includes('fact key')));
  const clock = Date.now();
  await until(() => streams[0].balls.at(-1).seq > balls.at(-1).seq);
  assert(Date.now() - clock < 3000);
  assert(streams[0].messages.some((m) => m.type === 'commentary'));
  if (process.env.TEST_REDIS_URL) return;
  child.kill();
  await once(child, 'exit');
  children.delete(child);
  ({ base } = await start());
  assert.equal((await call('auth/me', undefined, token)).name, fan.name);
  assert.equal((await route('chat')).messages.findLast((m) => !m.sample).text, 'Great shot 4');
  const persisted = (await route('balls?since=' + (last.seq - 1))).balls[0];
  assert.equal(persisted.total_runs, last.total_runs);
  assert.deepEqual(persisted.scoreboard, last.scoreboard);
  assert.equal((await route('leaderboard')).length, 1);
});

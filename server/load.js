import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { startFixture } from './fixture.js';
import { evaluate } from './metrics.js';

const [, , url, length = '12'] = process.argv;
const count = Number(length);
if (!Number.isSafeInteger(count) || count < 5 || count > 10000)
  throw Error('Choose between 5 and 10000 balls.');
const fixture = !url || url === '--local' ? await startFixture() : null;
const base = new URL(fixture?.base ?? url);
if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password)
  throw Error('Supply the HTTP(S) app URL without credentials.');
const errors = [];
const sockets = [];
let start = 0, recovered = false, replayed = 0;
const clients = Array.from({ length: 50 }, () => []);

async function head() {
  const res = await fetch(new URL('/api/matches', base), {
    signal: AbortSignal.timeout(10000), cache: 'no-store',
  });
  if (!res.ok) throw Error('Match API returned ' + res.status);
  const match = (await res.json()).find((item) => item.id === 'demo');
  if (!Number.isSafeInteger(match?.seq)) throw Error('Missing demo match sequence');
  return match.seq;
}

function connect(since, frames) {
  const endpoint = new URL('/ws?matchId=demo&since=' + since, base);
  endpoint.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(endpoint, { handshakeTimeout: 15000 });
  const stream = { ws, frames, cursor: since, ready: false, intentional: false };
  sockets.push(stream);
  ws.on('message', (data) => {
    const now = Date.now();
    try {
      const m = JSON.parse(data);
      if (m.type === 'ball') {
        if (!Number.isSafeInteger(m.seq)) throw Error('Invalid sequence');
        frames.push({ seq: m.seq, ms: now - Date.parse(m.created_at) });
        stream.cursor = m.seq;
      } else if (m.type === 'ready') {
        if (stream.ready || m.seq !== stream.cursor) throw Error('Invalid ready cursor');
        stream.ready = true;
        stream.replayed = frames.length;
      }
    } catch (error) {
      errors.push(error.message);
    }
  });
  ws.on('error', (e) => errors.push(e.message));
  ws.on('close', (code) => {
    if (!stream.intentional) errors.push('Unexpected socket close ' + code);
  });
  return stream;
}

async function until(predicate, timeout, description) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (errors.length) throw Error('WebSocket failure');
    if (Date.now() > deadline) throw Error('Timed out waiting for ' + description);
    await sleep(25);
  }
}

try {
  const since = await head();
  const streams = clients.map((frames) => connect(since, frames));
  // A separate probe keeps all 50 measured clients continuously subscribed.
  const probe = connect(since, []);
  await until(() => sockets.every((s) => s.ready), 20000, 'ready');
  start = await head();
  probe.intentional = true;
  probe.ws.terminate();
  const cursor = probe.cursor;
  await until(() => streams.some((s) => s.cursor >= cursor + 3), 20000, 'three missed balls');
  const resume = connect(cursor, []);
  await until(() => resume.ready && resume.frames.length > resume.replayed, 20000, 'replay and live handoff');
  replayed = resume.replayed;
  recovered = replayed >= 3 && resume.frames.every((b, i) => b.seq === cursor + i + 1);
  const end = start + count;
  // Check the server independently so a dropped final event cannot shrink the sample.
  const deadline = Date.now() + count * 5000 + 15000;
  while (await head() < end) {
    if (Date.now() > deadline) throw Error('Match stopped advancing');
    await sleep(1000);
  }
  await sleep(1200);
} catch (error) {
  errors.push(error.message);
} finally {
  for (const s of sockets) {
    s.intentional = true;
    s.ws.terminate();
  }
  await fixture?.stop();
}
const report = evaluate(clients, start, count, recovered, errors);
console.log(JSON.stringify({ origin: base.origin, firstSeq: start + 1, replayed, ...report }, null, 2));
if (report.result !== 'PASS') process.exitCode = 1;

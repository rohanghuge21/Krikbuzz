import { WebSocketServer } from 'ws';
import { since, latest, get, all, run } from './db.js';

export function hub(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const send = (ws, data) => {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 2 ** 20) return ws.terminate();
    ws.send(data);
  };
  function broadcast(message) {
    const data = JSON.stringify(message);
    for (const ws of wss.clients) {
      if (!ws.ready) continue;
      if (message.type === 'ball') {
        if (ws.cursor >= message.seq) continue;
        ws.cursor = message.seq;
      }
      send(ws, data);
    }
  }

  // Drain the durable log in bounded batches before admitting this socket to fan-out.
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://localhost').searchParams;
    ws.on('error', () => ws.terminate());
    const n = Number(q.get('since') || 0);
    if (
      (q.get('matchId') || 'demo') !== 'demo' ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n > latest().seq
    ) {
      return ws.close(1008, 'Invalid match or cursor');
    }
    ws.cursor = n;
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    function replay() {
      if (ws.readyState !== 1) return;
      if (ws.bufferedAmount > 262144) return setTimeout(replay, 25);
      const rows = since(ws.cursor, 128);
      for (const b of rows) {
        send(ws, JSON.stringify({ type: 'ball', ...b }));
        ws.cursor = b.seq;
      }
      if (rows.length === 128) return setImmediate(replay);
      ws.ready = true;
      send(ws, JSON.stringify({ type: 'ready', seq: ws.cursor }));
    }
    replay();
  });
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 15000).unref();

  let cursor = latest().seq;
  function drain() {
    for (const b of since(cursor)) {
      broadcast({ type: 'ball', ...b });
      cursor = b.seq;
    }
  }
  let publisher;
  // Redis wakes peers immediately. Retain a short event log so chat, commentary
  // and ranking changes can also recover after a transient broker disconnect.
  let eventId = get('SELECT coalesce(max(id),0) id FROM events').id;
  function refresh() {
    drain();
    for (const row of all('SELECT * FROM events WHERE id>? ORDER BY id', eventId)) {
      broadcast(JSON.parse(row.data));
      eventId = row.id;
    }
  }
  const channel = process.env.REDIS_CHANNEL || 'krikbuzz:demo';
  if (process.env.REDIS_URL) {
    import('redis')
      .then(async ({ createClient }) => {
        publisher = createClient({ url: process.env.REDIS_URL });
        const subscriber = publisher.duplicate();
        for (const c of [publisher, subscriber]) c.on('error', (e) => console.error('Redis', e.message));
        await Promise.all([publisher.connect(), subscriber.connect()]);
        await subscriber.subscribe(channel, refresh);
        console.log('Redis fan-out ready');
      })
      .catch(console.error);
    // Recover missed pub/sub signals after a Redis disconnect.
    setInterval(refresh, 350).unref();
  }
  return (message) => {
    if (!process.env.REDIS_URL) {
      if (message.type === 'ball') drain();
      else broadcast(message);
      return;
    }
    if (message.type !== 'ball') {
      const { lastInsertRowid: id } = run(
        'INSERT INTO events(data) VALUES (?)',
        JSON.stringify(message),
      );
      if (id % 100 === 0) run('DELETE FROM events WHERE id<=?', id - 1000);
    }
    refresh();
    if (publisher?.isReady) publisher.publish(channel, message.type).catch(console.error);
  };
}

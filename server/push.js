import * as webpush from 'web-push';
import { config, run, all } from './db.js';
const keys = JSON.parse(config('push', () => JSON.stringify(webpush.generateVAPIDKeys())));
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.local',
  keys.publicKey,
  keys.privateKey,
);
export function pushRoutes(app) {
  app.get('/api/push/key', (_, res) => res.json({ key: keys.publicKey }));
  app.post('/api/push', (req, res) => {
    const { endpoint, keys } = req.body;
    let url;
    try {
      url = new URL(endpoint);
    } catch {
      /* invalid subscription */
    }
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com|([\w.-]+\.)?push\.apple\.com)$/.test(
        url.hostname,
      ) ||
      typeof keys?.auth !== 'string' ||
      typeof keys?.p256dh !== 'string'
    )
      return res.status(400).json({ error: 'Unsupported push subscription' });
    run(
      'INSERT OR REPLACE INTO subscriptions VALUES (?,?)',
      endpoint,
      JSON.stringify({ endpoint, keys }),
    );
    res.json({ ok: true });
  });
  app.delete('/api/push', (req, res) => {
    run('DELETE FROM subscriptions WHERE endpoint=?', String(req.body.endpoint));
    res.json({ ok: true });
  });
}
export async function notify(b) {
  const payload = JSON.stringify({
    body:
      b.batsman +
      ' out! ' +
      b.scoreboard.batting +
      ' ' +
      b.total_runs +
      '/' +
      b.total_wickets +
      ' (' +
      b.overs +
      ')',
  });
  const queue = all('SELECT * FROM subscriptions');
  async function worker() {
    while (queue.length) {
      const row = queue.pop();
      try {
        await webpush.sendNotification(JSON.parse(row.data), payload, { TTL: 60, timeout: 5000 });
      } catch (error) {
        if ([404, 410].includes(error.statusCode))
          run('DELETE FROM subscriptions WHERE endpoint=?', row.endpoint);
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
}

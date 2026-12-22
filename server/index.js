import './env.js';
import express from 'express';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  get,
  run,
  all,
  transaction,
  latest,
  snapshot,
  since,
  chats,
  leaders,
  inningsBalls,
  secret,
  save,
  recap,
} from './db.js';
import { deliver, nextOver, buckets, points, roll } from './game.js';
import { askMatch, moderateText, commentary, summary } from './llm.js';
import { hub } from './hub.js';
import { pushRoutes, notify } from './push.js';
import { demoReaction } from './fanChat.js';

const app = express();
const hops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isSafeInteger(hops) || hops < 0) throw Error('Invalid TRUST_PROXY_HOPS');
if (hops) app.set('trust proxy', hops);
app.use('/api', (_, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
const server = createServer(app);
const publish = hub(server);
app.use(express.json({ limit: '8kb' }));
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, status, error) => res.status(status).json({ error });
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const path = '/api/matches/:id';
app.get('/api/health', (_, res) => res.json({ status: 'ok' }));
pushRoutes(app);

function throttle(action, limit) {
  return (req, res, next) => {
    const scope = action + ':' + (req.user?.id ?? req.ip);
    const retry = transaction(() => {
      const now = Date.now();
      run('DELETE FROM limits WHERE time<=?', now - 60000);
      const { n, first } = get('SELECT count(*) n,min(time) first FROM limits WHERE scope=?', scope);
      if (n >= limit) return Math.ceil((first + 60000 - now) / 1000);
      run('INSERT INTO limits VALUES (?,?)', scope, now);
      return 0;
    });
    if (!retry) return next();
    res.set('Retry-After', String(retry));
    return bad(res, 429, 'Too many attempts. Try again in ' + retry + ' seconds.');
  };
}

// Custom header requires a same-origin client. Cross-origin preflights are not enabled.
const browser = (req) => req.get('X-Krikbuzz-Session') === 'cookie';
const digest = (key) => createHash('sha256').update(key).digest('hex');
const cookieOptions = (req) => ({
  httpOnly: true, sameSite: 'strict', path: '/api',
  secure: req.secure || !['localhost', '127.0.0.1', '[::1]'].includes(req.hostname),
});
function cookieId(req) {
  const key = req.get('Cookie')?.match(/(?:^|;\s*)kb_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  return key ? digest(key) : null;
}
function auth(req, res, next) {
  const header = req.get('Authorization');
  let id;
  if (header) {
    try {
      id = jwt.verify(header.match(/^Bearer (.+)$/)[1], secret, { algorithms: ['HS256'] }).sub;
    } catch {
      return bad(res, 401, 'Sign in to continue.');
    }
  } else if (browser(req)) {
    id = get('SELECT user_id FROM sessions WHERE digest=? AND expires>?', cookieId(req), Date.now())?.user_id;
  }
  if (id) req.user = get('SELECT id,name,email,role FROM users WHERE id=?', id);
  if (!req.user) return bad(res, 401, 'Sign in to continue.');
  next();
}
function session(req, res, { id, name, email, role }) {
  const user = { id, name, email, role };
  if (!browser(req)) {
    const token = jwt.sign({ sub: String(id) }, secret, { expiresIn: '7d' });
    return res.json({ token, user });
  }
  const key = randomBytes(32).toString('hex');
  const maxAge = 7 * 86400000;
  transaction(() => {
    run('DELETE FROM sessions WHERE expires<=? OR digest=?', Date.now(), cookieId(req));
    run('INSERT INTO sessions VALUES (?,?,?)', digest(key), id, Date.now() + maxAge);
  });
  res.cookie('kb_session', key, { ...cookieOptions(req), maxAge }).json({ user });
}
app.post('/api/auth/logout', (req, res) => {
  if (!browser(req)) return bad(res, 403, 'Browser session header required.');
  run('DELETE FROM sessions WHERE digest=?', cookieId(req));
  res.clearCookie('kb_session', cookieOptions(req)).json({ ok: true });
});
app.post(
  '/api/auth/signup',
  throttle('signup', 5),
  wrap(async (req, res) => {
    const name = clean(req.body.name);
    const email = clean(req.body.email).toLowerCase();
    const { password } = req.body;
    if (
      !name ||
      name.length > 40 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      typeof password !== 'string' ||
      Array.from(password.trim()).length < 10 ||
      Buffer.byteLength(password) > 72
    )
      return bad(res, 400, 'Enter a name, valid email and password (at least 10 characters, up to 72 bytes).');
    if (email === 'admin@krikbuzz.local') return bad(res, 409, 'Reserved account.');
    const hash = await bcrypt.hash(password, 10);
    const result = run(
      "INSERT OR IGNORE INTO users(email,name,password_hash,role) VALUES (?,?,?,'fan')",
      email,
      name,
      hash,
    );
    if (!result.changes) return bad(res, 409, 'This email is already registered.');
    session(req, res, { id: result.lastInsertRowid, name, email, role: 'fan' });
  }),
);
app.post(
  '/api/auth/login',
  throttle('login', 10),
  wrap(async (req, res) => {
    const user = get('SELECT * FROM users WHERE email=?', clean(req.body.email));
    if (
      !user ||
      typeof req.body.password !== 'string' ||
      Buffer.byteLength(req.body.password) > 72 ||
      !(await bcrypt.compare(req.body.password, user.password_hash))
    )
      return bad(res, 401, 'Incorrect email or password.');
    session(req, res, user);
  }),
);
app.get('/api/auth/me', auth, (req, res) => res.json(req.user));
app.get('/api/matches', (_, res) => res.json([snapshot()]));
app.use(path, (req, res, next) =>
  req.params.id === 'demo' ? next() : bad(res, 404, 'Match not found.'),
);
app.get(path + '/balls', (req, res) => {
  const n = Number(req.query.since ?? 0);
  if (!Number.isSafeInteger(n) || n < 0) return bad(res, 400, 'Invalid sequence.');
  res.json({ balls: since(n) });
});
app.get(path + '/state', (_, res) => {
  const b = latest();
  const balls = all('SELECT data FROM balls WHERE game=? ORDER BY seq', b.game).map((r) =>
    JSON.parse(r.data),
  );
  res.json({ balls, chat: chats(), leaders: leaders(), summary: recap() });
});
app.get(path + '/predictions', auth, (req, res) => {
  const game = latest().game;
  res.json(
    all(
      'SELECT * FROM predictions WHERE user_id=? AND game>=? ORDER BY game,innings,over',
      req.user.id,
      game - 1,
    ),
  );
});
app.post(path + '/predictions', auth, (req, res) => {
  const { innings, over, bucket, game } = req.body;
  if (
    ![1, 2].includes(innings) ||
    !Number.isInteger(over) ||
    over < 1 ||
    over > 20 ||
    !buckets.includes(bucket)
  )
    return bad(res, 400, 'Invalid innings, over or bucket.');
  const accepted = transaction(() => {
    const next = nextOver(latest());
    if (innings !== next.innings || over !== next.over || (game != null && game !== next.game))
      return false;
    return run(
      'INSERT OR IGNORE INTO predictions VALUES (?,?,?,?,?,NULL)',
      next.game,
      innings,
      over,
      req.user.id,
      bucket,
    ).changes;
  });
  if (!accepted) return bad(res, 409, 'That over is locked or you already made a pick.');
  res.json({ ok: true, innings, over, bucket });
});
app.get(path + '/leaderboard', (_, res) => res.json(leaders()));
app.get(path + '/chat', (_, res) => res.json({ messages: chats() }));
app.post(
  path + '/chat',
  auth,
  wrap(async (req, res) => {
    const text = clean(req.body.text);
    if (!text || text.length > 300) return bad(res, 400, 'Enter 1–300 characters.');
    const user = req.user;
    const ok = transaction(() => {
      const now = Date.now();
      run('DELETE FROM attempts WHERE time<=?', now - 10000);
      if (get('SELECT count(*) n FROM attempts WHERE user_id=?', user.id).n >= 5) return false;
      return run('INSERT INTO attempts VALUES (?,?)', user.id, now);
    });
    if (!ok) return bad(res, 429, 'Slow down. Five messages per 10 seconds.');
    if (await moderateText(text)) return bad(res, 422, 'Message blocked. Keep the chat respectful.');
    const timestamp = new Date().toISOString();
    const result = run(
      'INSERT INTO messages(user_id,user_name,text,created_at) VALUES (?,?,?,?)',
      user.id,
      user.name,
      text,
      timestamp,
    );
    const message = get('SELECT * FROM messages WHERE id=?', result.lastInsertRowid);
    publish({ type: 'chat', ...message });
    res.json({ ok: true, message });
  }),
);
app.post(
  path + '/ask',
  auth,
  throttle('ask', 10),
  wrap(async (req, res) => {
    const q = clean(req.body.question);
    if (!q || q.length > 300) return bad(res, 400, 'Ask a question of up to 300 characters.');
    const b = latest();
    res.json({ answer: await askMatch(q, inningsBalls(b)), seq: b.seq, overs: b.overs });
  }),
);
app.post(path + '/simulate', auth, (req, res) => {
  if (req.user.role !== 'admin') return bad(res, 403, 'Admin only.');
  res.json({ ok: true, triggered: true, seq: tick(true).seq });
});
app.use('/api', (_, res) => bad(res, 404, 'Not found.'));
app.use(express.static(fileURLToPath(new URL('../client/dist/', import.meta.url))));
app.use((error, req, res, next) => {
  if (error.status) return bad(res, error.status, 'Invalid request.');
  console.error(error);
  bad(res, 500, 'Could not complete that request.');
});

async function enrich(b) {
  const line = await commentary(b);
  if (line !== b.commentary) {
    run("UPDATE balls SET data=json_set(data,'$.commentary',?) WHERE seq=?", line, b.seq);
    publish({ type: 'commentary', seq: b.seq, commentary: line });
  }
  if (b.ended) {
    const data = { game: b.game, innings: b.innings, ...(await summary(inningsBalls(b))) };
    run('INSERT INTO summaries VALUES (?,?,?)', b.game, b.innings, JSON.stringify(data));
    publish({ type: 'summary', summary: data });
  }
}

// BEGIN IMMEDIATE serializes simulator instances and prediction cutoffs.
function tick(force = false) {
  let reaction;
  const b = transaction(() => {
    const last = latest();
    if (!force && Date.now() - Date.parse(last.created_at) < 2500) return;
    const b = deliver(last, roll(!last.ended && last.freeHit));
    save(b);
    // Only the process that committed this ball may create its fan reaction.
    const demo = demoReaction(b, get('SELECT * FROM messages ORDER BY id DESC LIMIT 1'));
    if (demo) {
      reaction = get(
        'INSERT INTO messages(user_name,text,created_at,sample) VALUES (?,?,?,1) RETURNING *',
        demo.name, demo.text, b.created_at,
      );
      // Keep the latest 50 automated messages. Never prune fan submissions.
      run('DELETE FROM messages WHERE sample=1 AND id < (SELECT id FROM messages WHERE sample=1 ORDER BY id DESC LIMIT 1 OFFSET 49)');
    }
    if (b.ball === 6 || b.ended) {
      for (const bucket of buckets) {
        run(
          'UPDATE predictions SET points=? WHERE game=? AND innings=? AND over=? AND bucket=? AND points IS NULL',
          points(bucket, b.over_runs),
          b.game,
          b.innings,
          b.over,
          bucket,
        );
      }
    }
    return b;
  });
  if (!b) return;
  publish({ type: 'ball', seq: b.seq });
  if (reaction) publish({ type: 'chat', ...reaction });
  if (b.ball === 6 || b.ended) publish({ type: 'leaderboard', leaders: leaders() });
  setImmediate(() => {
    enrich(b).catch(console.error);
    if (b.wicket) notify(b).catch(console.error);
  });
  return b;
}
server.listen(Number(process.env.PORT || 4100), () => {
  console.log('Krikbuzz Live on http://localhost:' + server.address().port);
  setInterval(() => {
    try {
      tick();
    } catch (error) {
      console.error(error);
    }
  }, 150);
});

import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { deliver, nextOver } from './game.js';
import { lines, facts } from './llm.js';

const file = (name) => fileURLToPath(new URL(name, import.meta.url));
const sql = new DatabaseSync(process.env.DB_PATH || file('krikbuzz.sqlite'));
sql.exec(`
  PRAGMA busy_timeout=3000;
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE, password_hash TEXT, name TEXT, role TEXT);
  CREATE TABLE IF NOT EXISTS balls (seq INTEGER PRIMARY KEY, game INTEGER, innings INTEGER, data TEXT);
  CREATE INDEX IF NOT EXISTS by_innings ON balls(game,innings,seq);
  CREATE TABLE IF NOT EXISTS predictions (game INTEGER, innings INTEGER, over INTEGER, user_id INTEGER, bucket TEXT, points INTEGER,
    PRIMARY KEY (game,innings,over,user_id));
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, user_id INTEGER, user_name TEXT, text TEXT, created_at TEXT, sample INTEGER DEFAULT 0);
  CREATE INDEX IF NOT EXISTS sample_messages ON messages(id) WHERE sample=1;
  CREATE TABLE IF NOT EXISTS attempts (user_id INTEGER, time INTEGER);
  CREATE INDEX IF NOT EXISTS recent ON attempts(time);
  CREATE TABLE IF NOT EXISTS limits (scope TEXT, time INTEGER);
  CREATE INDEX IF NOT EXISTS limit_scope ON limits(scope,time);
  CREATE INDEX IF NOT EXISTS limit_time ON limits(time);
  CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER);
  CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  CREATE TABLE IF NOT EXISTS summaries (game INTEGER, innings INTEGER, data TEXT, PRIMARY KEY(game,innings));
  CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, data TEXT);
`);
export const get = (q, ...args) => sql.prepare(q).get(...args);
export const all = (q, ...args) => sql.prepare(q).all(...args);
export const run = (q, ...args) => sql.prepare(q).run(...args);
export function transaction(fn) {
  sql.exec('BEGIN IMMEDIATE');
  try {
    const value = fn();
    sql.exec('COMMIT');
    return value;
  } catch (error) {
    sql.exec('ROLLBACK');
    throw error;
  }
}
export function config(key, generate) {
  return transaction(() => {
    const saved = get('SELECT value FROM config WHERE key=?', key);
    if (saved) return saved.value;
    const value = generate();
    run('INSERT INTO config VALUES (?,?)', key, value);
    return value;
  });
}
export const secret = process.env.JWT_SECRET || config('secret', () => randomBytes(48).toString('hex'));
const parse = (row) => row && JSON.parse(row.data);
export const latest = () => parse(get('SELECT data FROM balls ORDER BY seq DESC LIMIT 1'));
export const since = (n, limit = -1) =>
  all('SELECT data FROM balls WHERE seq>? ORDER BY seq LIMIT ?', n, limit).map(parse);
export const inningsBalls = (b) =>
  all('SELECT data FROM balls WHERE game=? AND innings=? ORDER BY seq', b.game, b.innings).map(parse);
export const chats = () => all('SELECT * FROM messages ORDER BY id DESC LIMIT 50').reverse();
export const recap = () =>
  parse(get('SELECT data FROM summaries ORDER BY game DESC, innings DESC LIMIT 1'));
export const leaders = () =>
  all(`SELECT user_id,name,sum(points) AS total_points,count(points) AS overs FROM predictions
  JOIN users ON users.id=user_id WHERE points IS NOT NULL GROUP BY user_id ORDER BY total_points DESC, user_id LIMIT 100`);
export function snapshot() {
  const b = latest();
  return {
    id: 'demo',
    name: 'India vs Australia',
    status: 'live',
    team_a: 'India',
    team_b: 'Australia',
    current_innings: b.innings,
    current_over: b.over,
    current_ball: b.ball,
    total_runs: b.total_runs,
    total_wickets: b.total_wickets,
    seq: b.seq,
    scoreboard: b.scoreboard,
    game: b.game,
    next: nextOver(b),
  };
}
export function save(b) {
  b.commentary = lines(b)[b.seq % lines(b).length];
  run('INSERT INTO balls VALUES (?,?,?,?)', b.seq, b.game, b.innings, JSON.stringify(b));
}

// Preserve the old simulator's unversioned events in an archived game.
// New games start from valid lineups and keep sequence numbers monotonic.
function migrate() {
  const path = file('krikbuzz.json');
  if (process.env.DB_PATH || !existsSync(path)) return 0;
  const old = JSON.parse(readFileSync(path, 'utf8'));
  for (const u of old.users) {
    if (u.role === 'fan')
      run("INSERT OR IGNORE INTO users VALUES (?,?,?,?,'fan')", u.id, u.email, u.password_hash, u.name);
  }
  for (const b of old.balls)
    run('INSERT INTO balls VALUES (?,0,?,?)', b.seq, b.innings, JSON.stringify({ ...b, game: 0 }));
  for (const p of old.predictions)
    run(
      'INSERT OR IGNORE INTO predictions VALUES (0,?,?,?,?,?)',
      p.innings,
      p.over,
      p.user_id,
      p.bucket,
      p.scored ? p.points : null,
    );
  for (const c of old.chat)
    run(
      'INSERT INTO messages(user_id,user_name,text,created_at) VALUES (?,?,?,?)',
      c.user_id,
      c.user_name,
      c.text,
      c.created_at || null,
    );
  return old.balls.at(-1)?.seq || 0;
}

function seed() {
  if (latest()) return;
  const offset = migrate();
  let b;
  const outcomes = [0, 1, 4, 1, 0, 2, 1, 0, 1, 6, 0, 1, 2, 1, 0, 4, 1, 1, 0, 4, 0, 2, 1, 1];
  const first = [];
  for (let i = 0; i < 177; i++) {
    const result = [15, 44, 61, 79, 91, 108, 132, 159].includes(i) ? 'wicket' : outcomes[i % 24];
    b = deliver(b, result, Date.now() - (177 - i) * 2600);
    if (!i) b.seq += offset;
    save(b);
    if (b.innings === 1) first.push(b);
  }
  const data = facts(first);
  run(
    'INSERT INTO summaries VALUES (1,1,?)',
    JSON.stringify({
      game: 1,
      innings: 1,
      summary: data.score,
      highlights: [data.top, data.boundaries, data.rate],
    }),
  );
  for (const [name, text] of [
    ['Arjun Mehta', 'Nothing beats a packed Wankhede 🔥'],
    ['Priya Nair', 'That crowd is the 12th player 🇮🇳'],
    ['Sam Wilson', 'Come on Aussies! 🏏'],
  ]) {
    run('INSERT INTO messages(user_name,text,sample) VALUES (?,?,1)', name, text);
  }
}
transaction(seed);
if (process.env.ADMIN_PASSWORD) {
  const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 10);
  run(
    `INSERT INTO users(email,password_hash,name,role) VALUES ('admin@krikbuzz.local',?,'Admin','admin')
    ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash WHERE role='admin'`,
    hash,
  );
}

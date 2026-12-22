import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Table2,
  Zap,
  MapPin,
  ChevronDown,
  MessagesSquare,
  Send,
  Trophy,
  LockKeyhole,
  Target,
  Check,
  ArrowDown,
  Languages,
} from 'lucide-react';
import { api } from '../api';
import Timeline, { useTimeline } from './Timeline';
import { describeBall, languages } from '../commentary';

function Flag({ india }) {
  const star = (x, y, r) => (
    <polygon
      key={x}
      fill="white"
      points={Array.from({ length: 14 }, (_, i) => {
        const a = (i * Math.PI) / 7;
        const l = i % 2 ? r * 0.44 : r;
        return [x + l * Math.sin(a), y - l * Math.cos(a)].join(',');
      }).join(' ')}
    />
  );
  return (
    <svg aria-hidden="true" className="flag" viewBox="0 0 60 40">
      {india ? (
        <>
          <path fill="white" d="M0 0h60v40H0z" />
          <path fill="#ff9933" d="M0 0h60v13.33H0z" />
          <path fill="#139443" d="M0 26.67h60V40H0z" />
          <g stroke="#101686" fill="none">
            <circle cx="30" cy="20" r="5.5" />
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} strokeWidth=".34" transform={'rotate(' + 15 * i + ' 30 20)'} d="M30 15v10" />
            ))}
          </g>
        </>
      ) : (
        <>
          <path fill="#082886" d="M0 0h60v40H0z" />
          <path stroke="white" strokeWidth="4" d="M0 0l29 18M29 0L0 18" />
          <path stroke="#ec1939" strokeWidth="1.7" d="M0 0l29 18M29 0L0 18" />
          <path stroke="white" strokeWidth="6" d="M0 9h30M15 0v19" />
          <path stroke="#ec1939" strokeWidth="3.5" d="M0 9h30M15 0v19" />
          {star(15, 29, 7)}
          {star(45, 7, 3.5)}
          {star(36, 17, 3.5)}
          {star(55, 14, 3.5)}
          {star(46, 32, 3.5)}
          {star(50, 21, 2)}
        </>
      )}
    </svg>
  );
}
function result(b) {
  const left = 120 - b.legal_balls;
  if (b.ended) {
    if (!b.target) return 'India need ' + (b.total_runs + 1) + ' runs to win';
    if (b.total_runs >= b.target) return 'India win by ' + (10 - b.total_wickets) + ' wickets';
    return b.total_runs === b.target - 1
      ? 'Match tied'
      : 'Australia win by ' + (b.target - b.total_runs - 1) + ' runs';
  }
  if (b.target) return 'India need ' + (b.target - b.total_runs) + ' runs from ' + left + ' balls';
  return 'Australia batting first';
}
function Score({ balls, b, status, language }) {
  const first = balls.findLast((x) => x.innings === 1);
  return (
    <section className="score" aria-label={status === 'Replay' ? 'Replay scoreboard' : 'Live scoreboard'}>
      <div className="meta">
        <strong className={status === 'Live' ? 'live' : ''}>
          <i />
          {status}
        </strong>
        <span>
          T20 <em>•</em> Demo match
        </span>
        <span className="venue">
          <MapPin />
          Wankhede Stadium, Mumbai
        </span>
      </div>
      <div className="teams">
        {[b, b.innings === 2 ? first : null].map((x, i) => {
          const team = x?.scoreboard.batting || 'India';
          return (
            <div className={'team ' + (i ? 'other' : '')} key={team}>
              <Flag india={team === 'India'} />
              <span>
                {team}
                {!i && !b.ended && (
                  <svg className="bat" aria-label="Batting" viewBox="0 0 24 24">
                    <g transform="rotate(43 12 12)" fill="currentColor">
                      <rect x="8" y="7" width="8" height="16" rx="1.5" />
                      <rect x="10.5" y="0" width="3" height="8" rx=".7" />
                    </g>
                  </svg>
                )}
              </span>
              {x ? (
                <>
                  <b>
                    {x.total_runs}/{x.total_wickets}
                  </b>
                  <small>({x.overs} ov)</small>
                </>
              ) : (
                <small className="yet">Yet to bat</small>
              )}
            </div>
          );
        })}
      </div>
      <div className="situation">
        <strong>{result(b)}</strong>
        <div>
          CRR <b>{b.runRate}</b>
          {b.target && !b.ended && (
            <>
              {' '}
              <em>•</em> RRR{' '}
              <b>{(((b.target - b.total_runs) * 6) / (120 - b.legal_balls)).toFixed(2)}</b>
            </>
          )}
        </div>
      </div>
      <span className="sr" aria-live="polite">
        {b.scoreboard.batting} {b.total_runs} for {b.total_wickets} after {b.overs} overs.{' '}
        <span lang={language}>{describeBall(b, language)}</span>
      </span>
    </section>
  );
}

const outcome = (b) => (b.wicket ? 'W' : b.wide ? 'Wd' : b.no_ball ? 'Nb' : b.runs);
function Chip({ b }) {
  const value = outcome(b);
  return <span className={'chip c' + value}>{value}</span>;
}
function Feed({ balls, b, highlights, summary, language, jump }) {
  const [filter, change] = useState('All balls');
  const [count, more] = useState(16);
  const current = balls.filter((x) => x.over === b.over);
  const selected = balls
    .filter((x) =>
      highlights
        ? x.wicket || x.runs >= 4
        : filter === 'All balls' || (filter === 'Wickets' ? x.wicket : x.runs >= 4),
    )
    .reverse();
  return (
    <>
      {highlights ? (
        summary && (
          <div className="recap">
            <b>Last completed innings</b>
            <p>{summary.summary}</p>
            <ul>
              {summary.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <div className="over">
          <b>This over</b>
          <div className="chips">
            {current.map((x) => (
              <Chip b={x} key={x.seq} />
            ))}
            {Array.from({ length: b.ended ? 0 : 6 - b.ball }, (_, i) => (
              <span key={'dot' + i} className="empty" />
            ))}
          </div>
          <span className="overTotal">
            {b.over_runs} run{b.over_runs !== 1 ? 's' : ''}
          </span>
          <label className="filter">
            <select
              value={filter}
              onChange={(e) => change(e.target.value)}
              aria-label="Filter commentary"
            >
              <option>All balls</option>
              <option>Boundaries</option>
              <option>Wickets</option>
            </select>
            <ChevronDown />
          </label>
        </div>
      )}
      {!selected.length && (
        <p className="placeholder">
          No {highlights ? 'highlights' : filter.toLowerCase()} in this innings yet.
        </p>
      )}
      {selected.slice(0, count).map((x) => (
        <article className="delivery" key={x.seq}>
          <button className="ballTime" title="View on timeline"
            aria-label={'View delivery ' + x.seq + ' on timeline'} onClick={() => jump(x.seq)}>
            {x.over - 1}.{x.ball + (x.extras ? 1 : 0)}
          </button>
          <Chip b={x} />
          <div>
            <b>
              {x.bowler} <span>to</span> {x.batsman}
            </b>
            <p lang={language}>{describeBall(x, language)}</p>
          </div>
        </article>
      ))}
      {selected.length > count && (
        <button className="more link" onClick={() => more(count + 20)}>
          <ArrowDown />
          Earlier deliveries
        </button>
      )}
    </>
  );
}

function Scorecard({ balls }) {
  return [2, 1].map((n) => {
    const rows = balls.filter((x) => x.innings === n);
    const last = rows.at(-1);
    if (!last) return null;
    const bat = new Map(),
      bowl = new Map();
    for (const x of rows) {
      const player = bat.get(x.batsman) || [0, 0, 0, 0];
      player[0] += x.runs;
      player[1] += 1 - x.wide;
      player[2] += Number(x.runs === 4);
      player[3] += Number(x.runs === 6);
      bat.set(x.batsman, player);
      const stats = bowl.get(x.bowler) || [0, 0, 0];
      stats[0] += 1 - x.extras;
      stats[1] += x.runs + x.extras;
      stats[2] += x.wicket;
      bowl.set(x.bowler, stats);
    }
    if (!last.ended)
      for (const name of [last.striker, last.partner]) if (!bat.has(name)) bat.set(name, [0, 0, 0, 0]);
    return (
      <section className="cardStats" key={n}>
        <h3>
          {last.scoreboard.batting} · {last.total_runs}/{last.total_wickets} ({last.overs} ov)
        </h3>
        <table>
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
            </tr>
          </thead>
          <tbody>
            {[...bat].map(([name, stats]) => (
              <tr key={name}>
                <td>
                  {name}
                  {!last.ended && name === last.striker ? ' *' : ''}
                </td>
                {stats.map((s, i) => (
                  <td key={i}>{s}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td>Extras</td>
              <td colSpan="4">{rows.reduce((n, x) => n + x.extras, 0)}</td>
            </tr>
          </tbody>
        </table>
        <table>
          <thead>
            <tr>
              <th>Bowler</th>
              <th>O</th>
              <th>R</th>
              <th>W</th>
            </tr>
          </thead>
          <tbody>
            {[...bowl].map(([name, [l, r, w]]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>
                  {Math.floor(l / 6)}.{l % 6}
                </td>
                <td>{r}</td>
                <td>{w}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  });
}

function Prediction({ b, user, login, open }) {
  const [picks, set] = useState([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const next = b.over === 20 || b.ended;
  const over = next ? 1 : b.over + 1;
  const innings = next ? 3 - b.innings : b.innings;
  const game = b.game + Number(next && b.innings === 2);
  const pick = picks.find((p) => p.over === over && p.innings === innings && p.game === game);
  const recent = picks.findLast((p) => p.points != null);
  const closed = b.ended || b.ball === 6;
  useEffect(() => {
    let active = true;
    fail('');
    if (user)
      api('predictions')
        .then((rows) => {
          if (active) set(rows);
        })
        .catch((e) => fail(e.message));
    else set([]);
    return () => {
      active = false;
    };
  }, [user, game, innings, over, closed]);
  async function predict(bucket) {
    if (!user) return login();
    wait(true);
    fail('');
    try {
      const item = { game, innings, over, bucket };
      await api('predictions', item);
      set((p) => [...p, item]);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel predict">
      <h2>
        <Target /> Predict the over{' '}
        <button className="reward" onClick={() => open('Leaders')}>
          <Trophy />
          +10 pts
        </button>
      </h2>
      <p>
        How many runs in <b>over {over}</b>
        {next ? ' of the next innings' : ''}?
      </p>
      <div className="options">
        {['0-5', '6-10', '11+'].map((bucket) => (
          <button
            key={bucket}
            disabled={!!pick || busy}
            aria-pressed={pick?.bucket === bucket}
            onClick={() => predict(bucket)}
          >
            {pick?.bucket === bucket && <Check />}
            {bucket.replace('-', '–')}
          </button>
        ))}
      </div>
      <div className="lock">
        <LockKeyhole />
        {pick
          ? 'Prediction locked'
          : closed
            ? 'Locks on the next ball'
            : 'Locks in ' + (6 - b.ball) + ' legal ball' + (b.ball === 5 ? '' : 's')}
        {recent && (
          <span>
            Over {recent.over} · +{recent.points} pts
          </span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function Chat({ chat, user, login, status }) {
  const [text, type] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const log = useRef();
  const [readingAt, setReadingAt] = useState(null);
  const unread = readingAt == null ? 0 : chat.filter((m) => m.id > readingAt).length;
  useEffect(() => {
    if (readingAt == null) log.current.scrollTop = log.current.scrollHeight;
  }, [chat, readingAt]);
  async function send(e) {
    e.preventDefault();
    if (!user) return login();
    wait(true);
    fail('');
    try {
      await api('chat', { text });
      type('');
      setReadingAt(null);
      log.current.scrollTop = log.current.scrollHeight;
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel chat" id="chat">
      <h2>
        <MessagesSquare />
        Fan chat
        {unread > 0 && (
          <button className="newChat" onClick={() => setReadingAt(null)} aria-label="Jump to new messages">
            <ArrowDown /> {unread} new
          </button>
        )}
        <span className={'online ' + (status === 'Live' ? '' : 'away')}>
          <i />
          {status}
        </span>
      </h2>
      <div
        className="messages"
        role="log"
        ref={log}
        tabIndex="0"
        aria-label="Fan messages"
        onScroll={(e) => {
          const el = e.target;
          const follow = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          setReadingAt((id) => follow ? null : id ?? chat.at(-1)?.id ?? 0);
        }}
      >
        {!chat.length && <p>No messages yet. Start the conversation.</p>}
        {chat.map((c) => (
          <div className="message" key={c.id}>
            <span className={'avatar a' + (c.id % 5)}>
              {c.user_name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join('')
                .toUpperCase()}
            </span>
            <div>
              <b>{c.user_name}</b>
              <small>
                {c.sample ? <span className="demoTag">Demo</span> : null}
                {c.created_at && (
                  <time dateTime={c.created_at}>
                    {new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </time>
                )}
              </small>
              <p>{c.text}</p>
            </div>
          </div>
        ))}
      </div>
      <form className="composer" onSubmit={send}>
        <input
          value={text}
          onChange={(e) => type(e.target.value)}
          disabled={busy}
          aria-label="Message"
          maxLength={300}
          placeholder="Join the conversation…"
        />
        <button
          className="primary"
          aria-label="Send message"
          disabled={busy || (!!user && !text.trim())}
        >
          <Send />
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function MatchCentre({ state, status, user, login, open }) {
  const { balls: live, chat, summary } = state;
  const timeline = useTimeline(live);
  const { replay, index, seek } = timeline;
  const balls = replay ? live.slice(0, index + 1) : live;
  const b = balls.at(-1);
  const [language, setLanguage] = useState(() => {
    const saved = localStorage.getItem('kb_language');
    return Object.hasOwn(languages, saved) ? saved : 'en';
  });
  function jump(seq) {
    const target = live.findIndex((item) => item.seq === seq);
    if (target < 0) return;
    seek(target);
    document.getElementById('timeline').scrollIntoView({ block: 'center' });
  }
  const [tab, select] = useState('Commentary');
  const [chatVisible, visible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => visible(entry.isIntersecting));
    observer.observe(document.getElementById('chat'));
    return () => observer.disconnect();
  }, []);
  const current = balls.filter((x) => x.innings === b.innings);
  return (
    <>
      <Score {...{ balls, b, language }} status={replay ? 'Replay' : status} />
      <div className="layout">
        <Timeline balls={live} {...{ timeline, language, status }} />
        <section className="panel mainPanel">
          <div className="tabs">
            {[
              ['Commentary', Activity],
              ['Scorecard', Table2],
              ['Highlights', Zap],
            ].map(([name, Icon]) => (
              <button key={name} onClick={() => select(name)} aria-pressed={tab === name}>
                <Icon />
                {name}
              </button>
            ))}
            <label className="language">
              <Languages aria-hidden="true" />
              <select aria-label="Commentary language" value={language} onChange={(event) => {
                const value = event.target.value;
                setLanguage(value);
                try { localStorage.setItem('kb_language', value); } catch { /* Storage quota */ }
              }}>
                {Object.entries(languages).map(([code, name]) => (
                  <option key={code} lang={code} value={code}>{name}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
          </div>
          {tab === 'Scorecard' ? (
            <Scorecard balls={balls} />
          ) : (
            <Feed
              key={tab + b.game + b.innings}
              b={b}
              balls={current}
              highlights={tab === 'Highlights'}
              summary={replay ? null : summary}
              language={language}
              jump={jump}
            />
          )}
        </section>
        {replay ? (
          <section className="panel predict replayNotice">
            <h2><Target />Predictions</h2>
            <p>You're watching a replay. Return to the latest delivery to predict the next over.</p>
            <button className="link" onClick={() => seek(live.length - 1)}>Return to match</button>
          </section>
        ) : <Prediction {...{ b, user, login, open }} />}
        <button
          hidden={chatVisible}
          className="chatJump"
          aria-label="Jump to fan chat"
          onClick={() => document.getElementById('chat').scrollIntoView({ block: 'start' })}
        >
          <MessagesSquare /> Fan chat
        </button>
        <Chat {...{ chat, user, login, status }} />
      </div>
    </>
  );
}

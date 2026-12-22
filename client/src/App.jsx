import { useState, useEffect, useRef } from 'react';
import {
  Bell,
  BellRing,
  Radio,
  Trophy,
  Sparkles,
  UserRound,
  X,
  LogOut,
  Mic,
  Send,
  ChevronDown,
} from 'lucide-react';
import { useMatch, api, request, toggleAlerts } from './api';
import Auth from './components/Auth';
import MatchCentre from './components/MatchCentre';

function Modal({ children, close }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialog">
        <button className="close icon" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}

function Ask({ user, login }) {
  const [question, type] = useState('');
  const [answer, set] = useState();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [listening, listen] = useState(false);
  const speech = useRef();
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  useEffect(() => () => speech.current?.abort(), []);
  function voice() {
    if (listening) return speech.current.stop();
    const rec = (speech.current = new Recognition());
    rec.lang = 'en-IN';
    rec.onresult = (e) => type(e.results[0][0].transcript);
    rec.onerror = () => fail('Couldn’t hear that. Check microphone access or type your question.');
    rec.onend = () => listen(false);
    fail('');
    listen(true);
    rec.start();
  }
  async function ask(q) {
    if (!user) return login();
    wait(true);
    fail('');
    set(null);
    try {
      set({ ...(await api('ask', { question: q })), q });
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <h2 id="title">
        <Sparkles /> Ask the match
      </h2>
      <p>Ask about the current live innings. Answers use the latest score, even during replay.</p>
      {['Who is the top scorer?', 'How many wickets have fallen?', 'What is the run rate?'].map((q) => (
        <button
          disabled={busy}
          className="suggest"
          key={q}
          onClick={() => {
            type(q);
            ask(q);
          }}
        >
          {q}
        </button>
      ))}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <input
          value={question}
          required
          maxLength={300}
          onChange={(e) => type(e.target.value)}
          placeholder={listening ? 'Listening…' : 'Ask a question…'}
          aria-label="Question"
        />
        {Recognition && (
          <button
            type="button"
            className="icon"
            aria-label="Voice question"
            aria-pressed={listening}
            onClick={voice}
          >
            <Mic />
          </button>
        )}
        <button className="primary" disabled={busy || !question.trim()} aria-label="Ask">
          <Send />
        </button>
      </form>
      {!user && (
        <button className="link" onClick={login}>
          Sign in to ask a question
        </button>
      )}
      <div role="status">
        {busy
          ? 'Checking the scorecard…'
          : answer && (
              <div className="answer">
                <small>
                  {answer.q} · {answer.overs} ov
                </small>
                <p>{answer.answer}</p>
              </div>
            )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Alerts({ enabled, update }) {
  const [error, fail] = useState('');
  const [busy, set] = useState(false);
  async function toggle() {
    set(true);
    try {
      await toggleAlerts(!enabled);
      update(!enabled);
      fail('');
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="stack">
      <h2 id="title">
        <BellRing /> Wicket alerts
      </h2>
      <p>Get a browser notification when a wicket falls in this demo match.</p>
      <button className="primary" disabled={busy} onClick={toggle}>
        {busy ? 'Updating…' : enabled ? 'Turn off alerts' : 'Turn on alerts'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function App() {
  const { state, status } = useMatch();
  const [user, setUser] = useState();
  const [modal, open] = useState('');
  const [alerts, update] = useState(false);
  const [returnTo, remember] = useState('');
  const close = () => open('');
  function login() {
    remember(modal === 'Ask' ? 'Ask' : '');
    open('Auth');
  }
  const [logoutError, setLogoutError] = useState('');
  function expire() {
    setUser(null);
    close();
  }
  async function logout() {
    try {
      await request('/auth/logout', {});
      setLogoutError('');
      expire();
    } catch {
      setLogoutError('Sign out failed. Reconnect and try again.');
    }
  }
  useEffect(() => {
    localStorage.removeItem('kb_token');
    request('/auth/me').then(setUser).catch(() => {});
    window.addEventListener('expired', expire);
    navigator.serviceWorker?.ready
      .then(async (r) => update(!!(await r.pushManager?.getSubscription())))
      .catch(() => {});
    return () => window.removeEventListener('expired', expire);
  }, []);
  return (
    <>
      <header>
        <div className="wrap bar">
          <a href="/" className="brand" aria-label="Krikbuzz Live">
            <img alt="" src="/mark.svg" />
            Krik<span>buzz</span>
          </a>
          <nav aria-label="Match centre">
            <button className="current" aria-current="page" onClick={() => window.scrollTo({ top: 0 })}>
              <Radio />
              Live match
            </button>
            <button onClick={() => open('Leaders')}>
              <Trophy />
              Leaderboard
            </button>
            <button onClick={() => open('Ask')}>
              <Sparkles />
              Ask the match
            </button>
          </nav>
          <div className="actions">
            <button className="icon bell" aria-label="Wicket alerts" onClick={() => open('Alerts')}>
              {alerts ? <BellRing /> : <Bell />}
            </button>
            {user ? (
              <button className="profile" onClick={() => open('Account')}>
                <span>{user.name}</span>
                <ChevronDown />
              </button>
            ) : (
              <button className="primary sign" onClick={login}>
                <UserRound /> Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {status === 'Offline' && (
          <div role="status" className="offline">
            {state ? 'Showing saved scores. ' : 'Unable to load scores. '}Reconnecting…{' '}
            <button onClick={() => location.reload()}>Retry</button>
          </div>
        )}
        {state ? (
          <MatchCentre {...{ state, status, user, login, open }} />
        ) : (
          <div className="loading" role="status">
            Connecting to the match…
          </div>
        )}
      </main>
      {modal && (
        <Modal key={modal} close={close}>
          {modal === 'Auth' && (
            <Auth
              onLogin={(u) => {
                setUser(u);
                open(returnTo);
              }}
            />
          )}
          {modal === 'Ask' && <Ask {...{ user, login }} />}
          {modal === 'Alerts' && <Alerts enabled={alerts} update={update} />}
          {modal === 'Account' && (
            <div className="stack">
              <h2 id="title">{user?.name}</h2>
              <p>
                {user?.email} · {user?.role}
              </p>
              {logoutError && <p role="alert">{logoutError}</p>}
              <button className="primary" onClick={logout}>
                <LogOut />
                Sign out
              </button>
            </div>
          )}
          {modal === 'Leaders' && (
            <div className="stack">
              <h2 id="title">
                <Trophy /> Leaderboard
              </h2>
              <p>
                Earn 10 points for an exact pick and 3 for a neighbouring bucket. Scores carry across
                demo matches.
              </p>
              {state?.leaders.length ? (
                state.leaders.map((r, i) => (
                  <div key={r.user_id} className="rank">
                    <b>#{i + 1}</b>
                    <span>
                      {r.name}
                      {r.user_id === user?.id ? ' (you)' : ''}
                    </span>
                    <strong>{r.total_points} pts</strong>
                  </div>
                ))
              ) : (
                <p>No scores yet. Make a prediction to join the board.</p>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

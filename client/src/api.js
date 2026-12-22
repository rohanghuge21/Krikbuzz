import { useEffect, useState } from 'react';

const base = import.meta.env.VITE_API_BASE || '/api';
const ws = import.meta.env.VITE_WS_URL || location.origin.replace(/^http/, 'ws');
const match = '/matches/demo';
export async function request(path, body, method = body ? 'POST' : 'GET') {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (localStorage.kb_token) headers.Authorization = 'Bearer ' + localStorage.kb_token;
  const res = await fetch(base + path, {
    headers,
    method,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  if (res.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('expired'));
  if (!res.ok) throw Error(data.error || 'Please try again.');
  return data;
}
export const api = (route, body) => request(match + '/' + route, body);

export function useMatch() {
  const [state, set] = useState(() => JSON.parse(localStorage.kb_score || 'null'));
  const [status, statusTo] = useState('Connecting');
  useEffect(() => {
    if (state) {
      const { balls, summary } = state;
      try {
        localStorage.kb_score = JSON.stringify({ balls, summary, chat: [], leaders: [] });
      } catch {
        /* Storage quota */
      }
    }
  }, [state]);
  useEffect(() => {
    let done = false,
      socket,
      timer,
      watchdog,
      cursor,
      retry = 500;
    function backoff() {
      if (done) return;
      statusTo('Offline');
      clearTimeout(timer);
      timer = setTimeout(connect, retry);
      retry = Math.min(6000, retry * 2);
    }
    function arm() {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        socket?.close();
      }, 9000);
    }
    async function connect() {
      if (done || socket) return;
      if (cursor == null) {
        try {
          const data = await api('state');
          if (done || socket) return;
          cursor = data.balls.at(-1).seq;
          set(data);
        } catch {
          backoff();
          return;
        }
      }
      const link = (socket = new WebSocket(ws + '/ws?matchId=demo&since=' + cursor));
      arm();
      link.onclose = (e) => {
        socket = null;
        clearTimeout(watchdog);
        if (e.code === 1008) cursor = null;
        backoff();
      };
      link.onmessage = (e) => {
        if (done || link.readyState !== 1) return;
        arm();
        const m = JSON.parse(e.data);
        if (m.type === 'ball') {
          if (m.seq <= cursor) return;
          if (m.seq !== cursor + 1) return link.close();
          cursor = m.seq;
          set((s) => ({ ...s, balls: s.balls.at(-1).game === m.game ? [...s.balls, m] : [m] }));
        }
        if (m.type === 'ready') {
          retry = 500;
          statusTo('Live');
          // Refresh ancillary events (including commentary edits) missed during the gap.
          api('state')
            .then((data) => {
              if (socket !== link) return;
              set((s) => {
                const updates = new Map(data.balls.map((b) => [b.seq, b]));
                return {
                  ...s,
                  balls: s.balls.map((b) => updates.get(b.seq) || b),
                  chat: mergeChat(data.chat, s.chat),
                  leaders: data.leaders,
                  summary: data.summary,
                };
              });
            })
            .catch(() => {});
        }
        if (m.type === 'commentary')
          set((s) => ({
            ...s,
            balls: s.balls.map((b) => (b.seq === m.seq ? { ...b, commentary: m.commentary } : b)),
          }));
        if (m.type === 'chat') set((s) => ({ ...s, chat: mergeChat(s.chat, [m]) }));
        if (m.type === 'leaderboard') set((s) => ({ ...s, leaders: m.leaders }));
        if (m.type === 'summary') set((s) => ({ ...s, summary: m.summary }));
      };
    }
    function online() {
      clearTimeout(timer);
      connect();
    }
    function offline() {
      statusTo('Offline');
      socket?.close();
    }
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    connect();
    return () => {
      done = true;
      clearTimeout(timer);
      clearTimeout(watchdog);
      socket?.close();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);
  return { state, status };
}
function mergeChat(a, b) {
  return [...new Map([...a, ...b].map((c) => [c.id, c])).values()]
    .sort((a, b) => a.id - b.id)
    .slice(-50);
}

export async function toggleAlerts(enabled) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window))
    throw Error('Push requires a supported browser on HTTPS or localhost.');
  if (enabled && (await Notification.requestPermission()) !== 'granted')
    throw Error('Enable browser notifications to get wicket alerts.');
  const reg = await navigator.serviceWorker.ready;
  let subscription = await reg.pushManager.getSubscription();
  if (enabled) {
    const { key } = await request('/push/key');
    subscription ||= await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await request('/push', subscription);
  } else if (subscription) {
    await request('/push', { endpoint: subscription.endpoint }, 'DELETE');
    await subscription.unsubscribe();
  }
}

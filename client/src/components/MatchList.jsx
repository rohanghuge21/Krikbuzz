import { useState, useEffect } from 'react';
import { api } from '../api';

export default function MatchList({ user, setView }) {
  const [matches, setMatches] = useState([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .matches()
      .then(setMatches)
      .catch((e) => setErr(e.message || 'Failed to load matches'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="page-header">
        <h1>Matches</h1>
      </div>
      {err && (
        <div className="error" role="alert">
          {err}
        </div>
      )}
      {loading ? (
        <div className="loading">Loading matches…</div>
      ) : matches.length === 0 ? (
        <div className="empty">No matches available.</div>
      ) : (
        <>
          <div className="section-title">Live &amp; upcoming</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {matches.map((m) => (
              <button
                key={m.id}
                className="btn secondary"
                style={{ textAlign: 'left', justifyContent: 'space-between' }}
                onClick={() => setView('centre')}
              >
                <span>
                  {m.team_a} <span style={{ color: '#94a3b8' }}>v</span> {m.team_b}
                </span>
                <span className="pill" style={{ fontSize: '11px' }}>
                  {m.status}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <p style={{ textAlign: 'center', color: 'var(--muted)', marginTop: 12 }}>
        Signed in as <b>{user?.name}</b> ({user?.role})
      </p>
    </>
  );
}

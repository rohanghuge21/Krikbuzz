import { useState } from 'react';
import { request } from '../api';
export default function Auth({ onLogin }) {
  const [signup, mode] = useState(false);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    fail('');
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      const { user } = await request('/auth/' + (signup ? 'signup' : 'login'), data);
      onLogin(user);
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <h2 id="title">{signup ? 'Create your account' : 'Sign in to Krikbuzz'}</h2>
      <p>Make predictions, join the chat and ask about the match.</p>
      {signup && (
        <label>
          Name
          <input name="name" required maxLength={40} autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength={signup ? 10 : undefined}
          required
          autoComplete={signup ? 'new-password' : 'current-password'}
        />
        {signup && <small>Use at least 10 characters, up to 72 bytes.</small>}
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
      </button>
      <button
        type="button"
        className="link"
        onClick={() => {
          mode(!signup);
          fail('');
        }}
      >
        {signup ? 'Already registered? Sign in' : 'New to Krikbuzz? Sign up'}
      </button>
    </form>
  );
}

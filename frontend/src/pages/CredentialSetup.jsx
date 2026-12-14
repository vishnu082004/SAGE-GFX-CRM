import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { apiErrorMessage } from '../services/api';

export default function CredentialSetup() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const purpose = params.get('purpose');
  const token = params.get('token');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (token)
      window.history.replaceState({}, document.title, '/credential-setup');
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword)
      return setError('Passwords do not match.');
    setBusy(true);
    try {
      await api.post('/auth/credential-setup', { token, purpose, password });
      setDone(true);
    } catch (err) {
      setError(
        apiErrorMessage(err, 'This setup link is invalid or has expired.')
      );
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>Password saved</h1>
          <p>
            Your account is ready. Sign in with your work email and new
            password.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => navigate('/login')}
          >
            Continue to sign in
          </button>
        </section>
      </main>
    );
  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>
          {purpose === 'invitation'
            ? 'Set up your account'
            : 'Reset your password'}
        </h1>
        {!token || !['invitation', 'password_reset'].includes(purpose) ? (
          <>
            <p>This link is incomplete or invalid.</p>
            <Link to="/login">Return to sign in</Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <label className="field">
              New password
              <input
                className="input"
                type="password"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className="field">
              Confirm password
              <input
                className="input"
                type="password"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Set password'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

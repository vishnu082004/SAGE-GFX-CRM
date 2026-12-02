import React, { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn } from 'lucide-react';

import useAuth from '../hooks/useAuth';
import { apiErrorMessage } from '../services/api';
import { BrandLogo, PageLoader, Spinner } from '../components/States';
import ThemeToggle from '../components/ThemeToggle';
import { useTheme } from '../context/ThemeContext';

// Mirrors the backend's zod schema. Client-side validation is purely to save a
// round trip — the server validates the same fields independently.
const schema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

export default function Login() {
  const { login, isAuthenticated, initialising, apiStatus, apiError, retryApi } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState('employee');
  const [retryAt, setRetryAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  const submitLock = useRef(false);
  const { theme } = useTheme();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { identifier: '', password: '' },
  });

  const from = location.state?.from?.pathname || '/';
  const cooldownSeconds = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;

  useEffect(() => {
    if (!retryAt) return undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) {
        setRetryAt(null);
        setFormError('The cooldown has ended. You can try again.');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  if (initialising) {
    return <PageLoader label={apiStatus === 'starting' ? 'Connecting to the CRM API…' : 'Checking the CRM API…'} />;
  }
  if (apiStatus === 'unavailable') {
    return (
      <main className="page-loader">
        <div className="page-loader-inner">
          <BrandLogo width={180} />
          <strong>CRM connection unavailable</strong>
          <span role="alert">{apiError}</span>
          <button type="button" className="btn btn-primary" onClick={retryApi}>Retry connection</button>
        </div>
      </main>
    );
  }
  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  async function onSubmit(values) {
    if (submitLock.current || (retryAt && Date.now() < retryAt)) return;
    submitLock.current = true;
    setFormError(null);
    try {
      await login(values.identifier, values.password, accountType);
      navigate(from, { replace: true });
    } catch (err) {
      // Whatever the backend says — it deliberately does not reveal whether the
      // username or the password was the wrong part.
      const message = apiErrorMessage(err, 'Login failed. Please try again.');
      if (err.response?.status === 429) {
        const seconds = Number(err.response.headers?.['retry-after'] || err.response.data?.retryAfterSeconds || 0);
        if (seconds > 0) {
          setRetryAt(Date.now() + seconds * 1000);
          setNow(Date.now());
        }
      }
      setFormError(message);
    } finally {
      submitLock.current = false;
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-brand" aria-hidden="true">
        <BrandLogo onDark className="auth-brand-logo" />
        <div>
          <h2>
            Clients, projects and content — <em>in one place.</em>
          </h2>
          <p>Plan the work, track every deadline and keep client conversations on record for the whole SAGE team.</p>
        </div>
        <small>© {new Date().getFullYear()} Sage GFX · Digital Solutions</small>
      </aside>

      <main className="auth-main" style={{ position: 'relative' }}>
        <div className="auth-theme">
          <ThemeToggle className="segmented theme-segmented" />
        </div>

        <form className="auth-card" onSubmit={handleSubmit(onSubmit)} noValidate>
          <BrandLogo onDark={theme === 'dark'} className="auth-mobile-brand" />
          <h1>Sign in</h1>
          <p className="muted" style={{ margin: '0 0 16px', fontSize: 14 }}>Choose your account type to continue.</p>

          <div className="segmented auth-account-types" role="group" aria-label="Account type">
            <button type="button" className={accountType === 'admin' ? 'active' : ''} aria-pressed={accountType === 'admin'} onClick={() => setAccountType('admin')}>Admin</button>
            <button type="button" className={accountType === 'employee' ? 'active' : ''} aria-pressed={accountType === 'employee'} onClick={() => setAccountType('employee')}>Employee</button>
          </div>

          {formError && (
            <div role="alert" className="alert alert-error">
              {formError}
              {cooldownSeconds > 0 && <div style={{ marginTop: 5 }}>You can try again in {cooldownSeconds} second{cooldownSeconds === 1 ? '' : 's'}.</div>}
            </div>
          )}

          <div className="field">
            <label htmlFor="identifier">Username or email</label>
            <input
              id="identifier"
              type="text"
              autoComplete="username"
              autoFocus
              className="input"
              aria-invalid={errors.identifier ? 'true' : undefined}
              {...register('identifier')}
            />
            {errors.identifier && <span className="field-error">{errors.identifier.message}</span>}
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className="input"
                aria-invalid={errors.password ? 'true' : undefined}
                {...register('password')}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.password && <span className="field-error">{errors.password.message}</span>}
          </div>

          <button type="submit" disabled={isSubmitting || cooldownSeconds > 0} className="btn btn-primary auth-submit">
            {isSubmitting ? <Spinner /> : <LogIn size={16} />}
            {isSubmitting ? 'Signing in…' : cooldownSeconds > 0 ? `Try again in ${cooldownSeconds}s` : 'Sign in'}
          </button>
          {accountType === 'employee' && <p className="auth-register-link">First time here? <Link to="/register">Register as an employee</Link></p>}
        </form>
      </main>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import authApi from '../services/authApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import { BrandLogo, PageLoader, Spinner } from '../components/States';
import ThemeToggle from '../components/ThemeToggle';
import { useTheme } from '../context/ThemeContext';

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(100),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(50)
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'Use letters, numbers, dots, underscores or hyphens'
      ),
    email: z.string().trim().email('Enter a valid email address').max(150),
    departmentId: z.string().min(1, 'Choose your department'),
    designation: z.string().max(100).optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export default function EmployeeRegister() {
  const { isAuthenticated, initialising } = useAuth();
  const { theme } = useTheme();
  const [departments, setDepartments] = useState([]);
  const [optionsError, setOptionsError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      username: '',
      email: '',
      departmentId: '',
      designation: '',
      password: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    authApi
      .registrationOptions()
      .then((result) => setDepartments(result.departments || []))
      .catch((error) =>
        setOptionsError(apiErrorMessage(error, 'Could not load departments'))
      );
  }, []);

  if (initialising) return <PageLoader />;
  if (isAuthenticated) return <Navigate to="/" replace />;

  async function submit(values) {
    setFormError(null);
    clearErrors(['username', 'email']);
    try {
      await authApi.register({
        ...values,
        departmentId: Number(values.departmentId),
      });
      setSubmitted(true);
    } catch (error) {
      const fieldErrors = error?.response?.data?.errors;
      const duplicateField = ['email', 'username'].find(
        (field) => fieldErrors?.[field]
      );
      if (duplicateField) {
        const label = duplicateField === 'email' ? 'Email' : 'Username';
        const message = apiErrorMessage(
          error,
          'Registration details are already in use.'
        ).replace(new RegExp(`^${label}:\\s*`, 'i'), '');
        setFieldError(duplicateField, { type: 'server', message });
      } else {
        setFormError(
          apiErrorMessage(error, 'Could not submit your registration')
        );
      }
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-brand" aria-hidden="true">
        <BrandLogo onDark className="auth-brand-logo" />
        <div>
          <h2>
            Join the team and <em>get to work.</em>
          </h2>
          <p>
            Your account becomes available after an administrator reviews your
            registration.
          </p>
        </div>
        <small>© {new Date().getFullYear()} Sage GFX · Digital Solutions</small>
      </aside>
      <main
        className="auth-main auth-register-main"
        style={{ position: 'relative' }}
      >
        <div className="auth-theme">
          <ThemeToggle className="segmented theme-segmented" />
        </div>
        <section className="auth-card auth-register-card">
          <BrandLogo onDark={theme === 'dark'} className="auth-mobile-brand" />
          {submitted ? (
            <>
              <h1>Request submitted</h1>
              <div className="alert alert-success" role="status">
                Your registration request was sent to the Super Admin for
                approval. After approval, sign in with your username or email.
              </div>
              <Link
                className="btn btn-primary auth-submit auth-back-login"
                to="/login"
              >
                Return to sign in
              </Link>
            </>
          ) : (
            <>
              <h1>Employee registration</h1>
              <p className="muted auth-register-intro">
                Create an account request. An admin must approve it before you
                can sign in.
              </p>
              {optionsError && (
                <div className="alert alert-error" role="alert">
                  {optionsError}
                </div>
              )}
              {formError && (
                <div className="alert alert-error" role="alert">
                  {formError}
                </div>
              )}
              <form onSubmit={handleSubmit(submit)} noValidate>
                <div className="field">
                  <label htmlFor="register-name">Full name</label>
                  <input
                    id="register-name"
                    className="input"
                    autoComplete="name"
                    {...register('name')}
                  />
                  {errors.name && (
                    <span className="field-error">{errors.name.message}</span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="register-username">Username</label>
                  <input
                    id="register-username"
                    className="input"
                    autoComplete="username"
                    {...register('username')}
                  />
                  {errors.username && (
                    <span className="field-error">
                      {errors.username.message}
                    </span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="register-email">Work email</label>
                  <input
                    id="register-email"
                    type="email"
                    className="input"
                    autoComplete="email"
                    aria-invalid={!!errors.email}
                    {...register('email')}
                  />
                  {errors.email && (
                    <span className="field-error" role="alert">
                      {errors.email.message}
                    </span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="register-department">Department</label>
                  <select
                    id="register-department"
                    className="select"
                    disabled={!departments.length}
                    {...register('departmentId')}
                  >
                    <option value="">Choose a department</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                  {errors.departmentId && (
                    <span className="field-error">
                      {errors.departmentId.message}
                    </span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="register-designation">
                    Job title <span className="muted">(optional)</span>
                  </label>
                  <input
                    id="register-designation"
                    className="input"
                    {...register('designation')}
                  />
                </div>
                <div className="field">
                  <label htmlFor="register-password">Password</label>
                  <input
                    id="register-password"
                    type="password"
                    className="input"
                    autoComplete="new-password"
                    {...register('password')}
                  />
                  {errors.password && (
                    <span className="field-error">
                      {errors.password.message}
                    </span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="register-confirm-password">
                    Confirm password
                  </label>
                  <input
                    id="register-confirm-password"
                    type="password"
                    className="input"
                    autoComplete="new-password"
                    {...register('confirmPassword')}
                  />
                  {errors.confirmPassword && (
                    <span className="field-error">
                      {errors.confirmPassword.message}
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  className="btn btn-primary auth-submit"
                  disabled={
                    isSubmitting || !!optionsError || !departments.length
                  }
                >
                  {isSubmitting ? <Spinner /> : null}
                  {isSubmitting ? 'Submitting…' : 'Send registration request'}
                </button>
              </form>
              <p className="auth-register-link">
                <Link to="/login">Back to sign in</Link>
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

import React, { useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

function SessionStatus() {
  const { loading, error, retry } = useAuth();
  if (loading) return <p role="status">Checking your session…</p>;
  return <div><p role="alert">{error}</p><button onClick={retry}>Try again</button></div>;
}

export function RequireAuth() {
  const { user, loading, error } = useAuth();
  const { pathname } = useLocation();
  if (loading || error) return <SessionStatus />;
  if (user) return <Outlet />;
  return <Navigate to="/login" replace state={{ from: pathname }} />;
}

export function AuthForm({ register = false }) {
  const { user, loading, authenticate } = useAuth();
  const { state } = useLocation();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const destination = state?.from === '/account/session' ? state.from : '/account';
  const heading = register ? 'Create an account' : 'Log in';

  if (loading) return <SessionStatus />;
  if (user && !pending) return <Navigate to={destination} replace />;

  async function submit(event) {
    event.preventDefault();
    const { email, password, confirmPassword } = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    if (register && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setPending(true);
    try {
      await authenticate(register ? 'register' : 'login', { email, password });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return <section className="account-panel">
    <h1>{heading}</h1>
    <form className="account-form" onSubmit={submit}>
      <label>Email <input type="email" autoComplete="email" name="email" maxLength={254} required /></label>
      <label>Password <input type="password" autoComplete={register ? 'new-password' : 'current-password'}
        name="password" minLength={12} maxLength={256} required /></label>
      {register && <label>Confirm password <input type="password" autoComplete="new-password"
        name="confirmPassword" minLength={12} maxLength={256} required /></label>}
      {error && <p role="alert">{error}</p>}
      <button disabled={pending}>{pending ? 'Please wait…' : heading}</button>
    </form>
    <p><Link to={register ? '/login' : '/register'} state={state}>
      {register ? 'Already have an account? Log in' : 'Create an account'}
    </Link></p>
  </section>;
}

export function Account({ session = false }) {
  const { user, logout } = useAuth();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await logout();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return <section className="account-panel">
    <h1>{session ? 'Session settings' : 'Your account'}</h1>
    <p>Signed in as <strong>{user.email}</strong>.</p>
    {session ? <p>Sessions expire one hour after login.</p> :
      <p>Your saved recipes and meal plan stay in this browser.</p>}
    <Link to={session ? '/account' : '/account/session'}>{session ? 'Back to account' : 'Session settings'}</Link>
    {error && <p role="alert">{error}</p>}
    <form className="logout-form" onSubmit={submit}>
      <button disabled={pending}>{pending ? 'Logging out…' : 'Log out'}</button>
    </form>
  </section>;
}

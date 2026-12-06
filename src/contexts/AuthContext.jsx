import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const AuthContext = createContext(undefined);

async function authRequest(action, credentials, signal) {
  const options = { credentials: 'same-origin', cache: 'no-store', signal };
  if (action) {
    Object.assign(options, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Campus-Request': '1' },
      body: JSON.stringify({ action, ...credentials }),
    });
  }
  const response = await fetch('/api/auth', options);
  if (!action && response.status === 401) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || (action !== 'logout' && (!data.user || !Number.isFinite(data.expiresAt)))) {
    throw new Error(data?.error || 'Authentication is temporarily unavailable.');
  }
  return data;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    authRequest(null, null, controller.signal)
      .then(data => { if (!controller.signal.aborted) setSession(data); })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not check your session. Please try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!session) return;
    const timeout = setTimeout(() => {
      setSession(null);
      setNotice('Your session expired. Log in again.');
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [session]);

  const retry = useCallback(() => {
    setError('');
    setLoading(true);
    setRevision(value => value + 1);
  }, []);

  const authenticate = useCallback(async (action, credentials) => {
    setSession(await authRequest(action, credentials));
    setNotice(action === 'register' ? 'Account created.' : 'You are logged in.');
    setError('');
  }, []);

  const logout = useCallback(async () => {
    await authRequest('logout');
    setNotice('You are logged out.');
    setSession(null);
  }, []);

  return <AuthContext.Provider value={{ user: session?.user, loading, error, notice, retry, authenticate, logout }}>
    {children}
  </AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

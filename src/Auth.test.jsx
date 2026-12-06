import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { RecipeProvider } from './contexts/RecipeContext';

const user = { id: '1', email: 'student@example.edu' };
const active = () => ({ user, expiresAt: Date.now() + 3600000 });
const response = (status, data) => Promise.resolve({ status, ok: status < 400, json: async () => data });

function show(path) {
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><RecipeProvider><App /></RecipeProvider></AuthProvider></MemoryRouter>);
}

function credentials() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'testing password' } });
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(url => url === '/api/auth'
    ? response(401, {})
    : response(200, { meals: null })));
});
afterEach(() => vi.unstubAllGlobals());

test('requires login and returns to a protected deep link after successful login', async () => {
  show('/account/session');
  expect(screen.getByRole('status')).toHaveTextContent('Checking');
  await screen.findByRole('heading', { name: 'Log in' });
  fetch.mockImplementationOnce(() => response(200, active()));
  credentials();
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('heading', { name: 'Session settings' })).toBeVisible();
  expect(screen.getByText('You are logged in.')).toBeVisible();
  expect(fetch).toHaveBeenLastCalledWith('/api/auth', expect.objectContaining({
    method: 'POST', credentials: 'same-origin', headers: expect.objectContaining({ 'X-Campus-Request': '1' }),
  }));
  expect(localStorage.getItem('session')).toBeNull();
});

test('validates password confirmation and registers with success feedback', async () => {
  show('/register');
  await screen.findByRole('heading', { name: 'Create an account' });
  credentials();
  const confirmation = screen.getByLabelText('Confirm password');
  fireEvent.change(confirmation, { target: { value: 'different password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.change(confirmation, { target: { value: 'testing password' } });
  fetch.mockImplementationOnce(() => response(201, active()));
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
  expect(await screen.findByText('Account created.')).toBeVisible();
});

test('shows login failures, restores a session and logs out', async () => {
  show('/login');
  await screen.findByRole('heading', { name: 'Log in' });
  credentials();
  fetch.mockImplementationOnce(() => response(401, { error: 'Invalid email or password.' }));
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  fetch.mockImplementationOnce(() => response(200, active()));
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await screen.findByRole('heading', { name: 'Your account' });
  fetch.mockImplementationOnce(() => response(200, { user: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  expect(await screen.findByText('You are logged out.')).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Account' }));
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible();
});

test('a session check failure can be retried and an expired session locks the protected route', async () => {
  fetch.mockRejectedValueOnce(new Error('Offline'));
  show('/account');
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not check your session');
  fetch.mockImplementationOnce(() => response(200, active()));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => {});
    expect(screen.getByRole('heading', { name: 'Your account' })).toBeVisible();
    await act(async () => vi.runOnlyPendingTimersAsync());
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Your session expired.');
  } finally {
    vi.useRealTimers();
  }
});

test('renders untrusted profile data as text', async () => {
  const unexpectedEmail = '<img src=x onerror=alert(1)>@example.edu';
  fetch.mockImplementationOnce(() => response(200, {
    ...active(), user: { ...user, email: unexpectedEmail },
  }));
  show('/account');
  expect(await screen.findByText(unexpectedEmail)).toBeVisible();
  expect(screen.queryByRole('img')).toBeNull();
});

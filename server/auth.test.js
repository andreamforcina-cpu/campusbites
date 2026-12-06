// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createAuthHandler } from './auth.js';

const origin = 'https://campusbites.example';
const password = 'a long test-only password';
let database;
let auth;
let time;

beforeAll(async () => {
  database = await PGlite.create();
  await database.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
});
afterAll(async () => database?.close());
beforeEach(async () => {
  await database.exec('TRUNCATE campus_sessions, campus_users, campus_auth_limits');
  time = Date.now();
  const sql = async (strings, ...values) => {
    const query = strings.reduce((result, part, index) => result + (index ? '$' + index : '') + part, '');
    return (await database.query(query, values)).rows;
  };
  auth = createAuthHandler({
    sql, secret: randomBytes(32).toString('base64url'), allowedOrigins: new Set([origin]), now: () => time,
  });
});

function post(action, data = {}, headers = {}) {
  return auth(new Request(origin + '/api/auth', {
    method: 'POST',
    headers: { origin, 'x-campus-request': '1', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ action, ...data }),
  }));
}

function session(cookie = '') {
  return auth(new Request(origin + '/api/auth', { headers: { cookie } }));
}

function sessionCookie(response) {
  return response.headers.get('set-cookie').split(';')[0];
}

test('registration persists a hash and issues a JWT only through a secure cookie', async () => {
  const response = await post('register', { email: '  Student@Example.edu  ', password });
  expect(response.status).toBe(201);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('set-cookie')).toMatch(/^__Host-campus_session=[\w.-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure$/);
  expect(sessionCookie(response).split('.')).toHaveLength(3);
  const data = await response.json();
  expect(Object.keys(data).sort()).toEqual(['expiresAt', 'user']);
  expect(data.user.email).toBe('student@example.edu');
  const { rows } = await database.query('SELECT password_hash FROM campus_users');
  expect(rows[0].password_hash).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/);
  expect((await (await session(sessionCookie(response))).json()).user).toEqual(data.user);
});

test('rejects duplicate registration and invalid credentials and supports login', async () => {
  const credentials = { email: 'student@example.edu', password };
  expect((await post('register', credentials)).status).toBe(201);
  expect((await post('register', credentials)).status).toBe(409);
  expect((await post('login', { ...credentials, password: 'totally incorrect' })).status).toBe(401);
  expect((await post('login', { ...credentials, email: 'unknown@example.edu' })).status).toBe(401);
  expect((await post('login', credentials)).status).toBe(200);
});

test('rejects anonymous, invalid, expired and revoked sessions', async () => {
  expect((await session()).status).toBe(401);
  const response = await post('register', { email: 'student@example.edu', password });
  const cookie = sessionCookie(response);
  expect((await session('__Host-campus_session=invalid')).status).toBe(401);
  const logout = await post('logout', {}, { cookie });
  expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
  expect((await session(cookie)).status).toBe(401);
  const login = await post('login', { email: 'student@example.edu', password });
  time += 3600001;
  expect((await session(sessionCookie(login))).status).toBe(401);
});

test('rejects cross-origin mutations, missing CSRF header, malformed input and unsupported methods', async () => {
  for (const action of ['register', 'login', 'logout']) {
    expect((await post(action, {}, { origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await post(action, {}, { 'x-campus-request': '' })).status).toBe(403);
  }
  expect((await post('register', { email: '<script>@example.edu', password })).status).toBe(400);
  expect((await post('login', {}, { 'content-type': 'text/plain' })).status).toBe(415);
  expect((await post('login', { password: 'x'.repeat(4100) })).status).toBe(413);
  expect((await auth(new Request(origin + '/api/auth', { method: 'PUT' }))).status).toBe(405);
});

test('applies persistent account throttling before checking passwords', async () => {
  const email = 'limited@example.edu';
  const attempts = await Promise.all(Array.from({ length: 11 }, () => post('login', { email, password })));
  expect(attempts.map(response => response.status).sort()).toEqual([...Array(10).fill(401), 429]);
  expect(attempts.find(response => response.status === 429).headers.get('retry-after')).toBeTruthy();
});

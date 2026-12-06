import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';

const derive = promisify(scrypt);
const lifetime = 60 * 60;
const issuer = 'campusbites';
const audience = 'campusbites-web';
const dummyHash = '0'.repeat(32) + ':' + '0'.repeat(128);

async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return salt + ':' + key.toString('hex');
}

function reply(status, data, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

export function createAuthHandler({ sql, secret, allowedOrigins, secure = true, now = Date.now }) {
  const key = Buffer.from(secret || '', 'base64url');
  if (key.length < 32) throw new Error('Missing or invalid auth signing key.');
  const cookieName = secure ? '__Host-campus_session' : 'campus_session';
  const cookie = (value, age) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

  async function currentSession(request) {
    const token = request.headers.get('cookie')?.split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!token) return null;
    let claims;
    try {
      ({ payload: claims } = await jwtVerify(token, key, {
        algorithms: ['HS256'], issuer, audience, requiredClaims: ['sub', 'jti', 'exp'],
        currentDate: new Date(now()),
      }));
    } catch {
      return null;
    }
    const [session] = await sql`
      SELECT u.id, u.email FROM campus_sessions s JOIN campus_users u ON u.id = s.user_id
      WHERE s.id = ${claims.jti} AND s.user_id = ${claims.sub} AND s.expires_at > ${new Date(now()).toISOString()}
    `;
    return session && { user: session, id: claims.jti, expiresAt: claims.exp * 1000 };
  }

  async function allowAttempt(action, identity, maximum, windowStart) {
    const hash = createHmac('sha256', key).update(action + ':' + identity).digest('hex');
    const [result] = await sql`
      INSERT INTO campus_auth_limits (key, window_start, attempts) VALUES (${hash}, ${windowStart}, 1)
      ON CONFLICT (key, window_start) DO UPDATE SET attempts = campus_auth_limits.attempts + 1
      WHERE campus_auth_limits.attempts < ${maximum}
      RETURNING attempts
    `;
    return Boolean(result);
  }

  return async function auth(request) {
    if (request.method === 'GET') {
      const session = await currentSession(request);
      if (!session) return reply(401, { error: 'Please log in.' });
      return reply(200, { user: session.user, expiresAt: session.expiresAt });
    }
    if (request.method !== 'POST') {
      return reply(405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' });
    }
    // Require both an exact origin and a header an HTML form cannot send.
    if (!allowedOrigins.has(request.headers.get('origin')) ||
        request.headers.get('x-campus-request') !== '1' ||
        request.headers.get('sec-fetch-site') === 'cross-site') {
      return reply(403, { error: 'Request origin was rejected.' });
    }
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return reply(415, { error: 'Expected JSON.' });
    }
    let body;
    try {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > 4096) return reply(413, { error: 'Request too large.' });
      body = JSON.parse(raw);
    } catch {
      return reply(400, { error: 'Invalid request.' });
    }
    const { action, password } = body || {};
    if (action === 'logout') {
      const session = await currentSession(request);
      if (session) await sql`DELETE FROM campus_sessions WHERE id = ${session.id}`;
      return reply(200, { user: null }, { 'Set-Cookie': cookie('', 0) });
    }
    if (action !== 'register' && action !== 'login') return reply(400, { error: 'Invalid request.' });

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
        typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 256) {
      return reply(400, { error: 'Enter a valid email and a password of at least 12 characters and at most 256 bytes.' });
    }

    const windowStart = Math.floor(now() / 900000);
    const clientIp = request.headers.get('x-vercel-forwarded-for') || 'unknown';
    if (!(await allowAttempt('ip', clientIp, 40, windowStart)) ||
        !(await allowAttempt(action, email, 10, windowStart))) {
      return reply(429, { error: 'Too many attempts. Try again later.' }, {
        'Retry-After': String(Math.ceil(((windowStart + 1) * 900000 - now()) / 1000)),
      });
    }
    // Bound expired rows without turning each request into an unbounded cleanup job.
    if (Math.random() < 0.02) {
      await sql`DELETE FROM campus_auth_limits WHERE window_start < ${windowStart}
        AND (key, window_start) IN (SELECT key, window_start FROM campus_auth_limits WHERE window_start < ${windowStart} LIMIT 500)`;
      await sql`DELETE FROM campus_sessions WHERE id IN
        (SELECT id FROM campus_sessions WHERE expires_at <= ${new Date(now()).toISOString()} LIMIT 500)`;
    }

    let user;
    if (action === 'register') {
      const hash = await passwordHash(password);
      [user] = await sql`
        INSERT INTO campus_users (id, email, password_hash) VALUES (${randomUUID()}, ${email}, ${hash})
        ON CONFLICT (email) DO NOTHING RETURNING id, email
      `;
      if (!user) return reply(409, { error: 'Could not create an account with that email.' });
    } else {
      const [account] = await sql`SELECT id, email, password_hash FROM campus_users WHERE email = ${email}`;
      const expected = account?.password_hash || dummyHash;
      const actual = await passwordHash(password, expected.split(':')[0]);
      if (!timingSafeEqual(Buffer.from(actual), Buffer.from(expected)) || !account) {
        return reply(401, { error: 'Invalid email or password.' });
      }
      user = { id: account.id, email: account.email };
    }

    const id = randomUUID();
    const issued = Math.floor(now() / 1000);
    const expires = issued + lifetime;
    const token = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer).setAudience(audience).setSubject(user.id).setJti(id)
      .setIssuedAt(issued).setExpirationTime(expires).sign(key);
    await sql`
      INSERT INTO campus_sessions (id, user_id, expires_at) VALUES (${id}, ${user.id}, ${new Date(expires * 1000).toISOString()})
    `;
    return reply(action === 'register' ? 201 : 200, { user, expiresAt: expires * 1000 }, {
      'Set-Cookie': cookie(token, lifetime),
    });
  };
}

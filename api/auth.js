import { neon } from '@neondatabase/serverless';
import { createAuthHandler } from '../server/auth.js';

function allowedOrigins() {
  const urls = [process.env.APP_ORIGIN, process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`];
  if (!process.env.VERCEL) urls.push('http://localhost:3000');
  return new Set(urls.filter(Boolean).map(url => new URL(url).origin));
}

let auth;
export default {
  async fetch(request) {
    try {
      auth ??= createAuthHandler({
        sql: neon(process.env.DATABASE_URL),
        secret: process.env.AUTH_SECRET,
        allowedOrigins: allowedOrigins(),
        secure: Boolean(process.env.VERCEL && process.env.VERCEL_ENV !== 'development'),
      });
      return await auth(request);
    } catch {
      return Response.json({ error: 'Authentication is temporarily unavailable.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      });
    }
  },
};

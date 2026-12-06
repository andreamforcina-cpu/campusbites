# CampusBites

A React single page application for students to discover recipes, save favorites, and plan one meal per day. It does not calculate nutrition, grocery costs, or allergy suitability.

**Live app:** https://campusbites-psi.vercel.app

**Repository:** https://github.com/andreamforcina-cpu/campusbites

## Run

Requires Node.js 22.12+ or 24, and npm.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## Routes

| URL | Purpose |
| --- | --- |
| `/recipes?q=pasta&category=Pasta` | Name search, optional category filter, recipe cards |
| `/recipes/:recipeId` | Dynamic recipe details, ingredients, instructions |
| `/saved` | Shared saved collection |
| `/plan` | Assign a saved recipe to a weekday; replace or remove it |
| `/login` | Sign in with email and password |
| `/register` | Create an account and start a session |
| `/account` | View your authenticated profile |
| `/account/session` | View session information and sign out |
| Other paths | Accessible not-found screen |

The root redirects to `/recipes`. React Router provides client navigation. Query and category live in URL parameters, so discovery filters survive browser Back navigation. Use the browser Back button to return from detail to the exact previous search; the All recipes link intentionally opens default discovery.

## Architecture

`components/RecipeCard.jsx` is reusable and receives meal data through props. `RecipeContext` owns saved recipes and plan entries; both use immutable updates. Component state handles form inputs, API results, status, and errors. The context is available across routes and persists locally under `campusbites-v1`; no account sync is implemented. Corrupt storage resets safely and unavailable storage displays a message.

API requests use AbortController to avoid obsolete results after navigation or query changes. The service handles HTTP failure and malformed response shape. Search supports loading, empty, error, and retry states. No HTML from the API is injected into the DOM.

## API

Provider: TheMealDB, https://www.themealdb.com/api.php

Base URL: `https://www.themealdb.com/api/json/v1/1`

- `search.php?s=pasta` searches names and returns full meal objects.
- `lookup.php?i=52772` retrieves a recipe by ID.
- `meals: null` is handled as no results.
- Ingredient and measurement fields are paired and empty items removed.

The provider documents key `1` for development or educational use. This is an educational MVP, not a commercial release. Reassess provider conditions before expanding the audience. The public key is not a secret. The recipe integration uses no private credentials.

## Instructor feedback

The MVP earned 120/120. The instructor highlighted the reusable recipe card, dynamic routing, discovery filters that survive Back navigation, storage recovery, abortable API requests, responsive layout, accessibility, and the nine original tests. The final project preserves those features and extends the same testing and accessibility patterns to authentication.

## Authentication and security

The React client uses Vite, React Router and two Context providers. `AuthContext` checks the same-origin `/api/auth` endpoint when the app loads and keeps only profile and expiration data in memory. Protected account routes wait for this check and redirect anonymous users to login. Saved recipes and meal planning remain available to guests and use the existing browser storage format.

Vercel's Node.js function uses `jose` for HS256 JWTs and the Neon serverless driver for PostgreSQL. Registration normalizes the email and stores a salted scrypt hash. A database uniqueness constraint handles concurrent registrations for the same address. JWTs expire after one hour. The server verifies the signature, algorithm, issuer, audience, expiration and an active database session. Logout revokes that session and clears the cookie. Production and Preview use a host-only `__Host-` cookie with Secure, HttpOnly and SameSite=Lax attributes. Credentials and JWTs never enter browser storage.

| Request | Behavior |
| --- | --- |
| `GET /api/auth` | Returns the profile and expiration, or 401 |
| `POST /api/auth` with `action: "register"` | Validates and creates an account, then starts a session |
| `POST /api/auth` with `action: "login"` | Validates credentials and starts a session |
| `POST /api/auth` with `action: "logout"` | Revokes the current session and clears its cookie |

Every POST requires an allowed Origin, a custom `X-Campus-Request: 1` header and a JSON content type. The API rejects cross-site fetch metadata and sets no CORS allow headers. PostgreSQL atomically limits attempts per client and account. React renders recipe and account text with its normal escaping. The Content Security Policy restricts scripts, API connections, images, fonts and framing. Authentication responses disable caching.

## Testing

Run `npm test` for Vitest. The original nine MVP tests cover recipe search and URL state, saved recipes, planning, and error scenarios. React Testing Library also checks protected-route redirects, registration, login, logout, expiration, profile rendering and network recovery. Server tests run the SQL schema against embedded PostgreSQL with PGlite and verify cookies, JWT-backed sessions, input validation, duplicate registration, invalid credentials, expiration, revocation, CSRF checks and throttling. The suite needs no external database or secrets. Run `npm run build` for the Vite production build.

## Configure authentication and deploy

1. Provision a Neon PostgreSQL database and apply `server/schema.sql` in the Neon SQL Editor. Use separate database branches for Preview and Production.
2. In Vercel, keep the Vite framework preset, `npm run build` command, and `dist` output directory. Set `DATABASE_URL` to the Neon connection string and `AUTH_SECRET` to a separate random base64url signing key for each environment. Use Vercel's sensitive variable setting and keep these variables server-side. To generate a key privately use `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"`.
3. Set `APP_ORIGIN` to `https://campusbites-psi.vercel.app` for Production. Preview accepts the deployment's exact `VERCEL_URL`. Enable exposure of Vercel system environment variables. Any additional custom domain needs an explicit origin configuration.
4. Trigger a fresh deployment after saving the environment variables. The configuration preserves SPA deep links and keeps `/api/` requests out of the SPA fallback.
5. On the Preview URL, open `/account/session` while signed out, register using a test address, refresh to verify the session, log out, and verify that the protected URL redirects to login again. Confirm the recipe flows and that production uses HTTPS. Repeat the smoke check on the public production URL after release.

For local authentication, use a development database with the same schema and set the variables in `.env.local` using `.env.example` as a reference. Run the linked project with `npx vercel dev` and open `http://localhost:3000`. The plain Vite development server supports the guest recipe flows. Local HTTP development uses a separate HttpOnly cookie without the production Secure prefix.

## Accessibility and responsive design

Mobile-first grid, 44px controls, visible focus outlines, semantic headings, labeled forms, a skip link, descriptive link text, live status messages, and error alerts. At 640px the recipe grid becomes two columns and at 1000px three columns. Details switch to two columns on large screens. Phone, tablet, and desktop views were inspected during deployment verification.

## Known limits and next steps

- Account registration has no email verification or password reset. Those are future enhancements.
- Saved recipes and plans are stored per browser, not private account data.
- Plan contains one meal per weekday; selecting another replaces it with an explanatory message.
- Category filtering applies to the current name search, not the entire API catalog.
- Google Fonts and recipe images require internet access; system fonts are the fallback.
- Review the code and test with your own recipe searches before submission.
- Future work includes optional account sync and shared meal plans.

## Screenshots

Live recipe discovery in the deployed application:

<img width="960" height="454" alt="CampusBites deployed recipe discovery page" src="https://github.com/user-attachments/assets/6b8545d5-163c-40d6-8bf6-5a6b2b2ea2ec" />

# Presidio Learn — Next.js frontend

Next.js (App Router) + TypeScript + Tailwind v4. Migrated from a Vite + React
Router SPA — same features, same auth flow, same git tooling; only the
framework/build layer changed.

## Run

The Express API must be running first (`cd ../../api && npm run dev` → port 4000,
with Postgres up and `npm run db:seed` done).

```bash
npm install
npm run dev          # http://localhost:3000
```

`next.config.mjs` rewrites `/api/*` → `http://localhost:4000/api/*` (override
with the `API_ORIGIN` env var), so the browser stays on one origin (no CORS)
and the login JWT is the same token Swagger uses.

## Structure

```
src/
├── app/
│   ├── layout.tsx        root layout — Geist fonts, metadata, <Providers>
│   ├── providers.tsx     'use client' — wraps <AuthProvider>
│   ├── globals.css       Tailwind v4 + design tokens (brand / navy)
│   ├── not-found.tsx     unmatched routes → /
│   ├── login/page.tsx    split-screen sign-in (public)
│   └── (app)/            every route here requires a signed-in user
│       ├── layout.tsx        the one <ProtectedRoute> gate for this group
│       ├── page.tsx          Home ("/")
│       ├── courses/page.tsx  courses assigned to you (enrolled or created)
│       ├── progress/page.tsx per-course completion %
│       └── import/page.tsx   upload → parse preview → create course (orchestrator+)
├── components/    AppShell, Sidebar, Navbar, Footer, ProtectedRoute, import/, courses/, progress/
├── assets/        images / static files
└── lib/           api client (api.ts) + auth state (auth.tsx, auth-context.ts) + view models
```

UI: Tailwind v4 with custom tokens in `app/globals.css` — `brand` (Presidio
blue), `navy` (sidebar / login panel). Fonts: Geist / Geist Mono via
`next/font/google`. Icons: `lucide-react`.

## Auth flow

Unchanged from the Vite app — this is still a fully client-rendered auth flow
(no server sessions), just running inside Next.js's App Router:

1. `login/page.tsx` submits an email to `POST /api/auth/dev-login`.
2. The JWT is saved to `localStorage` and set in `AuthProvider` (`lib/auth.tsx`).
3. `AuthProvider` calls `GET /api/users/me` to validate the token and load the profile.
4. `(app)/layout.tsx` renders `<ProtectedRoute>`, which redirects signed-out
   users to `/login` (and `/import` additionally requires orchestrator/manager/admin).
5. Home shows the email + role and lets you copy the token into Swagger.

## Dev accounts (from `api/prisma/seed.ts`)

| Email | Role |
|---|---|
| admin@presidio.com | admin |
| manager@presidio.com | manager |
| orchestrator@presidio.com | orchestrator |
| learner@presidio.com | learner |

## Git tooling (unchanged by the migration)

Commit rules, branch naming, local hooks (`.githooks/`), and the CI pipeline
(`.gitlab-ci.yml`) are framework-agnostic and were left exactly as they were —
see `CONTRIBUTING.md` and `docs/git-rules.md`.

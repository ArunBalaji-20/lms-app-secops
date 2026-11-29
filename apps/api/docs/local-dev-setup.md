# Local Dev Setup

## Prerequisites

- Node.js 20+
- Docker Desktop (for local Postgres)

## First-time setup

```bash
cd api
cp .env.example .env
```

Edit `.env` and set `NEXTAUTH_SECRET` to any string (e.g. `dev-secret-change-me`).

```bash
docker-compose up -d          # start Postgres on port 5433
npx prisma migrate dev --name init   # create all tables
npm run db:seed               # seed 4 dev users and print tokens
npm run dev                   # start API server on :4000
```

## Dev tokens

`npm run db:seed` prints a Bearer token for each role. Use these to authenticate requests locally without Entra ID access.

```
ADMIN       — admin@presidio.com
MANAGER     — manager@presidio.com
ORCHESTRATOR  — orchestrator@presidio.com
LEARNER     — learner@presidio.com
```

Or get a fresh token at any time:

```bash
curl -X POST http://localhost:4000/api/auth/dev-login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@presidio.com"}'
```

## Testing endpoints

```bash
# Health check
curl http://localhost:4000/api/health

# Get your own profile
curl -H "Authorization: Bearer <token>" http://localhost:4000/api/users/me

# List all users (manager+ only)
curl -H "Authorization: Bearer <token>" http://localhost:4000/api/users

# Change a user's role (admin only)
curl -X PATCH http://localhost:4000/api/users/<id>/role \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"role":"orchestrator"}'
```

## Role hierarchy

| Role       | Level | Access                        |
|------------|-------|-------------------------------|
| learner    | 1     | own profile, enrolled content |
| orchestrator | 2     | + content authoring           |
| manager    | 3     | + user list, reports          |
| admin      | 4     | + role management, all ops    |

`requireRole('manager')` grants access to manager, admin — and blocks learner and orchestrator.

## Adding a new module (Dev 2 / 3 / 4)

1. Create `src/modules/<domain>/` with `<domain>.router.ts` and `<domain>.service.ts`
2. Register the router in `src/app.ts` under the `TODO` block:
   ```typescript
   app.use('/api/<domain>', <domain>Router);
   ```
3. Branch from `main`: `git checkout -b feature/<domain>`

## When Entra ID access arrives

The dev-login token is shaped identically to what NextAuth + Entra ID produces (`sub = azureOid`, `email`, `name`). No changes needed to `src/middleware/auth.ts` — just set the real `NEXTAUTH_SECRET` and point the frontend at the real NextAuth provider.

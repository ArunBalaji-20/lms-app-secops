# Backend — 4-Dev Parallel Work Plan

## Directory Ownership

```
api/
├── prisma/schema.prisma          ← shared, do not edit without team sync
├── src/
│   ├── app.ts                    ← shared, add one line per module to register router
│   ├── server.ts                 ← shared, do not edit
│   ├── lib/prisma.ts             ← shared, do not edit
│   ├── middleware/
│   │   ├── auth.ts               ← Dev 1 owns
│   │   ├── roles.ts              ← Dev 1 owns
│   │   └── validate.ts           ← Dev 1 owns
│   └── modules/
│       ├── users/                ← Dev 1
│       ├── tracks/               ← Dev 2
│       ├── courses/              ← Dev 2
│       ├── modules/              ← Dev 2
│       ├── content-items/        ← Dev 2
│       ├── enrollments/          ← Dev 3
│       ├── progress/             ← Dev 3
│       ├── submissions/          ← Dev 3
│       ├── learning-plans/       ← Dev 4
│       └── import/               ← Dev 4
```

---

## Branch Strategy

| Dev | Branch | Owns |
|---|---|---|
| Dev 1 | `feat/auth-users` | middleware (auth, roles, validate), users module |
| Dev 2 | `feat/catalog` | tracks, courses, modules, content-items |
| Dev 3 | `feat/learner` | enrollments, progress, submissions |
| Dev 4 | `feat/plans-import` | learning-plans, import |

---

## Step 1 — Everyone: Local Setup (30 min)

```bash
git clone <repo>
cd api
cp .env.example .env
docker compose up -d              # start Postgres
npm install
npx prisma migrate dev --name init
npm run dev                       # API running on http://localhost:4000
curl http://localhost:4000/api/health  # {"status":"ok"}
```

---

## Step 2 — Create your branch and start building

```bash
git checkout -b feat/<your-branch>
```

Each dev works only inside their assigned `src/modules/<domain>/` folders.

When your module is ready, register its router in `src/app.ts` with one line:

```ts
import coursesRouter from './modules/courses/courses.router.js';
app.use('/api/courses', coursesRouter);
```

Open a PR for that one-line addition separately to avoid conflicts.

---

## Dev 1 — Auth & Users (`feat/auth-users`)

**Middleware (shared by everyone — finish this first)**

- `middleware/auth.ts` — verify JWT from `Authorization: Bearer <token>` header, attach user to `req.user`
- `middleware/roles.ts` — hierarchy check: `learner(1) < orchestrator(2) < manager(3) < admin(4)`. Export `requireRole('orchestrator')` style helper
- `middleware/validate.ts` — Zod schema validation helper for request body/query/params

**Users module**

| Method | Path | Role |
|---|---|---|
| GET | `/api/users/me` | any |
| GET | `/api/users` | manager+ |
| PATCH | `/api/users/:id/role` | admin |

**Dev login (dev only)**

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/dev-login` | body: `{ email }` — disabled in production |

> Once `auth.ts` and `roles.ts` are merged, ping the team so they can pull and wire up real auth. Until then, Devs 2/3/4 can stub the middleware locally.

---

## Dev 2 — Catalog (`feat/catalog`)

Build in this order: Tracks → Courses → Modules → Content Items (each depends on the one above).

**Tracks**

| Method | Path | Role |
|---|---|---|
| GET | `/api/tracks` | any |
| GET | `/api/tracks/:slug` | any |
| POST | `/api/tracks` | admin |
| PATCH | `/api/tracks/:id` | admin |
| DELETE | `/api/tracks/:id` | admin |

**Courses**

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/courses` | any | paginated; filter by `?track=&tag=&difficulty=&search=` |
| GET | `/api/courses/:slug` | any | includes modules + content items |
| POST | `/api/courses` | orchestrator+ | |
| PATCH | `/api/courses/:id` | orchestrator+ | own course only (`createdBy === req.user.id`) |
| DELETE | `/api/courses/:id` | admin | soft delete |

**Modules** (nested under course)

| Method | Path | Role |
|---|---|---|
| POST | `/api/courses/:courseId/modules` | orchestrator+ |
| PATCH | `/api/modules/:id` | orchestrator+ |
| DELETE | `/api/modules/:id` | orchestrator+ |
| PATCH | `/api/modules/reorder` | orchestrator+ |

**Content Items**

| Method | Path | Role |
|---|---|---|
| POST | `/api/modules/:moduleId/content-items` | orchestrator+ |
| PATCH | `/api/content-items/:id` | orchestrator+ |
| DELETE | `/api/content-items/:id` | orchestrator+ |
| PATCH | `/api/content-items/reorder` | orchestrator+ |

**S3 presigned URL**

| Method | Path | Notes |
|---|---|---|
| POST | `/api/uploads/presign` | body: `{ fileName, contentType }` — returns S3 presigned PUT URL |

---

## Dev 3 — Learner Experience (`feat/learner`)

**Enrollments**

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/courses/:courseId/enroll` | any | self-enroll |
| DELETE | `/api/courses/:courseId/unenroll` | any | |
| GET | `/api/enrollments/me` | any | my enrolled courses with progress % |

**Progress**

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/progress` | any | body: `{ contentItemId }` — mark complete |
| DELETE | `/api/progress/:contentItemId` | any | mark incomplete |
| GET | `/api/progress/course/:slug` | any | % complete per module + overall |

**Submissions**

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/submissions` | any | body: `{ contentItemId, type, gitlabUrl }` |
| GET | `/api/submissions/me` | any | my submissions |
| GET | `/api/submissions/:id` | any | |
| PATCH | `/api/submissions/:id/review` | orchestrator+ | body: `{ status, reviewerNotes }` |

**Analytics**

| Method | Path | Role |
|---|---|---|
| GET | `/api/admin/analytics/courses` | manager+ |
| GET | `/api/admin/analytics/users` | manager+ |

> Progress % is computed at query time — count completed content items / total required items. Do not store it in the DB.

---

## Dev 4 — Plans & Import (`feat/plans-import`)

**Learning Plans**

| Method | Path | Role |
|---|---|---|
| GET | `/api/learning-plans` | any (learners see published only) |
| GET | `/api/learning-plans/:slug` | any |
| POST | `/api/learning-plans` | manager+ |
| PATCH | `/api/learning-plans/:id` | manager+ |
| DELETE | `/api/learning-plans/:id` | admin |

**Learning Plan Items**

| Method | Path | Role |
|---|---|---|
| POST | `/api/learning-plans/:id/items` | manager+ |
| DELETE | `/api/learning-plans/:id/items/:itemId` | manager+ |
| PATCH | `/api/learning-plans/:id/items/reorder` | manager+ |

**Learning Plan Enrollment**

| Method | Path | Role |
|---|---|---|
| POST | `/api/learning-plans/:id/enroll` | any |
| DELETE | `/api/learning-plans/:id/unenroll` | any |
| GET | `/api/learning-plans/:id/progress` | any |

**Import Pipeline**

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/import/csv` | manager+ | multipart upload → parse → return preview |
| POST | `/api/import/:jobId/commit` | manager+ | write parsed rows to DB |
| GET | `/api/import/:jobId` | manager+ | job status + errors |
| GET | `/api/import` | manager+ | list recent import jobs |

---

## Shared Rules

1. **Only touch your module folder** — the only shared file you edit is one line in `src/app.ts` to register your router
2. **Never return raw Prisma objects** — always shape the response before sending
3. **Soft deletes** — courses, modules, content items set `deletedAt = new Date()`, never hard delete
4. **Ownership check** — orchestrators can only mutate content they created. Check `createdBy === req.user.id` in the service and return `403` if not
5. **Pagination** — all list endpoints accept `?page=&limit=` (default limit 20, max 100). Return `{ data: [], meta: { total, page, limit, pages } }`
6. **Errors** — return consistent shape: `{ error: { message: string, code?: string } }`

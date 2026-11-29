# DevOps LMS Portal

An internal Learning Management System for DevOps teams, built with Next.js, Node.js, Aurora PostgreSQL, and deployed on AWS ECS. Inspired by Udemy's UX, tailored for internal engineering education.

---

## Features

- **Role-based dashboards** — Learner, Orchestrator, Manager, and Admin
- **Learning modules** — structured content with rich media: docs, YouTube embeds, Udemy links, markdown
- **Progress tracking** — per-user, per-module, per-content-item completion state
- **Learning plans & roadmaps** — curated paths imported from Confluence or built in-app
- **CSV / PDF import** — bulk-populate course content from Confluence exports or spreadsheets
- **Microsoft SSO** — Azure AD / Entra ID via OIDC / SAML
- **File storage** — AWS S3 for attachments, thumbnails, and uploaded imports
- **Fully cloud-native** — ECS Fargate, Aurora Serverless v2, S3, CloudFront, ALB

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router), TailwindCSS, shadcn/ui |
| Backend API | Node.js, Express, Prisma ORM |
| Database | Amazon Aurora PostgreSQL Serverless v2 |
| Auth | Microsoft Entra ID (Azure AD) — OIDC via NextAuth.js |
| File Storage | AWS S3 + CloudFront CDN |
| Container Runtime | AWS ECS Fargate |
| Load Balancer | AWS ALB |
| CI/CD | GitLab CI/CD → ECR → ECS rolling deploy |
| IaC | Terraform |
| Monitoring | CloudWatch + AWS X-Ray |

---

## Project Structure

```
mp-lms/
├── apps/
│   └── web/                        # Next.js frontend
│       ├── app/
│       │   ├── (auth)/             # login, SSO callback
│       │   ├── (learner)/          # learner dashboard, courses, progress
│       │   ├── (orchestrator)/       # course authoring
│       │   ├── (manager)/          # team analytics, learning plans
│       │   └── (admin)/            # user management, imports
│       ├── components/
│       │   ├── ui/                 # shadcn/ui base components
│       │   ├── course/             # CourseCard, ModuleList, ContentViewer
│       │   ├── progress/           # ProgressBar, CompletionBadge
│       │   └── layout/             # Sidebar, Navbar, RoleGuard
│       └── lib/
│           ├── auth.ts             # NextAuth config (Azure AD provider)
│           ├── api.ts              # typed fetch client to Express API
│           └── hooks/              # useProgress, useCourse, useUser
├── api/                            # Node.js + Express backend
│   ├── src/
│   │   ├── app.ts                  # Express app setup
│   │   ├── server.ts               # entry point
│   │   ├── middleware/
│   │   │   ├── auth.ts             # JWT verification
│   │   │   ├── roles.ts            # role hierarchy check
│   │   │   └── validate.ts         # Zod request validation
│   │   ├── modules/
│   │   │   ├── courses/            # router + service
│   │   │   ├── enrollments/
│   │   │   ├── progress/
│   │   │   ├── learning-plans/
│   │   │   ├── users/
│   │   │   └── import/
│   │   └── lib/
│   │       ├── prisma.ts           # Prisma client singleton
│   │       └── s3.ts               # S3 presigned URL helpers
│   └── prisma/
│       └── schema.prisma
├── infra/                          # Terraform
│   ├── modules/
│   │   ├── network/                # VPC, subnets, security groups
│   │   ├── database/               # Aurora Serverless v2
│   │   ├── ecs/                    # ECS cluster, task defs, services
│   │   └── storage/                # S3 buckets, CloudFront
│   └── environments/
│       ├── dev/
│       └── prod/
├── docker-compose.yml              # local Postgres
├── .gitlab-ci.yml                  # CI/CD pipeline
└── docs/
    ├── plan.md
    ├── schema.md
    └── wireframes/
```

---

## Getting Started (Local Development)

### Prerequisites

- Node.js 20+
- Docker + Docker Compose
- AWS CLI configured
- Azure AD app registration (for SSO)

### Environment Variables

**`apps/web/.env.local`**
```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=<generate with: openssl rand -base64 32>
AZURE_AD_CLIENT_ID=<your-entra-app-client-id>
AZURE_AD_CLIENT_SECRET=<your-entra-app-client-secret>
AZURE_AD_TENANT_ID=<your-tenant-id>
API_BASE_URL=http://localhost:4000
```

**`api/.env`**
```env
DATABASE_URL=postgresql://lms:lms@localhost:5433/lms
NEXTAUTH_SECRET=<same value as web NEXTAUTH_SECRET>
AWS_REGION=us-east-1
S3_UPLOADS_BUCKET=lms-uploads-dev
S3_ASSETS_BUCKET=lms-assets-dev
PORT=4000
NODE_ENV=development

# --- Confluence course publishing (optional) --------------------------------
# All four are required to switch the integration on. Leave any of them unset
# (or empty) and it is disabled: courses, modules and publishing all behave
# exactly as before, the portal is unaffected. Setting only *some* of them logs
# a one-time warning naming the missing keys, rather than failing silently.
CONFLUENCE_BASE_URL=https://<your-site>.atlassian.net
CONFLUENCE_EMAIL=<atlassian account email that owns the API token>
CONFLUENCE_API_TOKEN=<id.atlassian.com → Security → API tokens>
# The space key is the segment after /wiki/spaces/ in any Confluence URL.
CONFLUENCE_SPACE_KEY=LEARN

# Optional: parent page (or folder) the track pages are created under.
# Omit to publish at the space root.
CONFLUENCE_ROOT_PAGE_ID=<page or folder id from the Confluence URL>
# Used for the "Open in LMS" link on each Confluence page.
LMS_PUBLIC_URL=http://localhost:3000
```

### Run locally

```bash
# Start Postgres
docker compose up -d

# API — run DB migrations then start server
cd api
npm install
npx prisma migrate dev --name init
npm run dev

# Frontend — in a separate terminal
cd apps/web
npm install
npm run dev
```

---

## Authentication — Microsoft SSO

1. Register an app in **Azure Portal → Entra ID → App registrations**
2. Set redirect URI: `https://<your-domain>/api/auth/callback/azure-ad`
3. Add API permissions: `openid`, `profile`, `email`, `offline_access`
4. Copy Client ID, Client Secret, Tenant ID into environment variables
5. NextAuth handles token refresh and session management

---

## Content Import

### CSV Format

```csv
module_title,content_title,content_type,url_or_text,duration_minutes,order
Docker Basics,What is Docker?,video,https://youtube.com/...,15,1
Docker Basics,Docker Compose Docs,link,https://docs.docker.com/compose/,0,2
```

### PDF Import

Upload a Confluence PDF export or a structured PDF. The parser extracts headings as modules and body text as content items.

Upload via: **Admin Dashboard → Import → Upload CSV or PDF**

---

## Confluence Publishing

When configured, creating or publishing a course mirrors it into Confluence as a
page tree — a page per track, with each course as a child page carrying the
course metadata and its module/topic outline:

```
<space root, or CONFLUENCE_ROOT_PAGE_ID>
└── DevOps Foundations          ← track page, created on demand
      ├── Intro to Kubernetes   ← course page (outline, tags, link back to the LMS)
      └── Terraform Essentials
```

These are Confluence **pages**, not blog posts — blog posts take no `parentId`,
so they cannot express the Track → Course nesting.

Publishing happens in two ways:

- **Automatically**, debounced, whenever a course, module, content item or topic
  resource changes. Fire-and-forget: a Confluence outage can never fail or delay
  the underlying edit; failures are logged as `[confluence] …`.
- **On demand**, via `POST /api/courses/:id/publish` (course creator, contributor
  or admin), which publishes on the portal *and* to Confluence and reports both
  outcomes. The portal publish is authoritative — `confluence.status` comes back
  as `ok`, `disabled` or `error` without affecting it.

Re-publishing updates the existing page rather than creating a duplicate, and a
same-titled page the integration did not create is never overwritten.

Implementation: `api/src/lib/confluence.ts` (REST client + page rendering) and
`api/src/modules/courses/courses.confluence.ts` (what to publish, and when).

---

## Deployment (AWS ECS)

```bash
# Provision infrastructure (first time)
cd infra/environments/prod
terraform init && terraform apply

# Build and push images (handled by GitLab CI/CD on push to main)
aws ecr get-login-password | docker login --username AWS --password-stdin <ecr-uri>
docker build -t lms-api api/    && docker push <ecr-uri>/lms-api:latest
docker build -t lms-web apps/web/ && docker push <ecr-uri>/lms-web:latest
```

---

## Roles

Roles follow a hierarchy — higher roles inherit all lower-role permissions.

| Role | Level | Access |
|---|---|---|
| `learner` | 1 | Enroll in courses, track own progress, access learning plans |
| `orchestrator` | 2 | Everything a learner can do, plus create and manage their own courses |
| `manager` | 3 | Everything an orchestrator can do, plus manage users, create learning plans, view team analytics |
| `admin` | 4 | Full access — all of the above plus user role management, imports, system config |

Roles are stored in the DB as a PostgreSQL enum. During Entra ID login, Azure AD group claims can be mapped to roles on first login.

---

## Roadmap

- [ ] Phase 1 — Foundation (auth, roles, DB, API skeleton)
- [ ] Phase 2 — Course catalog & content (tracks, courses, modules, content items)
- [ ] Phase 3 — Progress tracking (per-item, per-module, per-course completion)
- [ ] Phase 4 — Learning plans (curated course sequences, plan enrollment)
- [ ] Phase 5 — Import pipeline (CSV, PDF bulk upload)
- [ ] Phase 6 — Polish & hardening (security, observability, performance)

# Implementation Plan — DevOps LMS Portal

## Overview

Phased delivery over ~16 weeks. Each phase ships independently deployable increments. Priority is a working learner experience first, admin tooling second, import pipeline third.

---

## Phase 1 — Foundation (Weeks 1–3)

### Goal
Working skeleton: auth, DB, API, and empty dashboards deployed to ECS.

### Tasks

#### Infrastructure (CDK)
- [ ] VPC with public/private subnets across 2 AZs
- [ ] Aurora PostgreSQL Serverless v2 cluster (dev: `t3.medium` min ACU 0.5)
- [ ] ECS Fargate cluster + ALB
- [ ] ECR repositories: `lms-api`, `lms-web`
- [ ] S3 buckets: `lms-uploads`, `lms-assets` + CloudFront distribution
- [ ] Secrets Manager entries for DB credentials, JWT secret
- [ ] GitLab CI/CD pipeline: CI (lint/test) + CD (ECR push → ECS rolling deploy)

#### Backend (Node.js + Express)
- [ ] Express + TypeScript scaffold with Zod validation middleware
- [ ] Prisma schema v1 — `users` table with `Role` enum (`learner | orchestrator | manager | admin`)
- [ ] `GET /api/health` endpoint
- [ ] JWT middleware (verify NextAuth / Entra ID tokens)
- [ ] Hierarchy-based RBAC middleware — `learner < orchestrator < manager < admin`
- [ ] `POST /api/auth/dev-login` — dev-only token endpoint (disabled in production)
- [ ] `GET /api/users/me` — return current user profile + role
- [ ] `GET /api/users` (manager+) — list all users
- [ ] Seed script — one user per role + printed JWT tokens for local testing

#### Frontend (Next.js)
- [ ] App Router scaffold with TailwindCSS + shadcn/ui
- [ ] NextAuth.js configured with Azure AD provider
- [ ] Login page with "Sign in with Microsoft" button
- [ ] Session-aware layout (Navbar with avatar + role badge)
- [ ] Role-based routing guard (`RoleGuard` component)
- [ ] Learner shell (`/dashboard`) — empty state
- [ ] Admin shell (`/admin`) — empty state
- [ ] 404 / unauthorized pages

#### Deliverable
Authenticated users can log in via SSO and land on their role-appropriate dashboard. Dev login endpoint allows local testing without Entra ID access.

---

## Phase 2 — Course Catalog & Content (Weeks 4–7)

### Goal
Learners can browse courses and consume content. Admins can create and manage courses.

### Tasks

#### Data Model
- [ ] `Course`, `Module`, `ContentItem` tables (see schema.md)
- [ ] `CourseEnrollment` table
- [ ] Prisma migrations

#### Backend
- [ ] `GET /api/tracks` — list tracks
- [ ] `GET /api/courses` — paginated list with filters (track, tag, difficulty, search)
- [ ] `GET /api/courses/:slug` — course detail with modules + content items
- [ ] `POST /api/courses` (orchestrator+) — create course
- [ ] `PATCH /api/courses/:id` (orchestrator+, own course only) — update course
- [ ] `DELETE /api/courses/:id` (admin only)
- [ ] Module and ContentItem CRUD endpoints (orchestrator+, own course only)
- [ ] S3 presigned URL endpoint for thumbnail upload
- [ ] Content type handling: `video`, `doc_link`, `youtube_embed`, `udemy_link`, `markdown`, `pdf`

#### Frontend — Learner
- [ ] Course catalog page: card grid with search + tag filter
- [ ] Course detail page: left sidebar module list + main content area
- [ ] Content viewer components:
  - `YoutubeEmbed` — sandboxed iframe
  - `ExternalLink` — opens in new tab with preview card
  - `MarkdownViewer` — renders markdown content
  - `PDFViewer` — embedded PDF via browser native or react-pdf
  - `UdemyLink` — external link card (Udemy blocks embeds)
- [ ] Enrollment CTA on course detail

#### Frontend — Orchestrator / Admin
- [ ] Course list table with search + actions (orchestrators see only their own courses)
- [ ] Create / Edit course form (title, description, tags, thumbnail upload)
- [ ] Module builder: drag-and-drop reorder, add/remove
- [ ] Content item editor: type selector → context-sensitive fields (URL vs markdown textarea)

#### Deliverable
Admins can build a course. Learners can browse and view content.

---

## Phase 3 — Progress Tracking (Weeks 8–9)

### Goal
Track and visualize completion at content, module, and course level.

### Tasks

#### Backend
- [ ] `POST /api/progress` — mark content item complete/incomplete
- [ ] `GET /api/progress/course/:id` — progress summary for current user
- [ ] `GET /api/admin/analytics/courses` — aggregate completion rates
- [ ] `GET /api/admin/analytics/users` — per-user progress overview
- [ ] Computed fields: module completion % (items done / total), course completion % (modules done / total)

#### Frontend — Learner
- [ ] Progress bar on course cards in catalog
- [ ] Module completion checkmarks in sidebar
- [ ] "Mark as complete" button on each content item
- [ ] Dashboard widgets: "Continue learning", "Recently completed", overall stats ring chart
- [ ] Course completion modal + printable certificate stub

#### Frontend — Admin
- [ ] Analytics table: courses sorted by completion rate
- [ ] User progress table: user → courses enrolled → % complete
- [ ] Drill-down: click user → see their course-level progress

#### Deliverable
Full progress tracking loop: mark complete → see progress update everywhere.

---

## Phase 4 — Learning Plans & Roadmaps (Weeks 10–11)

### Goal
Curated sequences of courses that guide learners through a topic (e.g., "DevOps Foundations Roadmap").

### Tasks

#### Backend
- [ ] `LearningPlan` and `LearningPlanItem` tables
- [ ] CRUD endpoints for learning plans (admin)
- [ ] `POST /api/learning-plans/:id/enroll` — learner self-enrollment
- [ ] `GET /api/learning-plans/:id/progress` — plan-level progress (N of M courses done)

#### Frontend — Learner
- [ ] Learning Plans page: card grid of available plans
- [ ] Plan detail: ordered list of courses with completion state, locked/unlocked based on sequence
- [ ] Dashboard widget: active plan progress

#### Frontend — Admin
- [ ] Learning plan builder: title, description, ordered list of courses (drag-to-reorder)
- [ ] Analytics: plan enrollment counts + completion funnels

---

## Phase 5 — Content Import Pipeline (Weeks 12–13)

### Goal
Bulk-import course content from CSV files or Confluence PDF exports.

### Tasks

#### Backend
- [ ] `POST /api/import/csv` — multipart upload, parse, validate, insert
- [ ] `POST /api/import/pdf` — multipart upload, extract structure with `pdf-parse` + heuristics
- [ ] Import job queue (BullMQ + Redis or SQS + Lambda) for large files
- [ ] Import status polling: `GET /api/import/:jobId`
- [ ] Dry-run mode: return preview without committing
- [ ] Error report: rows that failed validation

#### CSV Schema (supported columns)
```
course_title, course_description, course_tags,
module_title, module_order,
content_title, content_type, content_url, content_body, content_duration_minutes, content_order
```

#### PDF Parsing Strategy
1. Extract text with `pdf-parse`
2. Identify headings (H1 → Course, H2 → Module, H3+ → Content item)
3. Extract URLs from text as reference links
4. Store remainder as markdown body

#### Frontend — Admin
- [ ] Import page: drag-and-drop upload zone (CSV or PDF)
- [ ] Template download button
- [ ] Preview table after parse (before commit)
- [ ] Import progress indicator
- [ ] Error report with row-level detail

---

## Phase 6 — Polish & Hardening (Weeks 14–16)

### Tasks

#### Security
- [ ] Helmet.js headers on API
- [ ] CSP policy on Next.js (restrict iframe origins to youtube.com, docs domains)
- [ ] S3 bucket: block public access, signed URLs only
- [ ] Rate limiting on auth and import endpoints
- [ ] Audit log table: record admin actions (create/delete course, import, user role change)

#### Observability
- [ ] Structured JSON logging (Pino) → CloudWatch Logs
- [ ] AWS X-Ray tracing on ECS tasks
- [ ] CloudWatch dashboard: API latency p50/p99, error rate, DB connections
- [ ] Alarms: 5xx rate > 1%, DB CPU > 80%

#### Performance
- [ ] Next.js ISR for course catalog (revalidate: 60s)
- [ ] Prisma connection pooling (PgBouncer via RDS Proxy)
- [ ] CloudFront cache for static assets and CDN-hosted PDFs
- [ ] Pagination on all list endpoints (cursor-based)

#### UX
- [ ] Dark mode toggle (TailwindCSS `dark:` + localStorage)
- [ ] Skeleton loaders on all async content
- [ ] Empty states with actionable CTAs
- [ ] Mobile-responsive layout audit
- [ ] Accessibility audit (axe-core, keyboard navigation)

---

## Architecture Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Frontend framework | Next.js 14 App Router | SSR for SEO-irrelevant but useful for perf; RSC reduces client bundle |
| API framework | Node.js + Express | Familiar to all Node.js devs; minimal overhead; flexible middleware chain |
| ORM | Prisma | Type-safe queries; excellent Aurora PG support; migration tooling |
| Auth | NextAuth.js + Azure AD | Battle-tested; handles token refresh; session stored in JWT cookie |
| CSS | Tailwind + shadcn/ui | Consistent design system; copy-paste components; no runtime CSS |
| Container | ECS Fargate | No EC2 management; scales to zero; fits existing AWS footprint |
| DB | Aurora Serverless v2 | Auto-scales; compatible with standard Postgres client; no idle cost |
| Queue | SQS (for import jobs) | Managed; no Redis to operate; sufficient for batch import workload |
| IaC | Terraform | HCL modules; widely adopted; remote state in S3; environment-based workspaces |

---

## Team & Ownership (Suggested)

| Area | Owner |
|---|---|
| Frontend | 1 FE engineer |
| Backend API | 1 BE engineer |
| Infrastructure / CDK | 1 DevOps / Platform engineer |
| Design / UX | Shared / Figma AI-assist |
| PM / QA | 1 person |

---

## Milestones

| Milestone | Week | Criteria |
|---|---|---|
| M1: Auth working | 3 | SSO login → role dashboard |
| M2: First course live | 7 | Admin creates course; learner views content |
| M3: Progress tracking | 9 | Mark complete → % updates across UI |
| M4: Learning plans | 11 | Roadmap enrolled; plan progress visible |
| M5: Import pipeline | 13 | CSV upload → course created in < 30s |
| M6: Production ready | 16 | Monitoring, security hardening, load tested |

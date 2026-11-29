# Database Schema — Presidio Learn LMS

Aurora PostgreSQL Serverless v2. Managed via **Prisma ORM** from the Node.js + Express backend. All tables use UUID primary keys. Soft deletes via `deleted_at`. Timestamps in UTC.

---

## Entity Relationship Overview

```
User ──< Enrollment >── Course ──< Module ──< ContentItem
 │                        │
 └──< UserProgress         └──< CourseTag
 │
 └──< LearningPlanEnrollment >── LearningPlan ──< LearningPlanItem >── Course
 │
 └── Role (enum)

ImportJob ──> Course (created from)
AuditLog ──> User (actor)
```

---

## Tables

### `users`

```sql
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  azure_oid     TEXT UNIQUE NOT NULL,        -- Azure AD object ID (stable across renames)
  email         TEXT UNIQUE NOT NULL,
  display_name  TEXT NOT NULL,
  avatar_url    TEXT,
  role          role_enum NOT NULL DEFAULT 'learner',  -- learner | orchestrator | manager | admin
  is_active     BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);

CREATE TYPE role_enum AS ENUM ('learner', 'orchestrator', 'manager', 'admin');

CREATE INDEX idx_users_azure_oid ON users(azure_oid);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
```

**Notes:**
- `azure_oid` is the immutable Azure AD `oid` claim — use this, not email, for identity matching
- `role` uses a PostgreSQL enum enforced at the DB level. Hierarchy: `learner < orchestrator < manager < admin`. Higher roles inherit lower-role permissions (an orchestrator can also enroll in and take courses as a learner).
- Sync `display_name` and `email` from Azure AD claims on each login

---

### `courses`

```sql
CREATE TABLE courses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT UNIQUE NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  thumbnail_key   TEXT,                     -- S3 object key
  difficulty      TEXT NOT NULL DEFAULT 'beginner',  -- beginner | intermediate | advanced
  estimated_hours NUMERIC(5,1),
  is_published    BOOLEAN NOT NULL DEFAULT false,
  created_by      UUID NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_courses_slug ON courses(slug);
CREATE INDEX idx_courses_is_published ON courses(is_published) WHERE deleted_at IS NULL;
CREATE INDEX idx_courses_created_by ON courses(created_by);
```

---

### `course_tags`

```sql
CREATE TABLE course_tags (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  tag       TEXT NOT NULL,

  UNIQUE(course_id, tag)
);

CREATE INDEX idx_course_tags_tag ON course_tags(tag);
```

---

### `modules`

```sql
CREATE TABLE modules (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT,
  sort_order   INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);

CREATE INDEX idx_modules_course_id ON modules(course_id);
CREATE INDEX idx_modules_sort_order ON modules(course_id, sort_order);
```

---

### `content_items`

```sql
CREATE TABLE content_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id       UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  content_type    TEXT NOT NULL,
  -- content_type values:
  --   youtube_embed   — YouTube video (iframe embed)
  --   udemy_link      — Udemy course link (external, no embed)
  --   doc_link        — External documentation link
  --   markdown        — Inline markdown content
  --   pdf             — PDF stored in S3
  --   confluence_link — Confluence page link
  url             TEXT,                    -- for link/embed types
  body            TEXT,                    -- for markdown type
  s3_key          TEXT,                    -- for pdf type
  duration_minutes INT,                   -- estimated read/watch time
  sort_order      INT NOT NULL DEFAULT 0,
  is_required     BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_content_items_module_id ON content_items(module_id);
CREATE INDEX idx_content_items_sort_order ON content_items(module_id, sort_order);
```

---

### `enrollments`

```sql
CREATE TABLE enrollments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  enrolled_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,

  UNIQUE(user_id, course_id)
);

CREATE INDEX idx_enrollments_user_id ON enrollments(user_id);
CREATE INDEX idx_enrollments_course_id ON enrollments(course_id);
```

---

### `user_progress`

Tracks completion of individual content items. Module and course completion are derived.

```sql
CREATE TABLE user_progress (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_item_id UUID NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  completed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  time_spent_sec  INT,                     -- optional: track time on page

  UNIQUE(user_id, content_item_id)
);

CREATE INDEX idx_user_progress_user_id ON user_progress(user_id);
CREATE INDEX idx_user_progress_content_item_id ON user_progress(content_item_id);
```

**Derived metrics (computed at query time or materialized view):**

```sql
-- Module completion %
SELECT
  m.id AS module_id,
  COUNT(ci.id) FILTER (WHERE up.id IS NOT NULL) AS completed_count,
  COUNT(ci.id) AS total_count,
  ROUND(
    100.0 * COUNT(ci.id) FILTER (WHERE up.id IS NOT NULL) / NULLIF(COUNT(ci.id), 0), 1
  ) AS pct_complete
FROM modules m
JOIN content_items ci ON ci.module_id = m.id AND ci.deleted_at IS NULL
LEFT JOIN user_progress up ON up.content_item_id = ci.id AND up.user_id = $1
WHERE m.id = $2
GROUP BY m.id;
```

---

### `learning_plans`

```sql
CREATE TABLE learning_plans (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  description TEXT,
  slug        TEXT UNIQUE NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_by  UUID NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
```

---

### `learning_plan_items`

```sql
CREATE TABLE learning_plan_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_plan_id UUID NOT NULL REFERENCES learning_plans(id) ON DELETE CASCADE,
  course_id        UUID NOT NULL REFERENCES courses(id),
  sort_order       INT NOT NULL DEFAULT 0,
  is_required      BOOLEAN NOT NULL DEFAULT true,

  UNIQUE(learning_plan_id, course_id)
);

CREATE INDEX idx_lpi_plan_id ON learning_plan_items(learning_plan_id);
```

---

### `learning_plan_enrollments`

```sql
CREATE TABLE learning_plan_enrollments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  learning_plan_id UUID NOT NULL REFERENCES learning_plans(id),
  enrolled_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at     TIMESTAMPTZ,

  UNIQUE(user_id, learning_plan_id)
);

CREATE INDEX idx_lpe_user_id ON learning_plan_enrollments(user_id);
```

---

### `import_jobs`

```sql
CREATE TABLE import_jobs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by   UUID NOT NULL REFERENCES users(id),
  file_type    TEXT NOT NULL,         -- csv | pdf
  s3_key       TEXT NOT NULL,         -- uploaded file location
  status       TEXT NOT NULL DEFAULT 'pending',
  -- status: pending | processing | preview_ready | committed | failed
  preview_data JSONB,                 -- parsed rows before commit
  error_detail JSONB,                 -- per-row errors
  course_id    UUID REFERENCES courses(id),  -- set after commit
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_import_jobs_created_by ON import_jobs(created_by);
CREATE INDEX idx_import_jobs_status ON import_jobs(status);
```

---

### `audit_logs`

```sql
CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL,          -- course.create | course.delete | user.role_change | import.commit | ...
  entity_type TEXT NOT NULL,          -- course | user | module | import_job
  entity_id   UUID,
  metadata    JSONB,                  -- before/after state or other context
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_actor_id ON audit_logs(actor_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
```

---

## Prisma Schema (Abbreviated)

```prisma
// api/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Role {
  learner
  orchestrator
  manager
  admin
}

model User {
  id          String   @id @default(uuid())
  azureOid    String   @unique @map("azure_oid")
  email       String   @unique
  displayName String   @map("display_name")
  avatarUrl   String?  @map("avatar_url")
  role        Role     @default(learner)
  isActive    Boolean  @default(true) @map("is_active")
  lastLoginAt DateTime? @map("last_login_at")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  deletedAt   DateTime? @map("deleted_at")

  enrollments             Enrollment[]
  progress                UserProgress[]
  learningPlanEnrollments LearningPlanEnrollment[]
  createdCourses          Course[]
  importJobs              ImportJob[]
  auditLogs               AuditLog[]

  @@map("users")
}

model Course {
  id             String   @id @default(uuid())
  slug           String   @unique
  title          String
  description    String?
  thumbnailKey   String?  @map("thumbnail_key")
  difficulty     String   @default("beginner")
  estimatedHours Decimal? @map("estimated_hours")
  isPublished    Boolean  @default(false) @map("is_published")
  createdBy      String   @map("created_by")
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")
  deletedAt      DateTime? @map("deleted_at")

  creator      User               @relation(fields: [createdBy], references: [id])
  tags         CourseTag[]
  modules      Module[]
  enrollments  Enrollment[]
  planItems    LearningPlanItem[]

  @@map("courses")
}

model Module {
  id          String   @id @default(uuid())
  courseId    String   @map("course_id")
  title       String
  description String?
  sortOrder   Int      @default(0) @map("sort_order")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  deletedAt   DateTime? @map("deleted_at")

  course       Course        @relation(fields: [courseId], references: [id])
  contentItems ContentItem[]

  @@map("modules")
}

model ContentItem {
  id              String   @id @default(uuid())
  moduleId        String   @map("module_id")
  title           String
  contentType     String   @map("content_type")
  url             String?
  body            String?
  s3Key           String?  @map("s3_key")
  durationMinutes Int?     @map("duration_minutes")
  sortOrder       Int      @default(0) @map("sort_order")
  isRequired      Boolean  @default(true) @map("is_required")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")
  deletedAt       DateTime? @map("deleted_at")

  module   Module         @relation(fields: [moduleId], references: [id])
  progress UserProgress[]

  @@map("content_items")
}

model Enrollment {
  id          String   @id @default(uuid())
  userId      String   @map("user_id")
  courseId    String   @map("course_id")
  enrolledAt  DateTime @default(now()) @map("enrolled_at")
  completedAt DateTime? @map("completed_at")

  user   User   @relation(fields: [userId], references: [id])
  course Course @relation(fields: [courseId], references: [id])

  @@unique([userId, courseId])
  @@map("enrollments")
}

model UserProgress {
  id            String   @id @default(uuid())
  userId        String   @map("user_id")
  contentItemId String   @map("content_item_id")
  completedAt   DateTime @default(now()) @map("completed_at")
  timeSpentSec  Int?     @map("time_spent_sec")

  user        User        @relation(fields: [userId], references: [id])
  contentItem ContentItem @relation(fields: [contentItemId], references: [id])

  @@unique([userId, contentItemId])
  @@map("user_progress")
}

model LearningPlan {
  id          String   @id @default(uuid())
  title       String
  description String?
  slug        String   @unique
  isPublished Boolean  @default(false) @map("is_published")
  createdBy   String   @map("created_by")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  deletedAt   DateTime? @map("deleted_at")

  creator     User                     @relation(fields: [createdBy], references: [id])
  items       LearningPlanItem[]
  enrollments LearningPlanEnrollment[]

  @@map("learning_plans")
}

model LearningPlanItem {
  id             String  @id @default(uuid())
  learningPlanId String  @map("learning_plan_id")
  courseId       String  @map("course_id")
  sortOrder      Int     @default(0) @map("sort_order")
  isRequired     Boolean @default(true) @map("is_required")

  plan   LearningPlan @relation(fields: [learningPlanId], references: [id])
  course Course       @relation(fields: [courseId], references: [id])

  @@unique([learningPlanId, courseId])
  @@map("learning_plan_items")
}

model LearningPlanEnrollment {
  id             String   @id @default(uuid())
  userId         String   @map("user_id")
  learningPlanId String   @map("learning_plan_id")
  enrolledAt     DateTime @default(now()) @map("enrolled_at")
  completedAt    DateTime? @map("completed_at")

  user         User         @relation(fields: [userId], references: [id])
  learningPlan LearningPlan @relation(fields: [learningPlanId], references: [id])

  @@unique([userId, learningPlanId])
  @@map("learning_plan_enrollments")
}

model ImportJob {
  id          String   @id @default(uuid())
  createdBy   String   @map("created_by")
  fileType    String   @map("file_type")
  s3Key       String   @map("s3_key")
  status      String   @default("pending")
  previewData Json?    @map("preview_data")
  errorDetail Json?    @map("error_detail")
  courseId    String?  @map("course_id")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  creator User @relation(fields: [createdBy], references: [id])

  @@map("import_jobs")
}

model AuditLog {
  id         String   @id @default(uuid())
  actorId    String   @map("actor_id")
  action     String
  entityType String   @map("entity_type")
  entityId   String?  @map("entity_id")
  metadata   Json?
  createdAt  DateTime @default(now()) @map("created_at")

  actor User @relation(fields: [actorId], references: [id])

  @@map("audit_logs")
}
```

---

## Key Indexes Summary

| Table | Index | Purpose |
|---|---|---|
| users | azure_oid | SSO login lookup |
| users | email | Uniqueness check |
| courses | slug | URL routing |
| courses | is_published | Catalog filter |
| content_items | module_id, sort_order | Ordered content fetch |
| user_progress | user_id | Per-user progress queries |
| user_progress | (user_id, content_item_id) | Upsert dedup |
| enrollments | (user_id, course_id) | Enrollment check |
| audit_logs | created_at DESC | Recent activity queries |

---

## Notes

- All foreign keys cascade deletes where appropriate (content deleted when module deleted, etc.)
- Soft deletes on `courses`, `modules`, `content_items` — filter `WHERE deleted_at IS NULL`
- `user_progress` is append-only effectively (unique constraint per user+item) — use upsert
- Aurora Serverless v2 scales ACUs automatically; use RDS Proxy for connection pooling in ECS

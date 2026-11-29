# Database Schema — Presidio LMS

All tables use PostgreSQL. UUIDs are the primary key on every model. Soft-deletes (`deletedAt`) are used on Users, Courses, Modules, ContentItems, and LearningPlans. All other models use hard deletes.

---

## Entity Relationship Overview

```
Track
 └── Course (many)
      ├── CourseTag (many)
      ├── CourseContributor (many) ←→ User
      ├── Module (many)
      │    └── ContentItem (many)
      │         ├── TopicResource (many)
      │         ├── UserProgress (many) ←→ User
      │         └── Submission (many) ←→ User
      ├── Enrollment (many) ←→ User
      ├── LearningPlanItem (many) ←→ LearningPlan
      │    └── LearningPlanEnrollment (many) ←→ User
      └── BatchCourse (many) ←→ Batch

Batch
 ├── BatchMember (many) ←→ User
 └── BatchCourse (many) ←→ Course

User
 ├── createdCourses → Course
 ├── contributingTo → CourseContributor
 ├── enrollments → Enrollment
 ├── progress → UserProgress
 ├── submissions → Submission
 ├── reviewedSubmissions → Submission (as reviewer)
 ├── createdLearningPlans → LearningPlan
 ├── learningPlanEnrollments → LearningPlanEnrollment
 ├── importJobs → ImportJob
 ├── auditLogs → AuditLog
 ├── createdBatches → Batch
 └── batchMemberships → BatchMember
```

---

## Models

### User

The central identity model. Each user has exactly one role and is looked up by their Azure Object ID (not email) on every authenticated request.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| azureOid | String | Unique. Azure AD Object ID — JWT `sub` field |
| email | String | Unique |
| displayName | String | |
| avatarUrl | String? | Nullable |
| role | Enum | `learner \| orchestrator \| manager \| admin` |
| isActive | Boolean | Default true. Soft-disable without deleting |
| lastLoginAt | DateTime? | Nullable |
| createdAt | DateTime | |
| updatedAt | DateTime | |
| deletedAt | DateTime? | Soft-delete |

**Role meanings:**
- `learner` — takes courses, submits work, tracks their own progress
- `orchestrator` — creates and manages courses they own or contribute to, reviews submissions
- `manager` — oversight: sees all enrollments and progress, can enroll others
- `admin` — full system access: manages users, tracks, everything

---

### Track

Top-level grouping for courses (e.g. "DevOps Foundations", "Cloud Engineering").

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| slug | String | Unique. URL-safe identifier (`devops-foundations`) |
| title | String | |
| description | String? | |
| iconKey | String? | S3 object key for the track icon |
| isPublished | Boolean | Default false. Learners only see published tracks |
| sortOrder | Int | Default 0. Controls display order |
| createdAt | DateTime | |
| updatedAt | DateTime | |

---

### Course

A learning course that belongs to a track (optional) and contains modules.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| trackId | UUID? | FK → Track. Nullable — a course can be untracked |
| slug | String | Unique. URL-safe identifier |
| title | String | |
| description | String? | |
| thumbnailKey | String? | S3 object key |
| difficulty | String | `beginner \| intermediate \| advanced`. Default `beginner` |
| estimatedHours | Decimal? | |
| isPublished | Boolean | Default false. Learners only see published courses |
| createdBy | UUID | FK → User. The orchestrator who created it |
| createdAt | DateTime | |
| updatedAt | DateTime | |
| deletedAt | DateTime? | Soft-delete |

---

### CourseTag

Many-to-many tags on a course. Each row is one tag string.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| courseId | UUID | FK → Course (cascade delete) |
| tag | String | e.g. `kubernetes`, `containers` |

Unique constraint: `(courseId, tag)`.

---

### CourseContributor

Links a user to a course as a contributor. Any role (learner, manager, orchestrator) can be a contributor. Contributors get edit access to modules and content items regardless of their global role.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| courseId | UUID | FK → Course (cascade delete) |
| userId | UUID | FK → User (cascade delete) |
| addedAt | DateTime | Default now() |

Unique constraint: `(courseId, userId)`.

---

### Module

A chapter or section inside a course. Ordered by `sortOrder`.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| courseId | UUID | FK → Course (cascade delete) |
| title | String | |
| description | String? | |
| sortOrder | Int | Default 0 |
| createdAt | DateTime | |
| updatedAt | DateTime | |
| deletedAt | DateTime? | Soft-delete |

---

### ContentItem

A single learning unit inside a module (video, reading, assignment, quiz, etc.).

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| moduleId | UUID | FK → Module (cascade delete) |
| title | String | |
| contentType | String | e.g. `youtube_embed`, `pdf`, `text`, `assignment` |
| url | String? | External URL for videos/links |
| s3Key | String? | S3 object key for uploaded files |
| durationMinutes | Int? | |
| sortOrder | Int | Default 0 |
| isRequired | Boolean | Default true |
| summary | String? | Short text summary |
| keyIdeas | Json? | Structured list of key takeaways |
| body | String? | Long-form markdown body |
| topicAtAGlance | Json? | Structured quick-reference data |
| requiresSubmission | Boolean | Default false. If true, learners must submit work |
| allowedSubmissionTypes | Json? | Array of allowed types: `gitlab_url`, `file_upload`, `text` |
| submissionInstructions | String? | Shown to learners before they submit |
| createdAt | DateTime | |
| updatedAt | DateTime | |
| deletedAt | DateTime? | Soft-delete |

---

### TopicResource

Extra supplementary links/readings attached to a content item (articles, videos, docs). Hard delete — no `deletedAt`.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| contentItemId | UUID | FK → ContentItem (cascade delete) |
| resourceType | String | e.g. `article`, `video`, `documentation`, `course` |
| title | String | |
| url | String | External URL |
| author | String? | |
| sourceLabel | String? | Display name of the source (e.g. `Medium`, `YouTube`) |
| durationMinutes | Int? | For video/audio resources |
| sortOrder | Int | Default 0 |
| createdAt | DateTime | |

---

### Submission

A learner's submitted work for a content item. One submission per user per content item (unique constraint).

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| userId | UUID | FK → User (cascade delete) |
| contentItemId | UUID | FK → ContentItem (cascade delete) |
| submissionType | String | `gitlab_url \| file_upload \| text` |
| gitlabUrl | String? | Required when type is `gitlab_url` |
| s3Key | String? | Required when type is `file_upload` |
| fileName | String? | |
| fileSizeBytes | Int? | |
| status | String | `submitted \| approved \| rejected`. Default `submitted` |
| reviewerId | UUID? | FK → User (set null on delete). Who reviewed it |
| reviewerNotes | String? | Feedback from reviewer |
| reviewedAt | DateTime? | |
| submittedAt | DateTime | Default now() |
| updatedAt | DateTime | |

Unique constraint: `(userId, contentItemId)` — one submission per user per item.

---

### Enrollment

Tracks which users are enrolled in which courses.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| userId | UUID | FK → User (cascade delete) |
| courseId | UUID | FK → Course (cascade delete) |
| enrolledAt | DateTime | Default now() |
| completedAt | DateTime? | Stamped when the course is marked complete |

Unique constraint: `(userId, courseId)`.

---

### UserProgress

Records completion of a single content item by a user. One row per user per item.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| userId | UUID | FK → User (cascade delete) |
| contentItemId | UUID | FK → ContentItem (cascade delete) |
| completedAt | DateTime | Default now() |
| timeSpentSec | Int? | Optional time-on-task measurement |

Unique constraint: `(userId, contentItemId)`.

---

### LearningPlan

A curated, ordered sequence of courses — a "learning path".

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| title | String | |
| description | String? | |
| slug | String | Unique |
| isPublished | Boolean | Default false |
| createdBy | UUID | FK → User |
| createdAt | DateTime | |
| updatedAt | DateTime | |
| deletedAt | DateTime? | Soft-delete |

---

### LearningPlanItem

An ordered course within a learning plan.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| learningPlanId | UUID | FK → LearningPlan (cascade delete) |
| courseId | UUID | FK → Course |
| sortOrder | Int | Default 0 |
| isRequired | Boolean | Default true |

Unique constraint: `(learningPlanId, courseId)`.

---

### LearningPlanEnrollment

Tracks which users are enrolled in which learning plans.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| userId | UUID | FK → User (cascade delete) |
| learningPlanId | UUID | FK → LearningPlan |
| enrolledAt | DateTime | Default now() |
| completedAt | DateTime? | |

Unique constraint: `(userId, learningPlanId)`.

---

### ImportJob

Tracks curriculum file import operations (parse + commit).

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| createdBy | UUID | FK → User |
| fileType | String | e.g. `md`, `pdf` |
| s3Key | String | Location of the uploaded file |
| status | String | `pending \| processing \| done \| failed` |
| previewData | Json? | Parsed preview data |
| errorDetail | Json? | Error info if the import failed |
| courseId | UUID? | Populated after commit |
| createdAt | DateTime | |
| updatedAt | DateTime | |

---

### AuditLog

Append-only log of significant actions for compliance and debugging.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| actorId | UUID | FK → User who performed the action |
| action | String | e.g. `course.create`, `user.role_change` |
| entityType | String | e.g. `Course`, `User` |
| entityId | String? | ID of the affected entity |
| metadata | Json? | Extra context (old value, new value, etc.) |
| createdAt | DateTime | |

---

### Batch

A managed training cohort — groups users together and assigns courses to them with optional start/end dates. Adding users or courses to a batch auto-enrolls the relevant parties. Hard delete — no `deletedAt`.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| name | String | e.g. `New Hire Onboarding — Jan 2025` |
| description | String? | |
| startDate | DateTime? | Optional. Display-only; does not gate access |
| endDate | DateTime? | Optional. After this date, incomplete members are flagged overdue |
| createdBy | UUID | FK → User (manager or admin who created it) |
| createdAt | DateTime | |
| updatedAt | DateTime | |

---

### BatchMember

Join table linking a user to a batch. Hard delete.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| batchId | UUID | FK → Batch (cascade delete) |
| userId | UUID | FK → User (cascade delete) |
| addedAt | DateTime | Default now() |

Unique constraint: `(batchId, userId)`.

---

### BatchCourse

Join table linking a course to a batch. Hard delete.

| Column | Type | Notes |
|---|---|---|
| id | UUID | PK |
| batchId | UUID | FK → Batch (cascade delete) |
| courseId | UUID | FK → Course (cascade delete) |
| addedAt | DateTime | Default now() |

Unique constraint: `(batchId, courseId)`.

---

## Key Design Decisions

| Decision | Reason |
|---|---|
| `azureOid` as the lookup key, not email | Email can change; Azure OID never does |
| Soft-delete on User, Course, Module, ContentItem, LearningPlan | Preserves history and foreign key integrity |
| Hard delete on Track, TopicResource, Enrollment, UserProgress, Submission | These don't need audit trails; hard delete is simpler |
| One submission per user per content item (unique constraint) | Enforced at DB level; resubmission is an update, not a new row |
| `CourseContributor` with no role column | Contributor access is binary — you either have it or you don't. Role-within-course is a future feature if needed |
| `LearningPlan` separate from `Course` | A plan is a meta-layer grouping courses; courses can belong to multiple plans |
| `Batch` separate from `LearningPlan` | LearningPlan is content-centric (a reusable curriculum); Batch is people-centric (a time-bound cohort). Adding users/courses to a batch auto-enrolls without touching LearningPlan logic |
| Hard delete on `Batch`, `BatchMember`, `BatchCourse` | Batches are operational records; history is tracked via Enrollment timestamps, not batch soft-deletes |
| `endDate` does not revoke access | After endDate, users remain enrolled. The progress endpoint surfaces overdue status — access control is never changed |

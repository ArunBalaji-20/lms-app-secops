// Tiny fetch wrapper for the LMS Express API.
//
// Every call goes to "/api/*" on the page's own origin: on AWS the ALB routes
// it to the API; locally next.config.mjs rewrites it to the API on :4000. That
// keeps the browser on one origin (no CORS) and means the token below is the
// exact same JWT Swagger uses.
import type { SubmissionType } from './submissionTypes';

export type Role = 'learner' | 'orchestrator' | 'manager' | 'admin';

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * From GET /api/users/me: admin, or creator / contributor (any role) / track owner of
   * at least one course — i.e. has learner submissions to review.
   */
  canReviewSubmissions?: boolean;
  /** From GET /api/users/me: has ever submitted work (any role) — shows the My Submissions link. */
  hasSubmissions?: boolean;
}

export interface DevLoginResponse {
  accessToken: string;
  user: Pick<User, 'id' | 'email' | 'displayName' | 'role'>;
}

const BASE_URL = '/api';

interface ApiErrorBody {
  error?: { message?: string };
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  const body = (await res.json().catch(() => null)) as (T & ApiErrorBody) | null;

  if (!res.ok) {
    const message = body?.error?.message ?? `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return body as T;
}

/** What the UI may offer in this environment; decided by the API (off in production). */
export interface AppConfig {
  devLogin: boolean;
  sso: boolean;
  /** Set when SSO runs in the browser with MSAL.js (OIDC_FLOW=browser). */
  ssoBrowser: SsoBrowserConfig | null;
  apiDocsUrl: string | null;
  /** e.g. "development"; null in production. */
  environment: string | null;
  version: string;
}

export interface SsoBrowserConfig {
  clientId: string;
  /** e.g. https://login.microsoftonline.com/<tenant-id> */
  authority: string;
}

/** GET /api/config */
export function getAppConfig(): Promise<AppConfig> {
  return request<AppConfig>('/config');
}

/** POST /api/auth/sso/browser/start — a nonce for the MSAL sign-in (also set in a cookie). */
export function startBrowserSso(): Promise<{ nonce: string }> {
  return request<{ nonce: string }>('/auth/sso/browser/start', { method: 'POST' });
}

/** POST /api/auth/sso/browser/exchange — trade the provider's ID token for the app's JWT. */
export function exchangeSsoIdToken(idToken: string): Promise<{ accessToken: string }> {
  return request<{ accessToken: string }>('/auth/sso/browser/exchange', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
}

export type DevAccount = Pick<User, 'email' | 'displayName' | 'role'>;

/** GET /api/auth/dev-accounts — every active user, for one-click sign-in on the login page (dev only). */
export function listDevAccounts(): Promise<DevAccount[]> {
  return request<DevAccount[]>('/auth/dev-accounts');
}

/** POST /api/auth/dev-login — exchange a seeded email for a JWT (dev only). */
export function devLogin(email: string): Promise<DevLoginResponse> {
  return request<DevLoginResponse>('/auth/dev-login', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** GET /api/users/me — the profile for the bearer token (also validates it). */
export function getMe(token: string): Promise<User> {
  return request<User>('/users/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ---------------------------------------------------------------------------
// My courses & progress (GET /api/enrollments/me, GET /api/progress/me,
// GET /api/courses/{slug}) — everything the "Track progress" page needs.
// ---------------------------------------------------------------------------

export interface EnrollmentCourseSummary {
  id: string;
  slug: string;
  title: string;
  difficulty: string;
  isPublished: boolean;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  completedAt: string | null;
  course: EnrollmentCourseSummary | null;
}

export interface ProgressContentItemSummary {
  id: string;
  title: string;
  contentType: string;
  module: { id: string; title: string; courseId: string } | null;
}

export interface ProgressRecord {
  id: string;
  userId: string;
  contentItemId: string;
  completedAt: string;
  timeSpentSec: number | null;
  contentItem: ProgressContentItemSummary | null;
}

export interface CourseDetailContentItem {
  id: string;
  title: string;
  contentType: string;
  url: string | null;
  durationMinutes: number | null;
  sortOrder: number;
  isRequired: boolean;
}

export interface CourseDetailModule {
  id: string;
  title: string;
  description: string | null;
  sortOrder: number;
  contentItems: CourseDetailContentItem[];
}

export interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  difficulty: string;
  estimatedHours: number | null;
  /** Null when the course isn't filed under a track (e.g. a track owner removed it). */
  trackId: string | null;
  isPublished: boolean;
  tags: string[];
  createdBy: string;
  creator: { id: string; displayName: string; email: string };
  /** Co-editors, in the order they were added (public names only). */
  contributors?: { id: string; displayName: string }[];
  modules: CourseDetailModule[];
  /**
   * What the caller may do to this course, computed by the API.
   * canEdit: creator, contributor (any role) or admin.
   * canDelete: creator or admin — also covers unpublishing and deleting
   * modules, content items and resources.
   */
  viewerAccess?: { canEdit: boolean; canDelete: boolean };
}

export interface Contributor {
  courseId: string;
  userId: string;
  addedAt: string;
  user: { id: string; displayName: string; email: string; avatarUrl: string | null; role: Role };
}

/** GET /api/courses/:courseId/contributors (creator/contributor/admin). */
export function listContributors(token: string, courseId: string): Promise<Contributor[]> {
  return request<Contributor[]>(`/courses/${encodeURIComponent(courseId)}/contributors`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/courses/:courseId/contributors { userId } (creator/admin). */
export function addContributor(token: string, courseId: string, userId: string): Promise<Contributor> {
  return request<Contributor>(`/courses/${encodeURIComponent(courseId)}/contributors`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ userId }),
  });
}

/** DELETE /api/courses/:courseId/contributors/:userId (creator/admin). */
export function removeContributor(token: string, courseId: string, userId: string): Promise<void> {
  return request<void>(`/courses/${encodeURIComponent(courseId)}/contributors/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface CourseSummary {
  id: string;
  trackId: string | null;
  slug: string;
  title: string;
  description: string | null;
  thumbnailKey: string | null;
  difficulty: string;
  estimatedHours: number | null;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  creator: { id: string; displayName: string; email: string };
  /** Co-editors, in the order they were added (public names only). */
  contributors?: { id: string; displayName: string }[];
  _count: { modules: number; enrollments: number };
}

export interface CourseListResult {
  data: CourseSummary[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ListCoursesParams {
  page?: number;
  pageSize?: number;
  track?: string;
  tag?: string;
  difficulty?: string;
  search?: string;
}

/** GET /api/enrollments/me — courses assigned to (or self-enrolled by) the caller. */
export function listMyEnrollments(token: string): Promise<Enrollment[]> {
  return request<Enrollment[]>('/enrollments/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/progress/me — every content item the caller has completed, across all courses. */
export function listMyProgress(token: string): Promise<ProgressRecord[]> {
  return request<ProgressRecord[]>('/progress/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/courses/{slug} — course detail with modules + content items, used to size progress. */
export function getCourseBySlug(token: string, slug: string): Promise<CourseDetail> {
  return request<CourseDetail>(`/courses/${encodeURIComponent(slug)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * GET /api/courses — paginated course catalog. Learner/orchestrator tokens only see
 * published courses; manager/admin tokens see everything non-deleted (server-side rule).
 */
export function listCourses(token: string, params: ListCoursesParams = {}): Promise<CourseListResult> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.track) query.set('track', params.track);
  if (params.tag) query.set('tag', params.tag);
  if (params.difficulty) query.set('difficulty', params.difficulty);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();

  return request<CourseListResult>(`/courses${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/tracks — top-level catalog groupings (e.g. "Cloud Security Training"). */
export interface Track {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  iconKey: string | null;
  isPublished: boolean;
  sortOrder: number;
  /** The orchestrator/admin responsible for the track; null for older, admin-managed tracks. */
  createdBy: string | null;
  creator: { id: string; displayName: string } | null;
}
export function listTracks(token: string): Promise<Track[]> {
  return request<Track[]>('/tracks', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/tracks/{slug} — a single track, for the track detail page. */
export function getTrackBySlug(token: string, slug: string): Promise<Track> {
  return request<Track>(`/tracks/${encodeURIComponent(slug)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface CreateTrackInput {
  /** lowercase words separated by hyphens — must be unique (409 otherwise). */
  slug: string;
  title: string;
  description?: string;
  isPublished?: boolean;
  sortOrder?: number;
}

/**
 * POST /api/tracks — create a track. Orchestrators, managers and admins; the
 * caller becomes its creator and is the only non-admin who can edit or delete it.
 *
 * `iconKey` is part of the API's TrackInput but deliberately not exposed here:
 * this frontend picks a track's icon from `trackThemeIndex(id)`, so the field
 * would have no effect on anything rendered.
 */
export function createTrack(token: string, input: CreateTrackInput): Promise<Track> {
  return request<Track>('/tracks', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** PATCH /api/tracks/{id} — the track's creator or an admin. */
export function updateTrack(token: string, trackId: string, input: Partial<CreateTrackInput>): Promise<Track> {
  return request<Track>(`/tracks/${encodeURIComponent(trackId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** DELETE /api/tracks/{id} — the track's creator or an admin, and only once it has no courses (409 otherwise). */
export function deleteTrack(token: string, trackId: string): Promise<void> {
  return request<void>(`/tracks/${encodeURIComponent(trackId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * DELETE /api/tracks/{id}/courses/{courseId} — the track's creator or an admin
 * takes a course off their track. The course keeps its owner and content and is
 * left with no track until its owner picks one.
 */
export function removeCourseFromTrack(token: string, trackId: string, courseId: string): Promise<void> {
  return request<void>(`/tracks/${encodeURIComponent(trackId)}/courses/${encodeURIComponent(courseId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface TransferOwnershipResult {
  course: { id: string; title: string; slug: string };
  previousOwner: { id: string; displayName: string };
  newOwner: { id: string; displayName: string };
  previousOwnerKeptAsContributor: boolean;
}

/**
 * POST /api/courses/{id}/transfer-ownership — the course creator or an admin.
 * The new owner must be an active orchestrator, manager or admin.
 */
export function transferCourseOwnership(
  token: string,
  courseId: string,
  newOwnerId: string,
  keepPreviousOwnerAsContributor: boolean,
): Promise<TransferOwnershipResult> {
  return request<TransferOwnershipResult>(`/courses/${encodeURIComponent(courseId)}/transfer-ownership`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ newOwnerId, keepPreviousOwnerAsContributor }),
  });
}

/** POST /api/courses/{courseId}/enroll — self-enroll the caller in a course. */
export function enrollInCourse(token: string, courseId: string): Promise<Enrollment> {
  return request<Enrollment>(`/courses/${encodeURIComponent(courseId)}/enroll`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/courses/{courseId}/enroll — the caller's own enrollment for this course, or null. */
export function getMyEnrollmentForCourse(
  token: string,
  courseId: string,
): Promise<Enrollment | null> {
  return request<Enrollment | null>(`/courses/${encodeURIComponent(courseId)}/enroll`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** PATCH /api/enrollments/{id} — flip an enrollment's completed state (owner or manager+). */
export function setEnrollmentCompleted(
  token: string,
  enrollmentId: string,
  completed: boolean,
): Promise<Enrollment> {
  return request<Enrollment>(`/enrollments/${encodeURIComponent(enrollmentId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ completed }),
  });
}

// ---------------------------------------------------------------------------
// Course player (GET /api/content-items/{id}, POST/DELETE .../progress) — the
// "open a course and learn it" flow: full content-item detail (body, resources,
// the works) fetched lazily per item, plus marking/unmarking completion.
// ---------------------------------------------------------------------------

export interface ContentItemResource {
  id: string;
  resourceType: string;
  title: string;
  url: string;
  author: string | null;
  sourceLabel: string | null;
  durationMinutes: number | null;
  sortOrder: number;
}

export interface ContentItemDetail {
  id: string;
  moduleId: string;
  title: string;
  contentType: string;
  url: string | null;
  s3Key: string | null;
  durationMinutes: number | null;
  sortOrder: number;
  isRequired: boolean;
  summary: string | null;
  keyIdeas: unknown | null;
  topicAtAGlance: unknown | null;
  body: string | null;
  requiresSubmission: boolean;
  allowedSubmissionTypes: string[] | null;
  submissionInstructions: string | null;
  resources: ContentItemResource[];
}

/** GET /api/content-items/{id} — full content (body, resources) for the course player. */
export function getContentItem(token: string, id: string): Promise<ContentItemDetail> {
  return request<ContentItemDetail>(`/content-items/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/content-items/{id}/progress — mark (or refresh) complete for the caller. */
export function markContentItemComplete(
  token: string,
  contentItemId: string,
  timeSpentSec?: number,
): Promise<ProgressRecord> {
  return request<ProgressRecord>(`/content-items/${encodeURIComponent(contentItemId)}/progress`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(timeSpentSec != null ? { timeSpentSec } : {}),
  });
}

/** DELETE /api/content-items/{id}/progress — reset the caller's completion for this item. */
export function resetContentItemProgress(token: string, contentItemId: string): Promise<void> {
  return request<void>(`/content-items/${encodeURIComponent(contentItemId)}/progress`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ---------------------------------------------------------------------------
// Curriculum import (POST /api/import/parse, POST /api/import/commit)
//
// Both endpoints take multipart/form-data with a single "file" field (.md,
// .markdown or .pdf) and require an orchestrator+ token. `parse` is preview-only
// — nothing is written. `commit` re-parses the same file server-side and writes
// one Course (+ nested Modules / ContentItems / TopicResources) in one atomic
// insert, returning 201.
// ---------------------------------------------------------------------------

export interface ParsedResource {
  resourceType: string;
  title: string;
  url: string;
  sourceLabel?: string;
}

export interface ParsedContentItem {
  title: string;
  contentType: string;
  body: string | null;
  sortOrder: number;
  isRequired: boolean;
  resources: ParsedResource[];
}

export interface ParsedModule {
  title: string;
  description: string | null;
  sortOrder: number;
  contentItems: ParsedContentItem[];
}

export interface ParsedCourse {
  title: string;
  slug: string;
  description: string | null;
  difficulty: string;
  estimatedHours: number | null;
  tags: string[];
  modules: ParsedModule[];
}

export interface CurriculumParseResult {
  sourceFormat: 'markdown' | 'pdf';
  fileName: string;
  course: ParsedCourse;
  warnings: string[];
}

export interface CommittedResource {
  id: string;
  resourceType: string;
  title: string;
  url: string;
  sourceLabel: string | null;
}

export interface CommittedContentItem {
  id: string;
  title: string;
  contentType: string;
  body: string | null;
  sortOrder: number;
  isRequired: boolean;
  resources: CommittedResource[];
}

export interface CommittedModule {
  id: string;
  title: string;
  description: string | null;
  sortOrder: number;
  contentItems: CommittedContentItem[];
}

export interface CommittedCourse {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  difficulty: string;
  estimatedHours: number | null;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
  modules: CommittedModule[];
}

export interface CommitResult {
  course: CommittedCourse;
  warnings: string[];
}

/** Shared multipart POST — never sets Content-Type so the browser can add the boundary. */
async function upload<T>(path: string, token: string, form: FormData): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  const body = (await res.json().catch(() => null)) as (T & ApiErrorBody) | null;

  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Request failed with status ${res.status}`);
  }

  return body as T;
}

/** POST /api/import/parse — preview a curriculum file as schema-shaped data (no DB write). */
export function parseCurriculum(token: string, file: File): Promise<CurriculumParseResult> {
  const form = new FormData();
  form.append('file', file);
  return upload<CurriculumParseResult>('/import/parse', token, form);
}

/** POST /api/import/commit — parse + persist the file as a Course. Resolves on 201. */
export function commitCurriculum(
  token: string,
  file: File,
  isPublished: boolean,
  trackId: string,
): Promise<CommitResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('isPublished', String(isPublished));
  form.append('trackId', trackId);
  return upload<CommitResult>('/import/commit', token, form);
}

// ---------------------------------------------------------------------------
// Manual course authoring (POST /api/courses, /api/courses/{id}/modules,
// /api/modules/{id}/content-items, /api/content-items/{id}/resources) — build
// a course piece by piece from the UI, as an alternative to uploading a file
// through the import flow above. Each call persists immediately; there's no
// "draft, then submit everything at once" step — the builder UI calls these
// in sequence as the user adds each module / content item / resource.
// ---------------------------------------------------------------------------

export interface CreateCourseInput {
  title: string;
  slug?: string;
  description?: string;
  difficulty?: 'beginner' | 'intermediate' | 'advanced';
  estimatedHours?: number;
  isPublished?: boolean;
  /** Required — every course must belong to a track. */
  trackId: string;
  tags?: string[];
}

export interface CreatedCourse {
  id: string;
  trackId: string | null;
  slug: string;
  title: string;
  description: string | null;
  thumbnailKey: string | null;
  difficulty: string;
  estimatedHours: number | null;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  creator: { id: string; displayName: string; email: string };
  _count: { modules: number; enrollments: number };
}

export interface PublishCourseResult {
  course: CreatedCourse;
  /**
   * The Confluence half is best-effort and never fails the portal publish:
   * 'disabled' means the server has no Confluence credentials configured,
   * 'error' means Confluence rejected it (`message` says why).
   */
  confluence: {
    status: 'ok' | 'error' | 'disabled';
    url?: string;
    message?: string;
  };
}

/**
 * POST /api/courses/{id}/publish — publish a course on the portal (isPublished)
 * and mirror its page, including the module outline, to Confluence.
 *
 * Requires course editor rights (creator, contributor, or admin) — the server
 * enforces this and returns 403 otherwise. Pass `isPublished: false` to
 * unpublish from the portal; the Confluence page is refreshed either way.
 */
export function publishCourse(
  token: string,
  courseId: string,
  isPublished = true,
): Promise<PublishCourseResult> {
  return request<PublishCourseResult>(`/courses/${encodeURIComponent(courseId)}/publish`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ isPublished }),
  });
}

/** POST /api/courses — create a bare course (orchestrator+). No modules/content yet. */
export function createCourse(token: string, input: CreateCourseInput): Promise<CreatedCourse> {
  return request<CreatedCourse>('/courses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

export interface UpdateCourseInput {
  title?: string;
  slug?: string;
  description?: string | null;
  difficulty?: 'beginner' | 'intermediate' | 'advanced';
  estimatedHours?: number | null;
  thumbnailKey?: string | null;
  trackId?: string | null;
  tags?: string[];
}

/**
 * PATCH /api/courses/{id} — edit a course's details (course editor: creator,
 * a contributor, or admin). Doesn't touch `isPublished` — use `publishCourse`
 * for that, same as the rest of the app does.
 */
export function updateCourse(
  token: string,
  courseId: string,
  input: UpdateCourseInput,
): Promise<CreatedCourse> {
  return request<CreatedCourse>(`/courses/${encodeURIComponent(courseId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/**
 * DELETE /api/courses/{id} — soft-delete a course (course editor: creator, a
 * contributor, or admin). The course must already be unpublished — the server
 * returns 400 otherwise; unpublish it with `publishCourse(token, id, false)` first.
 */
export function deleteCourse(token: string, courseId: string): Promise<void> {
  return request<void>(`/courses/${encodeURIComponent(courseId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/courses/{courseId}/modules — every module of a course (for the editor). */
export function listModules(token: string, courseId: string): Promise<CreatedModuleSummary[]> {
  return request<CreatedModuleSummary[]>(`/courses/${encodeURIComponent(courseId)}/modules`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface CreateModuleInput {
  title: string;
  description?: string;
  sortOrder?: number;
}

export interface CreatedModuleSummary {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  _count: { contentItems: number };
}

/** POST /api/courses/{courseId}/modules — add a module to a course. */
export function createModule(
  token: string,
  courseId: string,
  input: CreateModuleInput,
): Promise<CreatedModuleSummary> {
  return request<CreatedModuleSummary>(`/courses/${encodeURIComponent(courseId)}/modules`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

export interface UpdateModuleInput {
  title?: string;
  description?: string | null;
  sortOrder?: number;
}

/** PATCH /api/modules/{id} — edit a module (course creator, contributor, or admin). */
export function updateModule(
  token: string,
  moduleId: string,
  input: UpdateModuleInput,
): Promise<CreatedModuleSummary> {
  return request<CreatedModuleSummary>(`/modules/${encodeURIComponent(moduleId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** DELETE /api/modules/{id} — soft-delete a module and its content items. */
export function deleteModule(token: string, moduleId: string): Promise<void> {
  return request<void>(`/modules/${encodeURIComponent(moduleId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/modules/{moduleId}/content-items — every content item of a module (for the editor). */
export function listContentItems(token: string, moduleId: string): Promise<CreatedContentItemDetail[]> {
  return request<CreatedContentItemDetail[]>(`/modules/${encodeURIComponent(moduleId)}/content-items`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * A topic's "TL;DR" — the course template's TL;DR column, as the importer stores
 * it in topicAtAGlance: a short refresher plus an optional analogy.
 */
export interface TopicTldr {
  refresher?: string;
  analogy?: string;
}

export interface CreateContentItemInput {
  title: string;
  contentType: string;
  url?: string;
  durationMinutes?: number;
  sortOrder?: number;
  isRequired?: boolean;
  body?: string;
  keyIdeas?: string[];
  topicAtAGlance?: TopicTldr;
  requiresSubmission?: boolean;
  allowedSubmissionTypes?: string[] | null;
  submissionInstructions?: string | null;
}

export interface CreatedContentItemDetail {
  id: string;
  moduleId: string;
  title: string;
  contentType: string;
  url: string | null;
  s3Key: string | null;
  durationMinutes: number | null;
  sortOrder: number;
  isRequired: boolean;
  summary: string | null;
  /** Template "Key Ideas" column — imported/stored as a list of strings. */
  keyIdeas: unknown | null;
  body: string | null;
  /** Template "TL;DR" column — stored as { refresher?, analogy? } (see TopicTldr). */
  topicAtAGlance: unknown | null;
  requiresSubmission: boolean;
  allowedSubmissionTypes: string[] | null;
  submissionInstructions: string | null;
  createdAt: string;
  updatedAt: string;
}

/** POST /api/modules/{moduleId}/content-items — add a content item to a module. */
export function createContentItem(
  token: string,
  moduleId: string,
  input: CreateContentItemInput,
): Promise<CreatedContentItemDetail> {
  return request<CreatedContentItemDetail>(`/modules/${encodeURIComponent(moduleId)}/content-items`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

export interface UpdateContentItemInput {
  title?: string;
  contentType?: string;
  url?: string | null;
  durationMinutes?: number | null;
  isRequired?: boolean;
  summary?: string | null;
  body?: string | null;
  keyIdeas?: string[] | null;
  topicAtAGlance?: TopicTldr | null;
  requiresSubmission?: boolean;
  allowedSubmissionTypes?: string[] | null;
  submissionInstructions?: string | null;
}

/** PATCH /api/content-items/{id} — edit a content item (course creator, contributor, or admin). */
export function updateContentItem(
  token: string,
  contentItemId: string,
  input: UpdateContentItemInput,
): Promise<CreatedContentItemDetail> {
  return request<CreatedContentItemDetail>(`/content-items/${encodeURIComponent(contentItemId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** DELETE /api/content-items/{id} — soft-delete a content item (and its resources). */
export function deleteContentItem(token: string, contentItemId: string): Promise<void> {
  return request<void>(`/content-items/${encodeURIComponent(contentItemId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** PATCH /api/modules/reorder — set the sort order of modules for a course. */
export function reorderModules(
  token: string,
  courseId: string,
  moduleIds: string[],
): Promise<CreatedModuleSummary[]> {
  return request<CreatedModuleSummary[]>('/modules/reorder', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ courseId, moduleIds }),
  });
}

/** DELETE /api/topic-resources/:id — remove a resource link from a content item. */
export function deleteTopicResource(token: string, resourceId: string): Promise<void> {
  return request<void>(`/topic-resources/${encodeURIComponent(resourceId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/content-items/{contentItemId}/resources — every resource of a content item (for the editor). */
export function listTopicResources(token: string, contentItemId: string): Promise<CreatedTopicResourceDetail[]> {
  return request<CreatedTopicResourceDetail[]>(
    `/content-items/${encodeURIComponent(contentItemId)}/resources`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

export interface CreateTopicResourceInput {
  resourceType: string;
  title: string;
  url: string;
  author?: string;
  sourceLabel?: string;
  durationMinutes?: number;
  sortOrder?: number;
}

export interface CreatedTopicResourceDetail {
  id: string;
  contentItemId: string;
  resourceType: string;
  title: string;
  url: string;
  author: string | null;
  sourceLabel: string | null;
  durationMinutes: number | null;
  sortOrder: number;
  createdAt: string;
}

/** POST /api/content-items/{contentItemId}/resources — attach a resource link to a content item. */
export function createTopicResource(
  token: string,
  contentItemId: string,
  input: CreateTopicResourceInput,
): Promise<CreatedTopicResourceDetail> {
  return request<CreatedTopicResourceDetail>(
    `/content-items/${encodeURIComponent(contentItemId)}/resources`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    },
  );
}

/** PATCH /api/topic-resources/:id — update a resource link (orchestrator+). */
export function updateTopicResource(
  token: string,
  resourceId: string,
  input: {
    resourceType?: string;
    title?: string;
    url?: string;
    author?: string | null;
    sourceLabel?: string | null;
    durationMinutes?: number | null;
    sortOrder?: number;
  },
): Promise<CreatedTopicResourceDetail> {
  return request<CreatedTopicResourceDetail>(`/topic-resources/${encodeURIComponent(resourceId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// Course export (GET /api/courses/{slug}/export) — the reverse of import:
// renders a course's modules/content items/resources back into the same
// markdown table format the import flow reads. Returns plain text, not
// JSON, so it bypasses `request()`.
// ---------------------------------------------------------------------------

/** GET /api/courses/{slug}/export — fetch the rendered markdown as plain text. */
export async function exportCourseMarkdown(
  token: string,
  slug: string,
): Promise<{ filename: string; content: string }> {
  const res = await fetch(`${BASE_URL}/courses/${encodeURIComponent(slug)}/export`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `Request failed with status ${res.status}`);
  }

  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? `${slug}.md`;
  const content = await res.text();
  return { filename, content };
}

// ---------------------------------------------------------------------------
// Dashboard data sources — nothing here is dashboard-specific on the server,
// these are just typed wrappers for existing list endpoints the role
// dashboards aggregate client-side (same approach as myCourses.ts).
// ---------------------------------------------------------------------------

/** GET /api/users — every active user (manager+ only). No pagination on this one. */
export interface DashboardUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
/** GET /api/users/search — public fields only; orchestrators may call it (unlike GET /api/users). */
export type UserSearchResult = Pick<DashboardUser, 'id' | 'displayName' | 'email' | 'avatarUrl' | 'role'>;
export function searchUsers(token: string, q: string, limit = 20): Promise<UserSearchResult[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (q) query.set('q', q);
  return request<UserSearchResult[]>(`/users/search?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function listUsers(token: string): Promise<DashboardUser[]> {
  return request<DashboardUser[]>('/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/enrollments — every enrollment, any course (manager+ only). */
export interface AdminEnrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  completedAt: string | null;
  course: { id: string; slug: string; title: string; difficulty: string; isPublished: boolean } | null;
  user: { id: string; displayName: string; email: string } | null;
}
export interface PaginatedResult<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

/** The API caps every paginated list at this many rows per page. */
export const MAX_PAGE_SIZE = 100;

/**
 * Walks a paginated endpoint page by page and returns every row. Use this instead
 * of asking for a page larger than MAX_PAGE_SIZE — the API rejects that with a 400.
 */
async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PaginatedResult<T>>,
): Promise<T[]> {
  const first = await fetchPage(1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, i) => fetchPage(i + 2)),
  );
  return [first, ...rest].flatMap((r) => r.data);
}

export function listAllEnrollments(
  token: string,
  params: { page?: number; pageSize?: number; courseId?: string } = {},
): Promise<PaginatedResult<AdminEnrollment>> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.courseId) query.set('courseId', params.courseId);
  const qs = query.toString();
  return request<PaginatedResult<AdminEnrollment>>(`/enrollments${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * GET /api/submissions — scoped server-side: manager+ sees everyone's, course creators
 * and contributors see submissions for the courses they edit, everyone else sees their own.
 * Pass `userId` = your own id to get only your own submissions.
 */
export interface DashboardSubmission {
  id: string;
  userId: string;
  submissionType: string;
  /** The submitted link, for `link` submissions (any http(s) URL). */
  linkUrl: string | null;
  /** Legacy `gitlab_url` submissions only. */
  gitlabUrl: string | null;
  s3Key: string | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  textContent: string | null;
  status: string;
  reviewerNotes: string | null;
  reviewedAt: string | null;
  submittedAt: string;
  updatedAt: string;
  user: { id: string; displayName: string; email: string; avatarUrl: string | null; role: Role } | null;
  reviewer: { id: string; displayName: string; email: string } | null;
  contentItem: {
    id: string;
    title: string;
    contentType: string;
    submissionInstructions: string | null;
    allowedSubmissionTypes: string[] | null;
    module: { id: string; title: string; course: { id: string; title: string; slug: string } } | null;
  } | null;
}
export function listSubmissions(
  token: string,
  params: ListSubmissionsParams = {},
): Promise<PaginatedResult<DashboardSubmission>> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.status) query.set('status', params.status);
  if (params.userId) query.set('userId', params.userId);
  if (params.contentItemId) query.set('contentItemId', params.contentItemId);
  if (params.courseId) query.set('courseId', params.courseId);
  const qs = query.toString();
  return request<PaginatedResult<DashboardSubmission>>(`/submissions${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface ListSubmissionsParams {
  page?: number;
  pageSize?: number;
  status?: string;
  userId?: string;
  contentItemId?: string;
  courseId?: string;
}

/** Every submission the caller may see (optionally filtered), across all pages. */
export function listAllSubmissions(
  token: string,
  params: Omit<ListSubmissionsParams, 'page' | 'pageSize'> = {},
): Promise<DashboardSubmission[]> {
  return fetchAllPages((page) => listSubmissions(token, { ...params, page, pageSize: MAX_PAGE_SIZE }));
}

/** Every enrollment in a course — manager+, or the course's creator / a contributor. */
export function listCourseEnrollments(token: string, courseId: string): Promise<AdminEnrollment[]> {
  return fetchAllPages((page) => listAllEnrollments(token, { courseId, page, pageSize: MAX_PAGE_SIZE }));
}

/** A progress row as GET /api/progress returns it — includes the learner. */
export interface CourseProgressRecord extends ProgressRecord {
  user: { id: string; displayName: string; email: string } | null;
}

/** Every topic-completion record in a course — manager+, or the course's creator / a contributor. */
export function listCourseProgress(token: string, courseId: string): Promise<CourseProgressRecord[]> {
  return fetchAllPages((page) => {
    const query = new URLSearchParams({ courseId, page: String(page), pageSize: String(MAX_PAGE_SIZE) });
    return request<PaginatedResult<CourseProgressRecord>>(`/progress?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  });
}

export interface CreateSubmissionInput {
  contentItemId: string;
  submissionType: SubmissionType;
  linkUrl?: string;
  gitlabUrl?: string;
  s3Key?: string;
  fileName?: string;
  fileSizeBytes?: number;
  textContent?: string;
}

/** POST /api/submissions — create a new submission (any role). */
export function createSubmission(token: string, input: CreateSubmissionInput): Promise<DashboardSubmission> {
  return request<DashboardSubmission>('/submissions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

export interface ResubmitInput {
  submissionType: SubmissionType;
  linkUrl?: string;
  gitlabUrl?: string;
  s3Key?: string;
  fileName?: string;
  fileSizeBytes?: number;
  textContent?: string;
}

/** PATCH /api/submissions/:id/resubmit — update a non-approved submission (owner). */
export function resubmitSubmission(
  token: string,
  submissionId: string,
  input: ResubmitInput,
): Promise<DashboardSubmission> {
  return request<DashboardSubmission>(`/submissions/${encodeURIComponent(submissionId)}/resubmit`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** PATCH /api/submissions/:id/review — approve or reject a submission (course editor). */
export function reviewSubmission(
  token: string,
  submissionId: string,
  data: { status: 'approved' | 'rejected'; reviewerNotes?: string },
): Promise<DashboardSubmission> {
  return request<DashboardSubmission>(`/submissions/${encodeURIComponent(submissionId)}/review`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
}

/** GET /api/submissions/:id — single submission detail. */
export function getSubmission(token: string, submissionId: string): Promise<DashboardSubmission> {
  return request<DashboardSubmission>(`/submissions/${encodeURIComponent(submissionId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface BatchSummary {
  id: string;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  creator: { id: string; displayName: string; email: string };
  _count: { members: number; courses: number };
}

/** GET /api/batches — all training batches, paginated (manager+). */
export function listBatches(
  token: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<PaginatedResult<BatchSummary>> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  const qs = query.toString();
  return request<PaginatedResult<BatchSummary>>(`/batches${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface CreateBatchInput {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

/** GET /api/batches/:id — single batch (manager+). */
export function getBatch(token: string, batchId: string): Promise<BatchSummary> {
  return request<BatchSummary>(`/batches/${encodeURIComponent(batchId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface BatchMemberItem {
  id: string;
  addedAt: string;
  user: { id: string; displayName: string; email: string; role: Role };
}

/** GET /api/batches/:id/members (manager+). */
export function getBatchMembers(token: string, batchId: string): Promise<BatchMemberItem[]> {
  return request<BatchMemberItem[]>(`/batches/${encodeURIComponent(batchId)}/members`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/batches/:id/members { userIds } — adds users and auto-enrolls them (manager+). */
export function addBatchMembers(token: string, batchId: string, userIds: string[]): Promise<BatchMemberItem[]> {
  return request<BatchMemberItem[]>(`/batches/${encodeURIComponent(batchId)}/members`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ userIds }),
  });
}

/** DELETE /api/batches/:id/members/:userId (manager+). */
export function removeBatchMember(token: string, batchId: string, userId: string): Promise<void> {
  return request<void>(`/batches/${encodeURIComponent(batchId)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface BatchCourseItem {
  id: string;
  addedAt: string;
  course: { id: string; slug: string; title: string; difficulty: string; isPublished: boolean };
}

/** GET /api/batches/:id/courses (manager+). */
export function getBatchCourses(token: string, batchId: string): Promise<BatchCourseItem[]> {
  return request<BatchCourseItem[]>(`/batches/${encodeURIComponent(batchId)}/courses`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/batches/:id/courses { courseIds } — assigns courses and auto-enrolls members (manager+). */
export function addBatchCourses(token: string, batchId: string, courseIds: string[]): Promise<BatchCourseItem[]> {
  return request<BatchCourseItem[]>(`/batches/${encodeURIComponent(batchId)}/courses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ courseIds }),
  });
}

/** DELETE /api/batches/:id/courses/:courseId (manager+). */
export function removeBatchCourse(token: string, batchId: string, courseId: string): Promise<void> {
  return request<void>(`/batches/${encodeURIComponent(batchId)}/courses/${encodeURIComponent(courseId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/batches — create a new training batch (manager+). */
export function createBatch(token: string, input: CreateBatchInput): Promise<BatchSummary> {
  return request<BatchSummary>('/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

/** PATCH /api/users/:id/role — change a user's role (admin only). */
export function updateUserRole(token: string, userId: string, role: Role): Promise<DashboardUser> {
  return request<DashboardUser>(`/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ role }),
  });
}

/** GET /api/audit-logs — recent platform activity (admin only). */
export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  /** Free-form JSON; shape depends on `action` (e.g. `{ from, to }` for `user.role_change`). */
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; displayName: string; email: string; role: Role } | null;
}
export interface AuditLogFilters {
  page?: number;
  pageSize?: number;
  actorId?: string;
  action?: string;
  /** Match any of these; ignored when `action` is set. */
  actions?: string[];
  entityType?: string;
  entityId?: string;
  /** ISO timestamps; inclusive on both ends. */
  from?: string;
  to?: string;
}
export function listAuditLogs(
  token: string,
  params: AuditLogFilters = {},
): Promise<PaginatedResult<AuditLogEntry>> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  for (const key of ['actorId', 'action', 'entityType', 'entityId', 'from', 'to'] as const) {
    if (params[key]) query.set(key, params[key]!);
  }
  if (params.actions?.length) query.set('actions', params.actions.join(','));
  const qs = query.toString();
  return request<PaginatedResult<AuditLogEntry>>(`/audit-logs${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/audit-logs/summary — per-action counts + latest entry per action (admin only). */
export interface AuditSummary {
  total: number;
  byAction: Record<string, number>;
  latest: AuditLogEntry[];
}
export function getAuditSummary(token: string, params: { from?: string; to?: string } = {}): Promise<AuditSummary> {
  const query = new URLSearchParams();
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  const qs = query.toString();
  return request<AuditSummary>(`/audit-logs/summary${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** GET /api/users/me/contributor-courses — course IDs where the caller is a contributor. */
export function listMyContributorCourseIds(token: string): Promise<string[]> {
  return request<string[]>('/users/me/contributor-courses', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

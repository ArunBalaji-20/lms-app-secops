// Role-specific dashboard data. Same approach as myCourses.ts: the server has no
// dashboard-specific endpoint, so each loader combines a couple of existing list
// endpoints and aggregates client-side into the shape the dashboard UI wants.

import {
  getTrackBySlug,
  listAllEnrollments,
  listAuditLogs,
  listBatches,
  listCourses,
  listMyEnrollments,
  listMyProgress,
  listSubmissions,
  listTracks,
  listUsers,
  type AdminEnrollment,
  type AuditLogEntry,
  type BatchSummary,
  type CourseSummary,
  type Enrollment,
  type Track,
} from './api';

/* ------------------------------------------------------------------ *
 * Learner
 * ------------------------------------------------------------------ */

export interface LearnerDashboardData {
  enrolledCount: number;
  completedCount: number;
  inProgressCount: number;
  contentItemsCompleted: number;
  totalTimeSpentSec: number;
  submissionStatusCounts: Record<string, number>;
  recentEnrollments: Enrollment[];
}

export async function loadLearnerDashboard(token: string): Promise<LearnerDashboardData> {
  const [enrollments, progress, submissionsRes] = await Promise.all([
    listMyEnrollments(token),
    listMyProgress(token),
    listSubmissions(token, { pageSize: 100 }),
  ]);

  const completedCount = enrollments.filter((e) => e.completedAt).length;

  const submissionStatusCounts: Record<string, number> = {};
  for (const s of submissionsRes.data) {
    submissionStatusCounts[s.status] = (submissionStatusCounts[s.status] ?? 0) + 1;
  }

  return {
    enrolledCount: enrollments.length,
    completedCount,
    inProgressCount: enrollments.length - completedCount,
    contentItemsCompleted: progress.length,
    totalTimeSpentSec: progress.reduce((sum, p) => sum + (p.timeSpentSec ?? 0), 0),
    submissionStatusCounts,
    recentEnrollments: [...enrollments]
      .sort((a, b) => new Date(b.enrolledAt).getTime() - new Date(a.enrolledAt).getTime())
      .slice(0, 5),
  };
}

/* ------------------------------------------------------------------ *
 * Orchestrator
 * ------------------------------------------------------------------ */

export interface OrchestratorDashboardData {
  coursesCreated: number;
  publishedCount: number;
  draftCount: number;
  totalEnrollments: number;
  pendingReviews: number;
  submissionStatusCounts: Record<string, number>;
  topCourses: CourseSummary[];
}

export async function loadOrchestratorDashboard(token: string, userId: string): Promise<OrchestratorDashboardData> {
  const [catalog, submissionsRes] = await Promise.all([
    listCourses(token, { page: 1, pageSize: 100 }),
    listSubmissions(token, { pageSize: 100 }), // server already scopes orchestrators to their own courses
  ]);

  const mine = catalog.data.filter((c) => c.createdBy === userId);

  const submissionStatusCounts: Record<string, number> = {};
  for (const s of submissionsRes.data) {
    submissionStatusCounts[s.status] = (submissionStatusCounts[s.status] ?? 0) + 1;
  }

  return {
    coursesCreated: mine.length,
    publishedCount: mine.filter((c) => c.isPublished).length,
    draftCount: mine.filter((c) => !c.isPublished).length,
    totalEnrollments: mine.reduce((sum, c) => sum + c._count.enrollments, 0),
    pendingReviews: submissionStatusCounts['submitted'] ?? 0,
    submissionStatusCounts,
    topCourses: [...mine].sort((a, b) => b._count.enrollments - a._count.enrollments).slice(0, 5),
  };
}

/* ------------------------------------------------------------------ *
 * Manager / Admin — same loader; `isAdmin` just also pulls audit logs
 * (that endpoint is admin-only server-side).
 * ------------------------------------------------------------------ */

export interface TopPerformer {
  userId: string;
  displayName: string;
  email: string;
  completedCount: number;
  totalEnrolled: number;
}

export interface ManagerDashboardData {
  totalUsers: number;
  orchestratorCount: number;
  roleCounts: Record<string, number>;
  totalCourses: number;
  publishedCourses: number;
  draftCourses: number;
  totalEnrollments: number;
  completedEnrollments: number;
  completionRate: number;
  pendingSubmissions: number;
  overdueBatches: BatchSummary[];
  topPerformers: TopPerformer[];
  recentEnrollments: AdminEnrollment[];
  recentAuditLogs: AuditLogEntry[];
}

export async function loadManagerDashboard(token: string, isAdmin: boolean): Promise<ManagerDashboardData> {
  const [users, catalog, enrollmentsRes, batchesRes, submissionsRes, auditRes] = await Promise.all([
    listUsers(token),
    listCourses(token, { page: 1, pageSize: 100 }),
    listAllEnrollments(token, { pageSize: 100 }),
    listBatches(token, { pageSize: 100 }),
    listSubmissions(token, { status: 'submitted', pageSize: 1 }),
    isAdmin ? listAuditLogs(token, { pageSize: 8 }) : Promise.resolve(null),
  ]);

  const roleCounts: Record<string, number> = {};
  for (const u of users) roleCounts[u.role] = (roleCounts[u.role] ?? 0) + 1;

  const completedEnrollments = enrollmentsRes.data.filter((e) => e.completedAt).length;
  const sampleSize = enrollmentsRes.data.length;

  const now = Date.now();
  const overdueBatches = batchesRes.data.filter(
    (b) => b.endDate && new Date(b.endDate).getTime() < now && b._count.members > 0,
  );

  // Top performers — aggregate completed enrollments by userId using embedded user info
  const perfMap = new Map<string, { displayName: string; email: string; completed: number; total: number }>();
  for (const e of enrollmentsRes.data) {
    if (!e.user) continue;
    const entry = perfMap.get(e.userId) ?? { displayName: e.user.displayName, email: e.user.email, completed: 0, total: 0 };
    entry.total += 1;
    if (e.completedAt) entry.completed += 1;
    perfMap.set(e.userId, entry);
  }
  const topPerformers: TopPerformer[] = Array.from(perfMap.entries())
    .map(([userId, { displayName, email, completed, total }]) => ({ userId, displayName, email, completedCount: completed, totalEnrolled: total }))
    .filter((p) => p.completedCount > 0)
    .sort((a, b) => b.completedCount - a.completedCount || b.totalEnrolled - a.totalEnrolled)
    .slice(0, 10);

  const recentEnrollments = [...enrollmentsRes.data]
    .sort((a, b) => new Date(b.enrolledAt).getTime() - new Date(a.enrolledAt).getTime())
    .slice(0, 8);

  return {
    totalUsers: users.length,
    orchestratorCount: roleCounts['orchestrator'] ?? 0,
    roleCounts,
    totalCourses: catalog.pagination.total,
    publishedCourses: catalog.data.filter((c) => c.isPublished).length,
    draftCourses: catalog.data.filter((c) => !c.isPublished).length,
    totalEnrollments: enrollmentsRes.pagination.total,
    completedEnrollments,
    completionRate: sampleSize ? Math.round((completedEnrollments / sampleSize) * 100) : 0,
    pendingSubmissions: submissionsRes.pagination.total,
    overdueBatches,
    topPerformers,
    recentEnrollments,
    recentAuditLogs: auditRes?.data ?? [],
  };
}

/* ------------------------------------------------------------------ *
 * Tracks — every role can browse tracks and self-enroll in their
 * courses, so this loader is shared rather than role-specific.
 * ------------------------------------------------------------------ */

export interface TrackWithCourses extends Track {
  courses: CourseSummary[];
}

export interface TracksOverviewData {
  tracks: TrackWithCourses[];
  enrolledCourseIds: Set<string>;
}

export async function loadTracksOverview(token: string): Promise<TracksOverviewData> {
  const [tracks, catalog, enrollments] = await Promise.all([
    listTracks(token),
    listCourses(token, { page: 1, pageSize: 100 }),
    listMyEnrollments(token),
  ]);

  const byTrack = new Map<string, CourseSummary[]>();
  for (const course of catalog.data) {
    if (!course.trackId) continue;
    const list = byTrack.get(course.trackId) ?? [];
    list.push(course);
    byTrack.set(course.trackId, list);
  }

  return {
    tracks: [...tracks]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
      .map((t) => ({ ...t, courses: byTrack.get(t.id) ?? [] })),
    enrolledCourseIds: new Set(enrollments.map((e) => e.courseId)),
  };
}

/** One track's own page: the track itself, its courses, and which of them the caller is enrolled in. */
export interface TrackDetailData {
  track: Track;
  courses: CourseSummary[];
  enrolledCourseIds: Set<string>;
}

export async function loadTrackDetail(token: string, slug: string): Promise<TrackDetailData> {
  const [track, catalog, enrollments] = await Promise.all([
    getTrackBySlug(token, slug),
    listCourses(token, { track: slug, page: 1, pageSize: 100 }),
    listMyEnrollments(token),
  ]);

  return {
    track,
    courses: catalog.data,
    enrolledCourseIds: new Set(enrollments.map((e) => e.courseId)),
  };
}

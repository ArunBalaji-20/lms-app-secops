import { Prisma, Role } from '@prisma/client';
import prisma from './prisma.js';

/**
 * Course edit rights live here so the middleware, the routers and the list
 * query can't drift apart: an admin, the course creator, or a listed contributor.
 */

/** Prisma select fragment pulling exactly the fields `canEditCourse` needs. */
export const courseEditorSelect = {
  createdBy: true,
  contributors: { select: { userId: true } },
} satisfies Prisma.CourseSelect;

export type CourseEditorFields = {
  createdBy: string;
  contributors: { userId: string }[];
};

export const canEditCourse = (
  user: { id: string; role: Role },
  course: CourseEditorFields,
): boolean =>
  user.role === 'admin' ||
  course.createdBy === user.id ||
  course.contributors.some((c) => c.userId === user.id);

/**
 * Destructive actions — deleting the course or anything inside it, and pulling
 * it back to draft — are the creator's (or an admin's) alone. Contributors,
 * whatever their role, can edit but never delete.
 */
export const canDeleteCourseContent = (
  user: { id: string; role: Role },
  course: { createdBy: string },
): boolean => user.role === 'admin' || course.createdBy === user.id;

/**
 * A published course is read-only: edits happen as unpublish → edit → re-publish,
 * so learners never see a half-edited course. Returned as a 409 by every route
 * that changes a course's details or content while it's live.
 */
export const COURSE_PUBLISHED_ERROR = {
  message: 'This course is published. Unpublish it before editing.',
  code: 'COURSE_PUBLISHED',
} as const;

/** Select fragment for `canViewCourse` — a superset of `courseEditorSelect`. */
export const courseVisibilitySelect = {
  isPublished: true,
  trackId: true,
  ...courseEditorSelect,
} satisfies Prisma.CourseSelect;

export type CourseVisibilityFields = CourseEditorFields & { isPublished: boolean; trackId: string | null };

/**
 * May this user see the course and everything inside it (modules, content items)?
 * - In a track: published courses are open to every authenticated user; a draft is
 *   limited to managers and to anyone who may edit it.
 * - Not in a track ("orphaned", e.g. a track owner removed it): only its editors —
 *   creator, contributors, admins. See `canViewCourseOrEnrolled` for learners
 *   already enrolled.
 */
export const canViewCourse = (
  user: { id: string; role: Role },
  course: CourseVisibilityFields,
): boolean =>
  course.trackId === null
    ? canEditCourse(user, course)
    : course.isPublished || user.role === 'manager' || canEditCourse(user, course);

/**
 * `canViewCourse`, plus: learners already enrolled in a published course keep access
 * after it's orphaned, so they can finish what they started. It just drops out of
 * the catalogue, so nobody new finds it.
 */
export const canViewCourseOrEnrolled = async (
  user: { id: string; role: Role },
  course: CourseVisibilityFields & { id: string },
): Promise<boolean> => {
  if (canViewCourse(user, course)) return true;
  if (course.trackId !== null || !course.isPublished) return false;
  const enrolled = await prisma.enrollment.count({ where: { userId: user.id, courseId: course.id } });
  return enrolled > 0;
};

/**
 * May this user see learner data (enrollments, progress, submissions) for a course?
 * Managers and admins see every course; otherwise the creator and contributors do,
 * whatever their role — being able to edit a course is what grants the access.
 */
export const canViewLearnerData = (
  user: { id: string; role: Role },
  course: CourseEditorFields,
): boolean => user.role === 'manager' || canEditCourse(user, course);

/** `where` fragment: courses this user created or contributes to. */
export const editableCourseFilter = (userId: string): Prisma.CourseWhereInput => ({
  OR: [{ createdBy: userId }, { contributors: { some: { userId } } }],
});

/** Select fragment for `canReviewSubmissions` — the editor fields plus the track's owner. */
export const courseReviewerSelect = {
  ...courseEditorSelect,
  track: { select: { createdBy: true } },
} satisfies Prisma.CourseSelect;

export type CourseReviewerFields = CourseEditorFields & { track: { createdBy: string | null } | null };

/**
 * May this user see and review (approve / reject) learner submissions for a course?
 * Admins, the course creator, its contributors (any role), and the owner of the track
 * the course sits in — a track owner is responsible for every course in their track,
 * including ones other people wrote. Managers can still *see* every submission via
 * `canViewLearnerData`, but reviewing stays with the people who run the course.
 */
export const canReviewSubmissions = (
  user: { id: string; role: Role },
  course: CourseReviewerFields,
): boolean => canEditCourse(user, course) || (course.track?.createdBy != null && course.track.createdBy === user.id);

/** `where` fragment: courses whose submissions this user may review (list form of `canReviewSubmissions`). */
export const reviewableCourseFilter = (userId: string): Prisma.CourseWhereInput => ({
  OR: [...(editableCourseFilter(userId).OR as Prisma.CourseWhereInput[]), { track: { createdBy: userId } }],
});

/**
 * `where` fragment for course lists (the catalogue) — the list form of `canViewCourse`.
 * Admins see everything; managers see every course that's in a track (drafts included);
 * everyone else sees published courses in a track. Anyone also sees courses they may edit,
 * which is the only way an orphaned (no-track) course shows up.
 */
export const visibleCourseFilter = (user: { id: string; role: Role }): Prisma.CourseWhereInput => {
  if (user.role === 'admin') return {};
  const catalogue: Prisma.CourseWhereInput =
    user.role === 'manager' ? { trackId: { not: null } } : { isPublished: true, trackId: { not: null } };
  return { OR: [catalogue, editableCourseFilter(user.id)] };
};

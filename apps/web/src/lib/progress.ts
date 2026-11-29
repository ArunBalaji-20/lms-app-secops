// Combines /api/enrollments/me, /api/progress/me and /api/courses/{slug} into one
// "how far along am I in this course" view model for the Track Progress page.

import {
  getCourseBySlug,
  listMyEnrollments,
  listMyProgress,
  type Enrollment,
  type EnrollmentCourseSummary,
} from './api';

export interface CourseProgress {
  enrollment: Enrollment;
  course: EnrollmentCourseSummary;
  totalItems: number;
  completedItems: number;
  /** 0-100. 0 when the course has no content items yet. */
  percent: number;
  /** false when the course detail fetch failed — totalItems/percent are not to be trusted. */
  detailLoaded: boolean;
}

/**
 * Loads every course the caller is enrolled in, alongside how many of that
 * course's content items they've completed.
 */
export async function loadMyCourseProgress(token: string): Promise<CourseProgress[]> {
  const [enrollments, progress] = await Promise.all([
    listMyEnrollments(token),
    listMyProgress(token),
  ]);

  // Completed content-item ids, grouped by the course they belong to.
  const completedByCourse = new Map<string, Set<string>>();
  for (const record of progress) {
    const courseId = record.contentItem?.module?.courseId;
    if (!courseId) continue;
    let set = completedByCourse.get(courseId);
    if (!set) {
      set = new Set();
      completedByCourse.set(courseId, set);
    }
    set.add(record.contentItemId);
  }

  const enrolled = enrollments.filter(
    (e): e is Enrollment & { course: EnrollmentCourseSummary } => e.course != null,
  );

  // /enrollments/me doesn't include a content-item count, so fetch each course's
  // detail to size the denominator. Enrolled-course lists are small, so this stays cheap.
  const details = await Promise.all(
    enrolled.map((e) => getCourseBySlug(token, e.course.slug).catch(() => null)),
  );

  return enrolled.map((enrollment, i) => {
    const detail = details[i];
    const totalItems = detail
      ? detail.modules.reduce((sum, m) => sum + m.contentItems.length, 0)
      : 0;
    const completedItems = completedByCourse.get(enrollment.courseId)?.size ?? 0;
    const percent = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

    return {
      enrollment,
      course: enrollment.course,
      totalItems,
      completedItems,
      percent,
      detailLoaded: detail !== null,
    };
  });
}

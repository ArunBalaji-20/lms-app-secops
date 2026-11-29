// "My courses" for the Courses page — every course connected to the signed-in
// user, regardless of role: courses they're enrolled in ("assigned to them")
// and courses they created ("their id" == course.createdBy). Works the same
// way for learner, orchestrator, manager and admin tokens.

import { listCourses, listMyContributorCourseIds, listMyEnrollments, type CourseSummary } from './api';

export interface MyCourse {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  difficulty: string;
  isPublished: boolean;
  tags: string[];
  createdBy: string;
  creator: { id: string; displayName: string; email: string } | null;
  moduleCount: number | null;
  isEnrolled: boolean;
  isOwner: boolean;
  isContributor: boolean;
}

const PAGE_SIZE = 100; // enough for this app's course counts; see loadMyCourses' note

export async function loadMyCourses(token: string, userId: string): Promise<MyCourse[]> {
  const [enrollments, catalog, contributorCourseIds] = await Promise.all([
    listMyEnrollments(token),
    listCourses(token, { page: 1, pageSize: PAGE_SIZE }),
    listMyContributorCourseIds(token),
  ]);

  const enrolledMap = new Map(
    enrollments.filter((e) => e.course).map((e) => [e.courseId, e.completedAt])
  );

  const contributorIds = new Set<string>(contributorCourseIds);

  const fromCatalog = (c: CourseSummary, extra: Partial<MyCourse>): MyCourse => ({
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    difficulty: c.difficulty,
    isPublished: c.isPublished,
    tags: c.tags,
    createdBy: c.createdBy,
    creator: c.creator,
    moduleCount: c._count.modules,
    isEnrolled: false,
    isOwner: false,
    isContributor: false,
    ...extra,
  });

  const byId = new Map<string, MyCourse>();

  for (const c of catalog.data) {
    const isOwner = c.createdBy === userId;
    const isContributor = contributorIds.has(c.id);
    const isEnrolled = enrolledMap.has(c.id);
    if (isOwner || isContributor || isEnrolled) {
      byId.set(c.id, fromCatalog(c, { isOwner, isContributor, isEnrolled }));
    }
  }

  for (const enrollment of enrollments) {
    if (!enrollment.course) continue;

    const existing = byId.get(enrollment.courseId);
    if (existing) {
      existing.isEnrolled = true;
      existing.isContributor = existing.isContributor || contributorIds.has(enrollment.courseId);
      continue;
    }

    // Not in the fetched catalog page — build from the slimmer enrollment summary.
    byId.set(enrollment.courseId, {
      id: enrollment.course.id,
      slug: enrollment.course.slug,
      title: enrollment.course.title,
      description: null,
      difficulty: enrollment.course.difficulty,
      isPublished: enrollment.course.isPublished,
      tags: [],
      createdBy: '',
      creator: null,
      moduleCount: null,
      isEnrolled: true,
      isOwner: false,
      isContributor: contributorIds.has(enrollment.courseId),
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
}

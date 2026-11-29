import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';
import { courseEditorSelect } from '../../lib/courseAccess.js';

/**
 * `enrollments` is a join row (unique on [userId, courseId]) with no `deletedAt`,
 * so unenrolling is a hard delete — the soft-delete rule only applies to
 * courses / modules / content items.
 */
const enrollmentSelect = {
  id: true,
  userId: true,
  courseId: true,
  enrolledAt: true,
  completedAt: true,
  course: {
    select: { id: true, slug: true, title: true, difficulty: true, isPublished: true },
  },
  user: {
    select: { id: true, displayName: true, email: true },
  },
} satisfies Prisma.EnrollmentSelect;

export const listByUser = (userId: string) =>
  prisma.enrollment.findMany({
    where: { userId, course: { deletedAt: null } },
    orderBy: { enrolledAt: 'desc' },
    select: enrollmentSelect,
  });

export interface ListParams {
  page: number;
  pageSize: number;
  courseId?: string;
  userId?: string;
}

export const list = async ({ page, pageSize, courseId, userId }: ListParams) => {
  const where: Prisma.EnrollmentWhereInput = {
    ...(courseId ? { courseId } : {}),
    ...(userId ? { userId } : {}),
  };

  const [total, data] = await Promise.all([
    prisma.enrollment.count({ where }),
    prisma.enrollment.findMany({
      where,
      orderBy: { enrolledAt: 'desc' },
      select: enrollmentSelect,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
};

export const getById = (id: string) =>
  prisma.enrollment.findUnique({ where: { id }, select: enrollmentSelect });

export const findByUserAndCourse = (userId: string, courseId: string) =>
  prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
    select: enrollmentSelect,
  });

/** Course lookup used to gate enrollment (must exist, and be visible to the caller). */
export const findCourse = (courseId: string) =>
  prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { id: true, isPublished: true, trackId: true, ...courseEditorSelect },
  });

export const create = (userId: string, courseId: string) =>
  prisma.enrollment.create({ data: { userId, courseId }, select: enrollmentSelect });

export const setCompleted = (id: string, completed: boolean) =>
  prisma.enrollment.update({
    where: { id },
    data: { completedAt: completed ? new Date() : null },
    select: enrollmentSelect,
  });

export const remove = (id: string) =>
  prisma.enrollment.delete({ where: { id } });

export const removeByUserAndCourse = (userId: string, courseId: string) =>
  prisma.enrollment.delete({ where: { userId_courseId: { userId, courseId } } });

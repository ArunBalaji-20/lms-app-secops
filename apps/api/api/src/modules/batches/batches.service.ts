import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';

const batchSelect = {
  id: true,
  name: true,
  description: true,
  startDate: true,
  endDate: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  creator: { select: { id: true, displayName: true, email: true } },
  _count: { select: { members: true, courses: true } },
} satisfies Prisma.BatchSelect;

export interface ListParams {
  page: number;
  pageSize: number;
  /**
   * Restrict to batches this user created. Set for orchestrators, who may only
   * manage their own; left undefined for managers/admins, who see every batch.
   */
  ownedBy?: string;
}

export const list = async ({ page, pageSize, ownedBy }: ListParams) => {
  const where = ownedBy ? { createdBy: ownedBy } : {};
  const [total, data] = await Promise.all([
    prisma.batch.count({ where }),
    prisma.batch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: batchSelect,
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
  prisma.batch.findUnique({ where: { id }, select: batchSelect });

export interface CreateInput {
  name: string;
  description?: string;
  startDate?: Date;
  endDate?: Date;
  createdBy: string;
}

export const create = (data: CreateInput) =>
  prisma.batch.create({ data, select: batchSelect });

export interface UpdateInput {
  name?: string;
  description?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
}

export const update = (id: string, data: UpdateInput) =>
  prisma.batch.update({ where: { id }, data, select: batchSelect });

export const remove = (id: string) => prisma.batch.delete({ where: { id } });

/* ------------------------------------------------------------------ *
 *  Members
 * ------------------------------------------------------------------ */

export const listMembers = (batchId: string) =>
  prisma.batchMember.findMany({
    where: { batchId },
    orderBy: { addedAt: 'asc' },
    select: {
      id: true,
      addedAt: true,
      user: { select: { id: true, displayName: true, email: true, role: true } },
    },
  });

export const addMembers = async (batchId: string, userIds: string[]) => {
  // fetch courses already in this batch so we can auto-enroll
  const batchCourses = await prisma.batchCourse.findMany({
    where: { batchId },
    select: { courseId: true },
  });

  await prisma.batchMember.createMany({
    data: userIds.map((userId) => ({ batchId, userId })),
    skipDuplicates: true,
  });

  if (batchCourses.length > 0) {
    await prisma.enrollment.createMany({
      data: userIds.flatMap((userId) =>
        batchCourses.map(({ courseId }) => ({ userId, courseId })),
      ),
      skipDuplicates: true,
    });
  }

  return listMembers(batchId);
};

export const removeMember = (batchId: string, userId: string) =>
  prisma.batchMember.delete({ where: { batchId_userId: { batchId, userId } } });

/* ------------------------------------------------------------------ *
 *  Courses
 * ------------------------------------------------------------------ */

export const listCourses = (batchId: string) =>
  prisma.batchCourse.findMany({
    where: { batchId },
    orderBy: { addedAt: 'asc' },
    select: {
      id: true,
      addedAt: true,
      course: {
        select: { id: true, slug: true, title: true, difficulty: true, isPublished: true },
      },
    },
  });

export const addCourses = async (batchId: string, courseIds: string[]) => {
  // fetch members already in this batch so we can auto-enroll
  const batchMembers = await prisma.batchMember.findMany({
    where: { batchId },
    select: { userId: true },
  });

  await prisma.batchCourse.createMany({
    data: courseIds.map((courseId) => ({ batchId, courseId })),
    skipDuplicates: true,
  });

  if (batchMembers.length > 0) {
    await prisma.enrollment.createMany({
      data: batchMembers.flatMap(({ userId }) =>
        courseIds.map((courseId) => ({ userId, courseId })),
      ),
      skipDuplicates: true,
    });
  }

  return listCourses(batchId);
};

export const removeCourse = (batchId: string, courseId: string) =>
  prisma.batchCourse.delete({ where: { batchId_courseId: { batchId, courseId } } });

/* ------------------------------------------------------------------ *
 *  Progress / dashboard
 * ------------------------------------------------------------------ */

export const getBatchProgress = async (batchId: string) => {
  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      members: {
        select: {
          user: { select: { id: true, displayName: true, email: true } },
        },
      },
      courses: {
        select: {
          course: { select: { id: true, slug: true, title: true } },
        },
      },
    },
  });

  if (!batch) return null;

  const now = new Date();
  const isOverdue = !!batch.endDate && batch.endDate < now;
  const courseIds = batch.courses.map((c) => c.course.id);

  const memberProgress = await Promise.all(
    batch.members.map(async ({ user }) => {
      const enrollments = await prisma.enrollment.findMany({
        where: { userId: user.id, courseId: { in: courseIds } },
        select: { courseId: true, completedAt: true },
      });

      const completedCount = enrollments.filter((e) => e.completedAt !== null).length;
      const allCompleted = courseIds.length > 0 && completedCount === courseIds.length;

      return {
        user,
        enrolledCount: enrollments.length,
        completedCount,
        totalCourses: courseIds.length,
        allCompleted,
        isOverdue: isOverdue && !allCompleted,
      };
    }),
  );

  const overdueCount = memberProgress.filter((m) => m.isOverdue).length;
  const completedCount = memberProgress.filter((m) => m.allCompleted).length;

  return {
    id: batch.id,
    name: batch.name,
    startDate: batch.startDate,
    endDate: batch.endDate,
    isOverdue,
    totalMembers: batch.members.length,
    totalCourses: courseIds.length,
    completedCount,
    overdueCount,
    members: memberProgress,
    courses: batch.courses.map((c) => c.course),
  };
};

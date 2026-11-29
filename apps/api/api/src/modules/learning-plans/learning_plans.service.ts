import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';

/* ------------------------------------------------------------------ *
 * Learning plans
 * ------------------------------------------------------------------ */

/** Fields returned for a learning plan in list / summary responses. */
const learningPlanSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  isPublished: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  creator: { select: { id: true, displayName: true, email: true } },
  _count: { select: { items: true, enrollments: true } },
} satisfies Prisma.LearningPlanSelect;

export interface ListParams {
  page: number;
  pageSize: number;
  search?: string;
  /** null = no visibility restriction (manager / admin). Otherwise: published plans plus any this user created. */
  visibleTo: string | null;
}

export const list = async ({ page, pageSize, search, visibleTo }: ListParams) => {
  const where: Prisma.LearningPlanWhereInput = {
    deletedAt: null,
    AND: [
      visibleTo ? { OR: [{ isPublished: true }, { createdBy: visibleTo }] } : {},
      ...(search
        ? [
            {
              OR: [
                { title: { contains: search, mode: 'insensitive' as const } },
                { description: { contains: search, mode: 'insensitive' as const } },
              ],
            },
          ]
        : []),
    ],
  };

  const [total, data] = await Promise.all([
    prisma.learningPlan.count({ where }),
    prisma.learningPlan.findMany({
      where,
      select: learningPlanSelect,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
};

export const getBySlug = (slug: string) =>
  prisma.learningPlan.findFirst({
    where: { slug, deletedAt: null },
    select: {
      ...learningPlanSelect,
      items: {
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          sortOrder: true,
          isRequired: true,
          course: { select: { id: true, slug: true, title: true, difficulty: true, isPublished: true } },
        },
      },
    },
  });

/** Bare row (no relations) — used for ownership checks before update / delete. */
export const findRaw = (id: string) => prisma.learningPlan.findFirst({ where: { id, deletedAt: null } });

export interface CreateInput {
  slug: string;
  title: string;
  description?: string;
  isPublished?: boolean;
}

export const create = (input: CreateInput, createdBy: string) =>
  prisma.learningPlan.create({
    data: {
      slug: input.slug,
      title: input.title,
      description: input.description,
      isPublished: input.isPublished ?? false,
      createdBy,
    },
    select: learningPlanSelect,
  });

export interface UpdateInput {
  slug?: string;
  title?: string;
  description?: string | null;
  isPublished?: boolean;
}

export const update = (id: string, input: UpdateInput) =>
  prisma.learningPlan.update({ where: { id }, data: input, select: learningPlanSelect });

export const softDelete = (id: string) =>
  prisma.learningPlan.update({ where: { id }, data: { deletedAt: new Date() } });

/* ------------------------------------------------------------------ *
 * Learning plan items (courses attached to a plan)
 * ------------------------------------------------------------------ */

const itemSelect = {
  id: true,
  learningPlanId: true,
  courseId: true,
  sortOrder: true,
  isRequired: true,
  course: { select: { id: true, slug: true, title: true, difficulty: true, isPublished: true } },
} satisfies Prisma.LearningPlanItemSelect;

export const listItems = (learningPlanId: string) =>
  prisma.learningPlanItem.findMany({
    where: { learningPlanId },
    orderBy: { sortOrder: 'asc' },
    select: itemSelect,
  });

/** Bare row (no relations) — used for ownership checks before update / delete. */
export const findItemRaw = (id: string) => prisma.learningPlanItem.findUnique({ where: { id } });

export const findCourseRaw = (id: string) =>
  prisma.course.findFirst({ where: { id, deletedAt: null }, select: { id: true } });

const nextItemSortOrder = async (learningPlanId: string) => {
  const { _max } = await prisma.learningPlanItem.aggregate({
    where: { learningPlanId },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
};

export interface AddItemInput {
  learningPlanId: string;
  courseId: string;
  sortOrder?: number;
  isRequired?: boolean;
}

export const addItem = async (input: AddItemInput) => {
  const sortOrder = input.sortOrder ?? (await nextItemSortOrder(input.learningPlanId));
  return prisma.learningPlanItem.create({
    data: {
      learningPlanId: input.learningPlanId,
      courseId: input.courseId,
      sortOrder,
      isRequired: input.isRequired ?? true,
    },
    select: itemSelect,
  });
};

export interface UpdateItemInput {
  sortOrder?: number;
  isRequired?: boolean;
}

export const updateItem = (id: string, input: UpdateItemInput) =>
  prisma.learningPlanItem.update({ where: { id }, data: input, select: itemSelect });

export const removeItem = (id: string) => prisma.learningPlanItem.delete({ where: { id } });

/**
 * Set `sortOrder` to match the position of each id in `itemIds`.
 * The `learningPlanId` guard means ids from another plan are silently ignored.
 */
export const reorderItems = (learningPlanId: string, itemIds: string[]) =>
  prisma.$transaction(
    itemIds.map((id, index) =>
      prisma.learningPlanItem.updateMany({
        where: { id, learningPlanId },
        data: { sortOrder: index },
      }),
    ),
  );

/* ------------------------------------------------------------------ *
 * Learning plan enrollments
 * ------------------------------------------------------------------ *
 * `learning_plan_enrollments` is a join row (unique on [userId, learningPlanId]) with no
 * `deletedAt`, so unenrolling is a hard delete — the soft-delete rule only applies to
 * learning_plans (and courses / modules / content items).
 */

const enrollmentSelect = {
  id: true,
  userId: true,
  learningPlanId: true,
  enrolledAt: true,
  completedAt: true,
  learningPlan: { select: { id: true, slug: true, title: true, isPublished: true } },
  user: { select: { id: true, displayName: true, email: true } },
} satisfies Prisma.LearningPlanEnrollmentSelect;

export const listEnrollmentsByUser = (userId: string) =>
  prisma.learningPlanEnrollment.findMany({
    where: { userId, learningPlan: { deletedAt: null } },
    orderBy: { enrolledAt: 'desc' },
    select: enrollmentSelect,
  });

export interface ListEnrollmentsParams {
  page: number;
  pageSize: number;
  learningPlanId?: string;
  userId?: string;
}

export const listEnrollments = async ({ page, pageSize, learningPlanId, userId }: ListEnrollmentsParams) => {
  const where: Prisma.LearningPlanEnrollmentWhereInput = {
    ...(learningPlanId ? { learningPlanId } : {}),
    ...(userId ? { userId } : {}),
  };

  const [total, data] = await Promise.all([
    prisma.learningPlanEnrollment.count({ where }),
    prisma.learningPlanEnrollment.findMany({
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

export const getEnrollmentById = (id: string) =>
  prisma.learningPlanEnrollment.findUnique({ where: { id }, select: enrollmentSelect });

export const findEnrollmentByUserAndPlan = (userId: string, learningPlanId: string) =>
  prisma.learningPlanEnrollment.findUnique({
    where: { userId_learningPlanId: { userId, learningPlanId } },
    select: enrollmentSelect,
  });

export const createEnrollment = (userId: string, learningPlanId: string) =>
  prisma.learningPlanEnrollment.create({ data: { userId, learningPlanId }, select: enrollmentSelect });

export const setEnrollmentCompleted = (id: string, completed: boolean) =>
  prisma.learningPlanEnrollment.update({
    where: { id },
    data: { completedAt: completed ? new Date() : null },
    select: enrollmentSelect,
  });

export const removeEnrollment = (id: string) => prisma.learningPlanEnrollment.delete({ where: { id } });

export const removeEnrollmentByUserAndPlan = (userId: string, learningPlanId: string) =>
  prisma.learningPlanEnrollment.delete({ where: { userId_learningPlanId: { userId, learningPlanId } } });

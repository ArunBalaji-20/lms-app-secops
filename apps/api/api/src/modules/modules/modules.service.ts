import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';
import { courseVisibilitySelect } from '../../lib/courseAccess.js';

/** Fields returned for a module in list / summary responses. */
const moduleSelect = {
  id: true,
  courseId: true,
  title: true,
  description: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { contentItems: { where: { deletedAt: null } } } },
} satisfies Prisma.ModuleSelect;

export const listByCourse = (courseId: string) =>
  prisma.module.findMany({
    where: { courseId, deletedAt: null },
    orderBy: { sortOrder: 'asc' },
    select: moduleSelect,
  });

export const getById = (id: string) =>
  prisma.module.findFirst({
    where: { id, deletedAt: null },
    select: {
      ...moduleSelect,
      contentItems: {
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          title: true,
          contentType: true,
          url: true,
          s3Key: true,
          durationMinutes: true,
          sortOrder: true,
          isRequired: true,
        },
      },
    },
  });

/** Bare row (no relations) — used for ownership checks before update / delete. */
export const findRaw = (id: string) =>
  prisma.module.findFirst({ where: { id, deletedAt: null } });

/** The owning course for a module, or null when the course is missing / deleted. */
export const findCourse = (courseId: string) =>
  prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { id: true, ...courseVisibilitySelect },
  });

const nextSortOrder = async (courseId: string) => {
  const { _max } = await prisma.module.aggregate({
    where: { courseId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
};

export interface CreateInput {
  courseId: string;
  title: string;
  description?: string;
  sortOrder?: number;
}

export const create = async (input: CreateInput) =>
  prisma.module.create({
    data: {
      courseId: input.courseId,
      title: input.title,
      description: input.description,
      sortOrder: input.sortOrder ?? (await nextSortOrder(input.courseId)),
    },
    select: moduleSelect,
  });

export interface UpdateInput {
  title?: string;
  description?: string | null;
  sortOrder?: number;
}

export const update = (id: string, input: UpdateInput) =>
  prisma.module.update({ where: { id }, data: input, select: moduleSelect });

export const softDelete = (id: string) =>
  prisma.module.update({ where: { id }, data: { deletedAt: new Date() } });

/**
 * Set `sortOrder` to match the position of each id in `moduleIds`.
 * The `courseId` guard means ids from another course are silently ignored.
 */
export const reorder = (courseId: string, moduleIds: string[]) =>
  prisma.$transaction(
    moduleIds.map((id, index) =>
      prisma.module.updateMany({
        where: { id, courseId, deletedAt: null },
        data: { sortOrder: index },
      }),
    ),
  );

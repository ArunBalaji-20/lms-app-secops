import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';

/**
 * Persistence layer for `model UserProgress` — a join row unique on
 * [userId, contentItemId], with `completedAt` (defaults to now()) and an
 * optional `timeSpentSec`. There is no `deletedAt`, so a "reset" is a hard
 * delete. All HTTP concerns (auth, status codes, Prisma-error mapping) live
 * in progress.router.ts.
 */

/** Shape returned for every progress record that leaves the service. */
const progressSelect = {
  id: true,
  userId: true,
  contentItemId: true,
  completedAt: true,
  timeSpentSec: true,
  contentItem: {
    select: {
      id: true,
      title: true,
      contentType: true,
      module: { select: { id: true, title: true, courseId: true } },
    },
  },
  user: { select: { id: true, displayName: true, email: true } },
} satisfies Prisma.UserProgressSelect;

/** Content item must exist and not be soft-deleted before progress can attach to it. */
export const findContentItem = (id: string) =>
  prisma.contentItem.findFirst({ where: { id, deletedAt: null }, select: { id: true } });

export const getById = (id: string) =>
  prisma.userProgress.findUnique({ where: { id }, select: progressSelect });

export const findByUserAndItem = (userId: string, contentItemId: string) =>
  prisma.userProgress.findUnique({
    where: { userId_contentItemId: { userId, contentItemId } },
    select: progressSelect,
  });

export const listByUser = (userId: string) =>
  prisma.userProgress.findMany({
    where: { userId },
    orderBy: { completedAt: 'desc' },
    select: progressSelect,
  });

export interface ListParams {
  page: number;
  pageSize: number;
  userId?: string;
  contentItemId?: string;
  courseId?: string;
}

export const list = async ({ page, pageSize, userId, contentItemId, courseId }: ListParams) => {
  const where: Prisma.UserProgressWhereInput = {
    ...(userId ? { userId } : {}),
    ...(contentItemId ? { contentItemId } : {}),
    ...(courseId ? { contentItem: { module: { courseId } } } : {}),
  };

  const [total, data] = await Promise.all([
    prisma.userProgress.count({ where }),
    prisma.userProgress.findMany({
      where,
      orderBy: { completedAt: 'desc' },
      select: progressSelect,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
};

export interface MarkInput {
  timeSpentSec?: number;
  completedAt?: Date;
}

/** Create-or-refresh a user's progress for a content item. */
export const markComplete = async (userId: string, contentItemId: string, input: MarkInput) => {
  const completedAt = input.completedAt ?? new Date();

  const existing = await prisma.userProgress.findUnique({
    where: { userId_contentItemId: { userId, contentItemId } },
    select: { id: true },
  });

  const record = await prisma.userProgress.upsert({
    where: { userId_contentItemId: { userId, contentItemId } },
    create: { userId, contentItemId, completedAt, timeSpentSec: input.timeSpentSec },
    update: {
      completedAt,
      ...(input.timeSpentSec !== undefined ? { timeSpentSec: input.timeSpentSec } : {}),
    },
    select: progressSelect,
  });

  return { record, created: !existing };
};

export interface CreateInput {
  userId: string;
  contentItemId: string;
  timeSpentSec?: number;
  completedAt?: Date;
}

export const create = (input: CreateInput) =>
  prisma.userProgress.create({
    data: {
      userId: input.userId,
      contentItemId: input.contentItemId,
      completedAt: input.completedAt ?? new Date(),
      timeSpentSec: input.timeSpentSec,
    },
    select: progressSelect,
  });

export interface UpdateInput {
  timeSpentSec?: number | null;
  completedAt?: Date;
}

export const update = (id: string, input: UpdateInput) =>
  prisma.userProgress.update({
    where: { id },
    data: {
      ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
      ...(input.timeSpentSec !== undefined ? { timeSpentSec: input.timeSpentSec } : {}),
    },
    select: progressSelect,
  });

export const remove = (id: string) => prisma.userProgress.delete({ where: { id } });

export const removeByUserAndItem = (userId: string, contentItemId: string) =>
  prisma.userProgress.delete({ where: { userId_contentItemId: { userId, contentItemId } } });

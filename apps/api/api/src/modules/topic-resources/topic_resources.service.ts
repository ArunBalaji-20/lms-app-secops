import prisma from '../../lib/prisma.js';
import { Prisma } from '@prisma/client';
import { courseEditorSelect } from '../../lib/courseAccess.js';

/**
 * `topic_resources` has no `deletedAt` or `updatedAt` (unlike courses/modules/content_items),
 * so removing one is a hard delete and update never touches an updated-at column.
 */
export const topicResourceSelect = {
  id: true,
  contentItemId: true,
  resourceType: true,
  title: true,
  url: true,
  author: true,
  sourceLabel: true,
  durationMinutes: true,
  sortOrder: true,
  createdAt: true,
} satisfies Prisma.TopicResourceSelect;

/** Content item + its module's course — used for ownership checks before mutating a resource. */
export const findContentItemWithCourse = (contentItemId: string) =>
  prisma.contentItem.findFirst({
    where: { id: contentItemId, deletedAt: null },
    select: {
      id: true,
      module: { select: { course: { select: { id: true, deletedAt: true, isPublished: true, ...courseEditorSelect } } } },
    },
  });

/** Bare row (no relations) — used for ownership checks before update / delete. */
export const findResourceRaw = (id: string) =>
  prisma.topicResource.findUnique({ where: { id }, select: { id: true, contentItemId: true, title: true } });

export const nextSortOrder = async (contentItemId: string): Promise<number> => {
  const { _max } = await prisma.topicResource.aggregate({
    where: { contentItemId },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
};

export const list = (contentItemId: string) =>
  prisma.topicResource.findMany({
    where: { contentItemId },
    orderBy: { sortOrder: 'asc' },
    select: topicResourceSelect,
  });

export const getById = (id: string) =>
  prisma.topicResource.findUnique({ where: { id }, select: topicResourceSelect });

export interface CreateTopicResourceInput {
  contentItemId: string;
  resourceType: string;
  title: string;
  url: string;
  author?: string;
  sourceLabel?: string;
  durationMinutes?: number;
  sortOrder?: number;
}

export const create = async (input: CreateTopicResourceInput) => {
  const sortOrder = input.sortOrder ?? (await nextSortOrder(input.contentItemId));
  return prisma.topicResource.create({
    data: {
      contentItemId: input.contentItemId,
      resourceType: input.resourceType,
      title: input.title,
      url: input.url,
      author: input.author,
      sourceLabel: input.sourceLabel,
      durationMinutes: input.durationMinutes,
      sortOrder,
    },
    select: topicResourceSelect,
  });
};

export interface UpdateTopicResourceInput {
  resourceType?: string;
  title?: string;
  url?: string;
  author?: string | null;
  sourceLabel?: string | null;
  durationMinutes?: number | null;
  sortOrder?: number;
}

export const update = (id: string, input: UpdateTopicResourceInput) =>
  prisma.topicResource.update({ where: { id }, data: input, select: topicResourceSelect });

export const remove = (id: string) => prisma.topicResource.delete({ where: { id } });

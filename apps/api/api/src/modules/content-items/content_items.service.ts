import prisma from '../../lib/prisma.js';
import { Prisma } from '@prisma/client';
import { courseVisibilitySelect } from '../../lib/courseAccess.js';

export const contentItemSelect = {
  id: true,
  moduleId: true,
  title: true,
  contentType: true,
  url: true,
  s3Key: true,
  durationMinutes: true,
  sortOrder: true,
  isRequired: true,
  summary: true,
  keyIdeas: true,
  body: true,
  topicAtAGlance: true,
  requiresSubmission: true,
  allowedSubmissionTypes: true,
  submissionInstructions: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ContentItemSelect;

export const toJsonInput = (value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  value === null || value === undefined
    ? Prisma.JsonNull
    : (value as Prisma.InputJsonValue);

export const findModuleWithCourse = (moduleId: string) =>
  prisma.module.findFirst({
    where: { id: moduleId, deletedAt: null },
    select: {
      id: true,
      course: { select: { id: true, deletedAt: true, ...courseVisibilitySelect } },
    },
  });

export const findContentItemRaw = (id: string) =>
  prisma.contentItem.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, moduleId: true, title: true },
  });

export const nextSortOrder = async (moduleId: string): Promise<number> => {
  const { _max } = await prisma.contentItem.aggregate({
    where: { moduleId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
};

export const list = (moduleId: string) =>
  prisma.contentItem.findMany({
    where: { moduleId, deletedAt: null },
    orderBy: { sortOrder: 'asc' },
    select: contentItemSelect,
  });

export const getById = (id: string) =>
  prisma.contentItem.findFirst({
    where: { id, deletedAt: null },
    select: {
      ...contentItemSelect,
      resources: {
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          resourceType: true,
          title: true,
          url: true,
          author: true,
          sourceLabel: true,
          durationMinutes: true,
          sortOrder: true,
        },
      },
    },
  });

export interface CreateContentItemInput {
  moduleId: string;
  title: string;
  contentType: string;
  url?: string;
  s3Key?: string;
  durationMinutes?: number;
  sortOrder?: number;
  isRequired?: boolean;
  summary?: string;
  keyIdeas?: unknown;
  body?: string;
  topicAtAGlance?: unknown;
  requiresSubmission?: boolean;
  allowedSubmissionTypes?: string[];
  submissionInstructions?: string;
}

export const create = async (input: CreateContentItemInput) => {
  const sortOrder = input.sortOrder ?? (await nextSortOrder(input.moduleId));
  return prisma.contentItem.create({
    data: {
      moduleId: input.moduleId,
      title: input.title,
      contentType: input.contentType,
      url: input.url,
      s3Key: input.s3Key,
      durationMinutes: input.durationMinutes,
      sortOrder,
      isRequired: input.isRequired ?? true,
      summary: input.summary,
      keyIdeas: input.keyIdeas === undefined ? undefined : toJsonInput(input.keyIdeas),
      body: input.body,
      topicAtAGlance: input.topicAtAGlance === undefined ? undefined : toJsonInput(input.topicAtAGlance),
      requiresSubmission: input.requiresSubmission ?? false,
      allowedSubmissionTypes:
        input.allowedSubmissionTypes === undefined
          ? undefined
          : toJsonInput(input.allowedSubmissionTypes),
      submissionInstructions: input.submissionInstructions,
    },
    select: contentItemSelect,
  });
};

export interface UpdateContentItemInput {
  title?: string;
  contentType?: string;
  url?: string | null;
  s3Key?: string | null;
  durationMinutes?: number | null;
  sortOrder?: number;
  isRequired?: boolean;
  summary?: string | null;
  keyIdeas?: unknown;
  body?: string | null;
  topicAtAGlance?: unknown;
  requiresSubmission?: boolean;
  allowedSubmissionTypes?: string[] | null;
  submissionInstructions?: string | null;
}

export const update = (id: string, input: UpdateContentItemInput) => {
  const data: Prisma.ContentItemUpdateInput = {
    title: input.title,
    contentType: input.contentType,
    url: input.url,
    s3Key: input.s3Key,
    durationMinutes: input.durationMinutes,
    sortOrder: input.sortOrder,
    isRequired: input.isRequired,
    summary: input.summary,
    body: input.body,
    requiresSubmission: input.requiresSubmission,
    submissionInstructions: input.submissionInstructions,
    ...(input.keyIdeas !== undefined ? { keyIdeas: toJsonInput(input.keyIdeas) } : {}),
    ...(input.topicAtAGlance !== undefined ? { topicAtAGlance: toJsonInput(input.topicAtAGlance) } : {}),
    ...(input.allowedSubmissionTypes !== undefined
      ? { allowedSubmissionTypes: toJsonInput(input.allowedSubmissionTypes) }
      : {}),
  };
  return prisma.contentItem.update({
    where: { id },
    data,
    select: contentItemSelect,
  });
};

export const softDelete = (id: string) =>
  prisma.contentItem.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

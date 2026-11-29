import prisma from '../../lib/prisma.js';
import { Prisma } from '@prisma/client';

const submissionSelect = {
  id: true,
  userId: true,
  contentItemId: true,
  submissionType: true,
  gitlabUrl: true,
  s3Key: true,
  fileName: true,
  fileSizeBytes: true,
  linkUrl: true,
  textContent: true,
  status: true,
  reviewerId: true,
  reviewerNotes: true,
  reviewedAt: true,
  submittedAt: true,
  updatedAt: true,
} satisfies Prisma.SubmissionSelect;

const submissionDetailSelect = {
  ...submissionSelect,
  user: {
    select: { id: true, displayName: true, email: true, avatarUrl: true, role: true },
  },
  contentItem: {
    select: {
      id: true,
      title: true,
      contentType: true,
      submissionInstructions: true,
      allowedSubmissionTypes: true,
      module: {
        select: {
          id: true,
          title: true,
          course: { select: { id: true, title: true, slug: true } },
        },
      },
    },
  },
  reviewer: {
    select: { id: true, displayName: true, email: true },
  },
} satisfies Prisma.SubmissionSelect;

export interface ListOptions {
  userId?: string;
  contentItemId?: string;
  courseId?: string;
  status?: string;
  page: number;
  pageSize: number;
  /** Restrict to these courses (the caller's editable courses); combined with `courseId`. */
  courseIds?: string[];
}

export const list = async (options: ListOptions) => {
  const { userId, contentItemId, courseId, status, page, pageSize, courseIds } = options;
  const where: Prisma.SubmissionWhereInput = {
    ...(userId ? { userId } : {}),
    ...(contentItemId ? { contentItemId } : {}),
    ...(status ? { status } : {}),
    AND: [
      courseIds ? { contentItem: { module: { courseId: { in: courseIds } } } } : {},
      courseId ? { contentItem: { module: { courseId } } } : {},
    ],
  };

  const [data, total] = await Promise.all([
    prisma.submission.findMany({
      where,
      select: submissionDetailSelect,
      orderBy: { submittedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.submission.count({ where }),
  ]);

  return { data, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
};

export const getById = (id: string) =>
  prisma.submission.findUnique({ where: { id }, select: submissionDetailSelect });

export const getByUserAndContentItem = (userId: string, contentItemId: string) =>
  prisma.submission.findUnique({
    where: { userId_contentItemId: { userId, contentItemId } },
    select: submissionSelect,
  });

export interface CreateInput {
  userId: string;
  contentItemId: string;
  submissionType: string;
  linkUrl?: string;
  gitlabUrl?: string;
  s3Key?: string;
  fileName?: string;
  fileSizeBytes?: number;
  textContent?: string;
}

/**
 * The topic must exist, still require a submission, and accept this submission type.
 * Checked on resubmit too — the orchestrator may have changed the topic since.
 */
const assertAcceptsSubmission = async (contentItemId: string, submissionType: string) => {
  const contentItem = await prisma.contentItem.findFirst({
    where: { id: contentItemId, deletedAt: null },
    select: { id: true, requiresSubmission: true, allowedSubmissionTypes: true },
  });

  if (!contentItem) {
    throw Object.assign(new Error('Content item not found'), { status: 404 });
  }
  if (!contentItem.requiresSubmission) {
    throw Object.assign(new Error('This content item does not require a submission'), { status: 400 });
  }

  const allowed = contentItem.allowedSubmissionTypes as string[] | null;
  if (allowed && allowed.length > 0 && !allowed.includes(submissionType)) {
    throw Object.assign(
      new Error(`Submission type '${submissionType}' is not allowed. Allowed: ${allowed.join(', ')}`),
      { status: 400 },
    );
  }
};

export const create = async (input: CreateInput) => {
  await assertAcceptsSubmission(input.contentItemId, input.submissionType);

  return prisma.submission.create({
    data: {
      userId: input.userId,
      contentItemId: input.contentItemId,
      submissionType: input.submissionType,
      linkUrl: input.linkUrl,
      gitlabUrl: input.gitlabUrl,
      s3Key: input.s3Key,
      fileName: input.fileName,
      fileSizeBytes: input.fileSizeBytes,
      textContent: input.textContent,
      status: 'submitted',
    },
    select: submissionDetailSelect,
  });
};

export interface ReviewInput {
  reviewerId: string;
  status: 'approved' | 'rejected';
  reviewerNotes?: string;
}

export const review = (id: string, input: ReviewInput) =>
  prisma.submission.update({
    where: { id },
    data: {
      status: input.status,
      reviewerId: input.reviewerId,
      reviewerNotes: input.reviewerNotes,
      reviewedAt: new Date(),
    },
    select: submissionDetailSelect,
  });

export interface ResubmitInput {
  submissionType: string;
  linkUrl?: string | null;
  gitlabUrl?: string | null;
  s3Key?: string | null;
  fileName?: string | null;
  fileSizeBytes?: number | null;
  textContent?: string | null;
}

export const resubmit = async (id: string, contentItemId: string, input: ResubmitInput) => {
  await assertAcceptsSubmission(contentItemId, input.submissionType);

  return prisma.submission.update({
    where: { id },
    data: {
      submissionType: input.submissionType,
      // Every payload field is rewritten, so switching type (e.g. text -> link)
      // doesn't leave the previous answer attached to the new submission.
      linkUrl: input.linkUrl ?? null,
      gitlabUrl: input.gitlabUrl ?? null,
      s3Key: input.s3Key ?? null,
      fileName: input.fileName ?? null,
      fileSizeBytes: input.fileSizeBytes ?? null,
      textContent: input.textContent ?? null,
      status: 'submitted',
      reviewerId: null,
      reviewerNotes: null,
      reviewedAt: null,
    },
    select: submissionDetailSelect,
  });
};

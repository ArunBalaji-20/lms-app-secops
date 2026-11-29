import { Prisma, Role } from '@prisma/client';
import prisma from '../../lib/prisma.js';
import { visibleCourseFilter } from '../../lib/courseAccess.js';

/**
 * Fields returned for a course in list / summary responses.
 * `tags` and `estimatedHours` are reshaped by `serialize` before they leave the service.
 */
const courseSelect = {
  id: true,
  trackId: true,
  slug: true,
  title: true,
  description: true,
  thumbnailKey: true,
  difficulty: true,
  estimatedHours: true,
  isPublished: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: true }, orderBy: { tag: 'asc' } },
  creator: { select: { id: true, displayName: true, email: true } },
  // Public names only — shown on course cards and the course page ("Contributors: A, B").
  contributors: { orderBy: { addedAt: 'asc' }, select: { user: { select: { id: true, displayName: true } } } },
  _count: { select: { modules: true, enrollments: true } },
} satisfies Prisma.CourseSelect;

type RawCourse = Prisma.CourseGetPayload<{ select: typeof courseSelect }>;

const serialize = (course: RawCourse & { modules?: unknown }) => ({
  ...course,
  estimatedHours: course.estimatedHours != null ? Number(course.estimatedHours) : null,
  tags: course.tags.map((t) => t.tag),
  contributors: course.contributors.map((c) => c.user),
});

export interface ListParams {
  page: number;
  pageSize: number;
  track?: string;
  tag?: string;
  difficulty?: string;
  search?: string;
  /** null = no visibility restriction (manager / admin). Otherwise: published courses plus any this user may edit. */
  /** The caller — the list is filtered to courses they may see (see `visibleCourseFilter`). */
  visibleTo: { id: string; role: Role };
}

export const list = async (params: ListParams) => {
  const { page, pageSize, track, tag, difficulty, search, visibleTo } = params;

  const where: Prisma.CourseWhereInput = {
    deletedAt: null,
    ...(difficulty ? { difficulty } : {}),
    ...(track ? { track: { slug: track } } : {}),
    ...(tag ? { tags: { some: { tag } } } : {}),
    // the visibility filter and search each need their own OR — keep them in separate AND branches
    AND: [
      visibleCourseFilter(visibleTo),
      ...(search
        ? [{
            OR: [
              { title: { contains: search, mode: 'insensitive' as const } },
              { description: { contains: search, mode: 'insensitive' as const } },
            ],
          }]
        : []),
    ],
  };

  const [total, rows] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where,
      select: courseSelect,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data: rows.map(serialize),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
};

export const getBySlug = async (slug: string) => {
  const course = await prisma.course.findFirst({
    where: { slug, deletedAt: null },
    select: {
      ...courseSelect,
      modules: {
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          sortOrder: true,
          contentItems: {
            where: { deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            select: {
              id: true,
              title: true,
              contentType: true,
              url: true,
              durationMinutes: true,
              sortOrder: true,
              isRequired: true,
            },
          },
        },
      },
    },
  });

  if (!course) return null;
  const { modules, ...rest } = course;
  return { ...serialize(rest), modules };
};

/** Bare row (no relations) — used for ownership checks before update / delete. */
export const findById = (id: string) =>
  prisma.course.findFirst({ where: { id, deletedAt: null } });

/**
 * Full nested course tree for markdown export — unlike `getBySlug`, this pulls `body` and
 * `resources`, which the public detail view deliberately leaves out.
 */
export const getForExport = (slug: string) =>
  prisma.course.findFirst({
    where: { slug, deletedAt: null },
    select: {
      slug: true,
      title: true,
      description: true,
      // needed for the caller's visibility check; not part of the rendered markdown
      isPublished: true,
      trackId: true,
      createdBy: true,
      contributors: { select: { userId: true } },
      modules: {
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: {
          title: true,
          contentItems: {
            where: { deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            select: {
              title: true,
              body: true,
              url: true,
              keyIdeas: true,
              topicAtAGlance: true,
              submissionInstructions: true,
              allowedSubmissionTypes: true,
              resources: {
                orderBy: { sortOrder: 'asc' },
                select: { title: true, url: true },
              },
            },
          },
        },
      },
    },
  });

export interface CreateInput {
  slug: string;
  title: string;
  description?: string;
  difficulty: string;
  estimatedHours?: number;
  thumbnailKey?: string;
  isPublished?: boolean;
  trackId?: string;
  tags?: string[];
}

export const create = (input: CreateInput, createdBy: string) =>
  prisma.course
    .create({
      data: {
        slug: input.slug,
        title: input.title,
        description: input.description,
        difficulty: input.difficulty,
        estimatedHours: input.estimatedHours,
        thumbnailKey: input.thumbnailKey,
        isPublished: input.isPublished ?? false,
        trackId: input.trackId,
        createdBy,
        tags: input.tags?.length
          ? { create: input.tags.map((tag) => ({ tag })) }
          : undefined,
      },
      select: courseSelect,
    })
    .then(serialize);

export interface UpdateInput {
  slug?: string;
  title?: string;
  description?: string;
  difficulty?: string;
  estimatedHours?: number | null;
  thumbnailKey?: string | null;
  isPublished?: boolean;
  trackId?: string | null;
  tags?: string[];
}

export const update = (id: string, input: UpdateInput) =>
  prisma.course
    .update({
      where: { id },
      data: {
        slug: input.slug,
        title: input.title,
        description: input.description,
        difficulty: input.difficulty,
        estimatedHours: input.estimatedHours,
        thumbnailKey: input.thumbnailKey,
        isPublished: input.isPublished,
        trackId: input.trackId,
        // Replace the tag set wholesale when `tags` is provided.
        ...(input.tags
          ? { tags: { deleteMany: {}, create: input.tags.map((tag) => ({ tag })) } }
          : {}),
      },
      select: courseSelect,
    })
    .then(serialize);

export const softDelete = (id: string) =>
  prisma.course.update({ where: { id }, data: { deletedAt: new Date() } });

/** Roles that can own a course — the same roles that can create one. */
const OWNER_ROLES = ['orchestrator', 'manager', 'admin'] as const;

/**
 * Hands a course to a new owner (the creator leaving, or handing it off).
 * In one transaction: the new owner becomes `createdBy` and drops off the
 * contributor list (owners aren't also contributors); the previous owner is
 * added as a contributor so they keep edit access — unless asked not to, or
 * they're no longer active (the usual reason for a transfer).
 * Throws errors carrying `status` (404 / 400) for the router to map.
 */
export async function transferOwnership(courseId: string, newOwnerId: string, keepPreviousOwner: boolean) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { id: true, title: true, slug: true, creator: { select: { id: true, displayName: true, isActive: true, deletedAt: true } } },
  });
  if (!course) throw Object.assign(new Error('Course not found'), { status: 404 });

  const newOwner = await prisma.user.findFirst({
    where: { id: newOwnerId, deletedAt: null, isActive: true },
    select: { id: true, displayName: true, role: true },
  });
  if (!newOwner) throw Object.assign(new Error('New owner not found or inactive'), { status: 404 });
  if (!(OWNER_ROLES as readonly string[]).includes(newOwner.role)) {
    throw Object.assign(new Error('Only an orchestrator, manager or admin can own a course'), { status: 400 });
  }
  const previous = course.creator;
  if (newOwner.id === previous.id) {
    throw Object.assign(new Error('That user already owns this course'), { status: 400 });
  }

  const previousStaysContributor = keepPreviousOwner && previous.isActive && !previous.deletedAt;

  await prisma.$transaction([
    prisma.course.update({ where: { id: course.id }, data: { createdBy: newOwner.id } }),
    prisma.courseContributor.deleteMany({ where: { courseId: course.id, userId: newOwner.id } }),
    ...(previousStaysContributor
      ? [
          prisma.courseContributor.upsert({
            where: { courseId_userId: { courseId: course.id, userId: previous.id } },
            create: { courseId: course.id, userId: previous.id },
            update: {},
          }),
        ]
      : []),
  ]);

  return {
    course: { id: course.id, title: course.title, slug: course.slug },
    previousOwner: { id: previous.id, displayName: previous.displayName },
    newOwner: { id: newOwner.id, displayName: newOwner.displayName },
    previousOwnerKeptAsContributor: previousStaysContributor,
  };
}

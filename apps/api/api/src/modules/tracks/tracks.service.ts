import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';

// Never return raw Prisma objects — this is the shape every track response uses.
const trackSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  iconKey: true,
  isPublished: true,
  sortOrder: true,
  createdBy: true,
  creator: { select: { id: true, displayName: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TrackSelect;

// Tracks are a small, ordered navigation structure — return the full ordered
// list rather than paginating. `includeUnpublished` is true for orchestrator+.
export const findAll = (includeUnpublished: boolean) =>
  prisma.track.findMany({
    where: includeUnpublished ? {} : { isPublished: true },
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    select: trackSelect,
  });

export const findBySlug = (slug: string, includeUnpublished: boolean) =>
  prisma.track.findFirst({
    where: {
      slug,
      ...(includeUnpublished ? {} : { isPublished: true }),
    },
    select: trackSelect,
  });

export const exists = async (id: string) =>
  (await prisma.track.count({ where: { id } })) > 0;

/** Just what the ownership check and the audit entry need. */
export const findRaw = (id: string) =>
  prisma.track.findUnique({ where: { id }, select: { id: true, title: true, slug: true, createdBy: true } });

/** Live (not soft-deleted) courses filed under this track — a track can't be deleted while any remain. */
export const countActiveCourses = (trackId: string) =>
  prisma.course.count({ where: { trackId, deletedAt: null } });

/** A live course, if it's filed under this track — the only kind a track owner may remove. */
export const findCourseInTrack = (trackId: string, courseId: string) =>
  prisma.course.findFirst({
    where: { id: courseId, trackId, deletedAt: null },
    select: { id: true, title: true, slug: true, createdBy: true },
  });

/**
 * Takes a course off a track, leaving it with no track until its owner picks one.
 * Only the course's `trackId` changes — its content, owner and contributors don't.
 */
export const detachCourse = (courseId: string) =>
  prisma.course.update({ where: { id: courseId }, data: { trackId: null }, select: { id: true } });

export const create = (data: Prisma.TrackCreateInput) =>
  prisma.track.create({ data, select: trackSelect });

export const update = (id: string, data: Prisma.TrackUpdateInput) =>
  prisma.track.update({ where: { id }, data, select: trackSelect });

export const remove = (id: string) =>
  prisma.track.delete({ where: { id }, select: { id: true, title: true, slug: true } });

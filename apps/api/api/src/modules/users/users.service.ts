import { Role } from '@prisma/client';
import prisma from '../../lib/prisma.js';

export const findAll = () =>
  prisma.user.findMany({
    where: { deletedAt: null, isActive: true },
    orderBy: { displayName: 'asc' },
    select: {
      id: true,
      email: true,
      displayName: true,
      avatarUrl: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

/**
 * Name/email search returning only public fields — lets course creators pick
 * contributors without exposing the admin user list (login times, status…).
 */
export const search = (q: string | undefined, limit: number) =>
  prisma.user.findMany({
    where: {
      deletedAt: null,
      isActive: true,
      ...(q
        ? {
            OR: [
              { displayName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { displayName: 'asc' },
    take: limit,
    select: { id: true, displayName: true, email: true, avatarUrl: true, role: true },
  });

/** Single user lookup by id — used by the admin/manager "find user" endpoint. */
export const findById = (id: string) =>
  prisma.user.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      email: true,
      displayName: true,
      avatarUrl: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

export const updateRole = (id: string, role: Role) =>
  prisma.user.update({
    where: { id },
    data: { role },
    select: { id: true, email: true, displayName: true, role: true },
  });

export const listContributorCourseIds = async (userId: string): Promise<string[]> => {
  const rows = await prisma.courseContributor.findMany({
    where: { userId },
    select: { courseId: true },
  });
  return rows.map((r) => r.courseId);
};

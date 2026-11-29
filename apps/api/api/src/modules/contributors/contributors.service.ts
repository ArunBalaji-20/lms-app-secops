import prisma from '../../lib/prisma.js';

export async function list(courseId: string) {
  return prisma.courseContributor.findMany({
    where: { courseId },
    include: {
      user: {
        select: { id: true, displayName: true, email: true, avatarUrl: true, role: true },
      },
    },
    orderBy: { addedAt: 'asc' },
  });
}

export async function add(courseId: string, userId: string) {
  const [course, user] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId }, select: { id: true, createdBy: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true, deletedAt: true } }),
  ]);

  if (!course) throw Object.assign(new Error('Course not found'), { status: 404 });
  if (!user || !user.isActive || user.deletedAt) throw Object.assign(new Error('User not found or inactive'), { status: 404 });
  if (course.createdBy === userId) throw Object.assign(new Error('Course creator cannot be added as a contributor'), { status: 409 });

  return prisma.courseContributor.create({
    data: { courseId, userId },
    include: {
      user: {
        select: { id: true, displayName: true, email: true, avatarUrl: true, role: true },
      },
    },
  });
}

export async function remove(courseId: string, userId: string) {
  const contributor = await prisma.courseContributor.findUnique({
    where: { courseId_userId: { courseId, userId } },
  });

  if (!contributor) throw Object.assign(new Error('Contributor not found'), { status: 404 });

  await prisma.courseContributor.delete({
    where: { courseId_userId: { courseId, userId } },
  });
}

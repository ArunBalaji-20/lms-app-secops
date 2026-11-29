import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';

/**
 * Persistence layer for `model AuditLog` (prisma/schema.prisma) — an
 * actor + action + entity record, with a free-form `metadata` Json column.
 * No `deletedAt` / `updatedAt` on this model, so delete is a hard delete
 * and update only ever touches the columns actually passed in.
 * All HTTP concerns (auth, status codes, Prisma-error mapping) live in
 * auditlog.router.ts.
 */

/** Shape returned for every audit log entry that leaves the service. */
export const auditLogSelect = {
  id: true,
  actorId: true,
  action: true,
  entityType: true,
  entityId: true,
  metadata: true,
  createdAt: true,
  actor: { select: { id: true, displayName: true, email: true, role: true } },
} satisfies Prisma.AuditLogSelect;

/** Prisma wants a sentinel (not JS `null`) to null out a Json column. */
export const toJsonInput = (value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  value === null || value === undefined ? Prisma.JsonNull : (value as Prisma.InputJsonValue);

/** Actor must exist and be active before a log entry can be attributed to them. */
export const findActor = (id: string) =>
  prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true } });

export const getById = (id: string) =>
  prisma.auditLog.findUnique({ where: { id }, select: auditLogSelect });

export interface ListParams {
  page: number;
  pageSize: number;
  actorId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  /** Match any of these actions — used by the dashboard's per-section views. */
  actions?: string[];
  from?: Date;
  to?: Date;
}

const dateRange = (from?: Date, to?: Date): Prisma.AuditLogWhereInput =>
  from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};

export const list = async ({ page, pageSize, actorId, entityType, entityId, action, actions, from, to }: ListParams) => {
  const where: Prisma.AuditLogWhereInput = {
    ...(actorId ? { actorId } : {}),
    ...(entityType ? { entityType } : {}),
    ...(entityId ? { entityId } : {}),
    ...(action ? { action } : actions?.length ? { action: { in: actions } } : {}),
    ...dateRange(from, to),
  };

  const [total, data] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: auditLogSelect,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
};

/**
 * Dashboard overview: how many times each action happened in the window, plus
 * the most recent entry per action (the UI rolls both up into its sections).
 */
export const summary = async ({ from, to }: { from?: Date; to?: Date }) => {
  const where = dateRange(from, to);
  const [counts, latest] = await Promise.all([
    prisma.auditLog.groupBy({ by: ['action'], where, _count: { _all: true } }),
    prisma.auditLog.findMany({
      where,
      distinct: ['action'],
      orderBy: { createdAt: 'desc' },
      select: auditLogSelect,
    }),
  ]);

  const byAction = Object.fromEntries(counts.map((c) => [c.action, c._count._all]));
  const total = counts.reduce((sum, c) => sum + c._count._all, 0);
  return { total, byAction, latest };
};

export interface CreateInput {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: unknown;
}

export const create = (input: CreateInput) =>
  prisma.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata === undefined ? undefined : toJsonInput(input.metadata),
    },
    select: auditLogSelect,
  });

/**
 * Record an audit entry from inside another module, after the action it
 * describes has already succeeded. Best-effort: the action is committed by
 * the time this runs, so a failed audit write is logged rather than thrown —
 * it must never turn a successful request into a 500.
 *
 * `action` follows the `<entity>.<verb>` convention, e.g. `course.delete`.
 */
export const recordAudit = async (
  actorId: string,
  action: string,
  entityType: string,
  entityId?: string,
  metadata?: unknown,
): Promise<void> => {
  try {
    await create({ actorId, action, entityType, entityId, metadata });
  } catch (err) {
    console.error(`[audit] failed to record ${action} on ${entityType} ${entityId ?? ''}:`, err);
  }
};

export interface UpdateInput {
  action?: string;
  entityType?: string;
  entityId?: string | null;
  metadata?: unknown;
}

export const update = (id: string, input: UpdateInput) =>
  prisma.auditLog.update({
    where: { id },
    data: {
      action: input.action,
      entityType: input.entityType,
      ...(input.entityId !== undefined ? { entityId: input.entityId } : {}),
      ...(input.metadata !== undefined ? { metadata: toJsonInput(input.metadata) } : {}),
    },
    select: auditLogSelect,
  });

export const remove = (id: string) => prisma.auditLog.delete({ where: { id } });

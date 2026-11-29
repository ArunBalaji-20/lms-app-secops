import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as auditLogService from './auditlog.service.js';

/**
 * Audit trail of who did what to which entity. See `model AuditLog` in
 * prisma/schema.prisma. Persistence lives in auditlog.service.ts; this
 * file is routing, request validation and HTTP status mapping only.
 *
 * Mounted in app.ts:
 *   app.use('/api/audit-logs', auditLogRouter)
 *
 * Audit entries are security-sensitive by nature, so every route here is
 * admin-only — there is no "owner" concept for a log entry the way there
 * is for a course or a progress record.
 */
const router = Router();

/* ------------------------------------------------------------------ *
 * Validation schemas
 * ------------------------------------------------------------------ */

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  actorId: z.string().uuid().optional(),
  entityType: z.string().trim().min(1).max(100).optional(),
  entityId: z.string().uuid().optional(),
  action: z.string().trim().min(1).max(100).optional(),
  actions: z
    .string()
    .transform((s) => s.split(',').map((a) => a.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(100)).max(50))
    .optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const summaryQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const sendZodError = (res: Response, err: z.ZodError) =>
  res.status(400).json({
    error: {
      message: 'Validation failed',
      details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    },
  });

const createSchema = z.object({
  actorId: z.string().uuid().optional(), // defaults to the caller when omitted
  action: z.string().trim().min(1).max(100),
  entityType: z.string().trim().min(1).max(100),
  entityId: z.string().uuid().optional(),
  metadata: z.any().optional(),
});

const updateSchema = z
  .object({
    action: z.string().trim().min(1).max(100),
    entityType: z.string().trim().min(1).max(100),
    entityId: z.string().uuid().nullable(),
    metadata: z.any().nullable(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

/* ------------------------------------------------------------------ *
 * OpenAPI component schemas
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * components:
 *   schemas:
 *     AuditLog:
 *       type: object
 *       properties:
 *         id:         { type: string, format: uuid }
 *         actorId:    { type: string, format: uuid }
 *         action:     { type: string, example: course.publish }
 *         entityType: { type: string, example: Course }
 *         entityId:   { type: string, format: uuid, nullable: true }
 *         metadata:   { nullable: true, description: 'Free-form JSON' }
 *         createdAt:  { type: string, format: date-time }
 *         actor:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *             email:       { type: string, format: email }
 *             role:        { type: string, enum: [learner, orchestrator, manager, admin] }
 *     AuditLogCreate:
 *       type: object
 *       required: [action, entityType]
 *       properties:
 *         actorId:    { type: string, format: uuid, description: 'Defaults to the caller when omitted.' }
 *         action:     { type: string, example: course.publish }
 *         entityType: { type: string, example: Course }
 *         entityId:   { type: string, format: uuid }
 *         metadata:   { description: 'Free-form JSON' }
 *     AuditLogUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required. Nullable fields accept null to clear.'
 *       properties:
 *         action:     { type: string }
 *         entityType: { type: string }
 *         entityId:   { type: string, format: uuid, nullable: true }
 *         metadata:   { nullable: true }
 */

/* ------------------------------------------------------------------ *
 * Routes
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/audit-logs:
 *   get:
 *     tags: [Audit Logs]
 *     summary: List audit log entries (admin only, paginated, filterable)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *       - in: query
 *         name: actorId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: entityType
 *         schema: { type: string, example: Course }
 *       - in: query
 *         name: entityId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: action
 *         schema: { type: string, example: course.publish }
 *       - in: query
 *         name: actions
 *         description: Comma-separated list; matches any of them. Ignored when `action` is set.
 *         schema: { type: string, example: 'course.create,course.delete' }
 *       - in: query
 *         name: from
 *         description: Only entries created at/after this timestamp
 *         schema: { type: string, format: date-time }
 *       - in: query
 *         name: to
 *         description: Only entries created at/before this timestamp
 *         schema: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Paginated audit log entries, newest first
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/AuditLog' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Audit Logs]
 *     summary: Record an audit log entry (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AuditLogCreate' }
 *     responses:
 *       201:
 *         description: Audit log entry created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/AuditLog' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Actor not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', authorize('admin'), async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    res.json(await auditLogService.list(query));
  } catch (err) {
    if (err instanceof z.ZodError) {
      sendZodError(res, err);
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/audit-logs/summary:
 *   get:
 *     tags: [Audit Logs]
 *     summary: Per-action counts and latest entry per action (admin only)
 *     description: Feeds the audit dashboard. Both parts respect the optional date window.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date-time }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Summary
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 total:    { type: integer }
 *                 byAction: { type: object, additionalProperties: { type: integer } }
 *                 latest:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/AuditLog' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
// Registered before '/:id' so "summary" isn't treated as an entry id.
router.get('/summary', authorize('admin'), async (req, res, next) => {
  try {
    const query = summaryQuerySchema.parse(req.query);
    res.json(await auditLogService.summary(query));
  } catch (err) {
    if (err instanceof z.ZodError) {
      sendZodError(res, err);
      return;
    }
    next(err);
  }
});

router.post('/', authorize('admin'), validate(createSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createSchema>;
    const actorId = body.actorId ?? req.user!.id;

    if (body.actorId && !(await auditLogService.findActor(body.actorId))) {
      res.status(404).json({ error: { message: 'Actor not found' } });
      return;
    }

    const created = await auditLogService.create({ ...body, actorId });
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
      res.status(404).json({ error: { message: 'Actor not found' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/audit-logs/{id}:
 *   get:
 *     tags: [Audit Logs]
 *     summary: Get a single audit log entry (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Audit log entry
 *         content: { application/json: { schema: { $ref: '#/components/schemas/AuditLog' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Audit log entry not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   patch:
 *     tags: [Audit Logs]
 *     summary: Update an audit log entry (admin only)
 *     description: >
 *       Audit entries are normally append-only; this exists for correcting a
 *       mis-tagged entry rather than everyday use.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AuditLogUpdate' }
 *     responses:
 *       200:
 *         description: Updated audit log entry
 *         content: { application/json: { schema: { $ref: '#/components/schemas/AuditLog' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Audit log entry not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Audit Logs]
 *     summary: Delete an audit log entry (admin only)
 *     description: Hard delete — AuditLog has no `deletedAt` column.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Audit log entry deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Audit log entry not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', authorize('admin'), async (req, res, next) => {
  try {
    const entry = await auditLogService.getById(req.params.id);
    if (!entry) {
      res.status(404).json({ error: { message: 'Audit log entry not found' } });
      return;
    }
    res.json(entry);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authorize('admin'), validate(updateSchema), async (req, res, next) => {
  try {
    const existing = await auditLogService.getById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Audit log entry not found' } });
      return;
    }
    const updated = await auditLogService.update(req.params.id, req.body as z.infer<typeof updateSchema>);
    // Editing the trail is itself recorded, with the original values, so it can't happen silently.
    await auditLogService.recordAudit(req.user!.id, 'audit_log.update', 'AuditLog', existing.id, {
      changes: Object.keys(req.body),
      original: { action: existing.action, entityType: existing.entityType, entityId: existing.entityId, metadata: existing.metadata },
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authorize('admin'), async (req, res, next) => {
  try {
    const existing = await auditLogService.getById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Audit log entry not found' } });
      return;
    }
    await auditLogService.remove(req.params.id);
    // Keep a copy of what was deleted — the trail records its own tampering.
    await auditLogService.recordAudit(req.user!.id, 'audit_log.delete', 'AuditLog', existing.id, {
      original: {
        actorId: existing.actorId,
        action: existing.action,
        entityType: existing.entityType,
        entityId: existing.entityId,
        metadata: existing.metadata,
        createdAt: existing.createdAt,
      },
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;

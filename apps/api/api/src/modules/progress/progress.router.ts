import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize, canListCourseLearnerData } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as progressService from './progress.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Per-user completion tracking for content items. See `model UserProgress`
 * in prisma/schema.prisma. Persistence lives in progress.service.ts; this
 * file is routing, request validation and HTTP status mapping only.
 *
 * Two routers exported from this file, wired in app.ts:
 *   app.use('/api/content-items/:contentItemId/progress', contentItemProgressRouter)  // self mark / view / reset
 *   app.use('/api/progress', progressRouter)                                          // CRUD
 *
 * A learner may only read / mutate their own progress; manager+ may act on
 * anyone's and use the paginated list.
 */
const router = Router();
const contentItemProgressRouter = Router({ mergeParams: true });

const PRIVILEGED_ROLES = ['manager', 'admin'];
const isPrivileged = (req: Request) => PRIVILEGED_ROLES.includes(req.user!.role);

/* ------------------------------------------------------------------ *
 * Validation schemas
 * ------------------------------------------------------------------ */

const TIME_SPENT = z.number().int().min(0).max(1_000_000);

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  userId: z.string().uuid().optional(),
  contentItemId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
});

// Self "mark complete" (nested route) — the user + content item come from the token / path.
const markProgressSchema = z.object({
  timeSpentSec: TIME_SPENT.optional(),
  completedAt: z.coerce.date().optional(),
});

// Manager+ creating a progress row for another user (flat POST /api/progress).
const adminCreateSchema = z.object({
  userId: z.string().uuid(),
  contentItemId: z.string().uuid(),
  timeSpentSec: TIME_SPENT.optional(),
  completedAt: z.coerce.date().optional(),
});

const updateProgressSchema = z
  .object({
    timeSpentSec: TIME_SPENT.nullable(),
    completedAt: z.coerce.date(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

/** Load a progress row, 404 / 403 into the response if missing or not the caller's. */
const loadOwnProgressOr403 = async (req: Request, res: Response) => {
  const progress = await progressService.getById(req.params.id);
  if (!progress) {
    res.status(404).json({ error: { message: 'Progress record not found' } });
    return null;
  }
  if (!isPrivileged(req) && progress.userId !== req.user!.id) {
    res.status(403).json({ error: { message: 'You can only access your own progress' } });
    return null;
  }
  return progress;
};

/* ------------------------------------------------------------------ *
 * OpenAPI component schemas
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * components:
 *   schemas:
 *     Progress:
 *       type: object
 *       properties:
 *         id:            { type: string, format: uuid }
 *         userId:        { type: string, format: uuid }
 *         contentItemId: { type: string, format: uuid }
 *         completedAt:   { type: string, format: date-time }
 *         timeSpentSec:  { type: integer, nullable: true }
 *         contentItem:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             title:       { type: string }
 *             contentType: { type: string, example: youtube_embed }
 *             module:
 *               type: object
 *               nullable: true
 *               properties:
 *                 id:       { type: string, format: uuid }
 *                 title:    { type: string }
 *                 courseId: { type: string, format: uuid }
 *         user:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *             email:       { type: string, format: email }
 *     ProgressMark:
 *       type: object
 *       description: All fields optional. `completedAt` defaults to now() when omitted.
 *       properties:
 *         timeSpentSec: { type: integer, minimum: 0, example: 420 }
 *         completedAt:  { type: string, format: date-time }
 *     ProgressCreate:
 *       type: object
 *       required: [userId, contentItemId]
 *       description: Manager+ route — record progress for another user.
 *       properties:
 *         userId:        { type: string, format: uuid }
 *         contentItemId: { type: string, format: uuid }
 *         timeSpentSec:  { type: integer, minimum: 0 }
 *         completedAt:   { type: string, format: date-time }
 *     ProgressUpdate:
 *       type: object
 *       description: All fields optional; at least one required. `timeSpentSec` accepts null to clear.
 *       properties:
 *         timeSpentSec: { type: integer, minimum: 0, nullable: true }
 *         completedAt:  { type: string, format: date-time }
 */

/* ------------------------------------------------------------------ *
 *  Self mark / view / reset — nested under a content item
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/content-items/{contentItemId}/progress:
 *   get:
 *     tags: [Progress]
 *     summary: Get the current user's progress for a content item
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: contentItemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: The caller's progress record
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Progress' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: No progress recorded for this content item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Progress]
 *     summary: Mark a content item complete for the current user (create or refresh)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: contentItemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ProgressMark' }
 *     responses:
 *       200:
 *         description: Progress created or refreshed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Progress' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Progress]
 *     summary: Reset the current user's progress for a content item
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: contentItemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Progress reset
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: No progress recorded for this content item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
contentItemProgressRouter.get('/', async (req, res, next) => {
  try {
    const contentItemId = (req.params as { contentItemId: string }).contentItemId;
    const progress = await progressService.findByUserAndItem(req.user!.id, contentItemId);
    if (!progress) {
      res.status(404).json({ error: { message: 'No progress recorded for this content item' } });
      return;
    }
    res.json(progress);
  } catch (err) {
    next(err);
  }
});

contentItemProgressRouter.post('/', validate(markProgressSchema), async (req, res, next) => {
  try {
    const contentItemId = (req.params as { contentItemId: string }).contentItemId;
    if (!(await progressService.findContentItem(contentItemId))) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    const { record, created } = await progressService.markComplete(
      req.user!.id,
      contentItemId,
      req.body as z.infer<typeof markProgressSchema>,
    );
    res.status(created ? 201 : 200).json(record);
  } catch (err) {
    next(err);
  }
});

contentItemProgressRouter.delete('/', async (req, res, next) => {
  try {
    const contentItemId = (req.params as { contentItemId: string }).contentItemId;
    await progressService.removeByUserAndItem(req.user!.id, contentItemId);
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'No progress recorded for this content item' } });
      return;
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Progress CRUD — /api/progress
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/progress/me:
 *   get:
 *     tags: [Progress]
 *     summary: List the current user's progress records
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: The caller's progress, newest first
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Progress' }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/me', async (req, res, next) => {
  try {
    res.json(await progressService.listByUser(req.user!.id));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/progress:
 *   get:
 *     tags: [Progress]
 *     summary: List progress records (manager+, or course creator/contributor with ?courseId=)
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
 *         name: userId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: contentItemId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: courseId
 *         description: Filter to progress on content items belonging to this course
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Paginated progress records
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Progress' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (learner / orchestrator)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Progress]
 *     summary: Record progress for another user (manager+)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ProgressCreate' }
 *     responses:
 *       201:
 *         description: Progress created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Progress' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: User or content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: Progress already recorded for this user and content item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', canListCourseLearnerData, async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    res.json(await progressService.list(query));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: {
          message: 'Validation failed',
          details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
        },
      });
      return;
    }
    next(err);
  }
});

router.post('/', authorize('manager', 'admin'), validate(adminCreateSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof adminCreateSchema>;
    if (!(await progressService.findContentItem(body.contentItemId))) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    const created = await progressService.create(body);
    await recordAudit(req.user!.id, 'progress.create', 'UserProgress', created.id, {
      userId: body.userId,
      contentItemId: body.contentItemId,
    });
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        res
          .status(409)
          .json({ error: { message: 'Progress already recorded for this user and content item' } });
        return;
      }
      if (err.code === 'P2003') {
        res.status(404).json({ error: { message: 'User not found' } });
        return;
      }
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/progress/{id}:
 *   get:
 *     tags: [Progress]
 *     summary: Get a progress record (owner or manager+)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Progress record
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Progress' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the owner and not manager+
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Progress record not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   patch:
 *     tags: [Progress]
 *     summary: Update a progress record (owner or manager+)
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
 *           schema: { $ref: '#/components/schemas/ProgressUpdate' }
 *     responses:
 *       200:
 *         description: Updated progress record
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Progress' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the owner and not manager+
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Progress record not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Progress]
 *     summary: Delete a progress record (owner or manager+)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Progress record deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the owner and not manager+
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Progress record not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const progress = await loadOwnProgressOr403(req, res);
    if (progress) res.json(progress);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateProgressSchema), async (req, res, next) => {
  try {
    const progress = await loadOwnProgressOr403(req, res);
    if (!progress) return;

    const updated = await progressService.update(
      progress.id,
      req.body as z.infer<typeof updateProgressSchema>,
    );
    await recordAudit(req.user!.id, 'progress.update', 'UserProgress', progress.id, {
      userId: progress.userId,
      contentItemId: progress.contentItemId,
      changes: Object.keys(req.body),
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const progress = await loadOwnProgressOr403(req, res);
    if (!progress) return;
    await progressService.remove(progress.id);
    await recordAudit(req.user!.id, 'progress.delete', 'UserProgress', progress.id, {
      userId: progress.userId,
      contentItemId: progress.contentItemId,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export { contentItemProgressRouter };
export default router;

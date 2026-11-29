import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize, canManageBatch } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as batchesService from './batches.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Mounted at /api/batches in app.ts.
 *
 * Managers  — create, update own batches; add/remove members and courses
 * Admins    — full access including delete
 */
const router = Router();

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable(),
    startDate: z.string().datetime().nullable(),
    endDate: z.string().datetime().nullable(),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'No fields to update' });

const addMembersSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(500),
});

const addCoursesSchema = z.object({
  courseIds: z.array(z.string().uuid()).min(1).max(100),
});

const loadBatch = async (id: string, res: Response) => {
  const batch = await batchesService.getById(id);
  if (!batch) {
    res.status(404).json({ error: { message: 'Batch not found' } });
    return null;
  }
  return batch;
};

/* ------------------------------------------------------------------ *
 *  CRUD
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/batches:
 *   get:
 *     tags: [Batches]
 *     summary: List batches (manager+ see all; orchestrators see only their own)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated list of batches
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Batch' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (learner / orchestrator)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', authorize('orchestrator', 'manager', 'admin'), async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    // Orchestrators manage only what they created, so that's all they're shown.
    const ownedBy = req.user!.role === 'orchestrator' ? req.user!.id : undefined;
    res.json(await batchesService.list({ ...query, ownedBy }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: { message: 'Validation failed', details: err.errors } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/batches/{id}:
 *   get:
 *     tags: [Batches]
 *     summary: Get a batch by ID (manager+, or the orchestrator who created it)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Batch detail
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Batch' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', canManageBatch(), async (req, res, next) => {
  try {
    const batch = await loadBatch(req.params.id, res);
    if (batch) res.json(batch);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/batches:
 *   post:
 *     tags: [Batches]
 *     summary: Create a batch (orchestrator+)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/BatchCreate' }
 *     responses:
 *       201:
 *         description: Batch created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Batch' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (learner / orchestrator)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.post('/', authorize('orchestrator', 'manager', 'admin'), validate(createSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createSchema>;
    const batch = await batchesService.create({
      name: body.name,
      description: body.description,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      endDate: body.endDate ? new Date(body.endDate) : undefined,
      createdBy: req.user!.id,
    });
    await recordAudit(req.user!.id, 'batch.create', 'Batch', batch.id, { title: batch.name });
    res.status(201).json(batch);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/batches/{id}:
 *   patch:
 *     tags: [Batches]
 *     summary: Update a batch (manager+, or the orchestrator who created it)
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
 *           schema: { $ref: '#/components/schemas/BatchUpdate' }
 *     responses:
 *       200:
 *         description: Updated batch
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Batch' }
 *       400:
 *         description: Validation failed / no fields provided
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the batch creator and not admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
// allowManager: false — updating has always been admin-or-creator (the check
// used to live in the handler body); orchestrators now reach it for their own.
router.patch('/:id', canManageBatch({ allowManager: false }), validate(updateSchema), async (req, res, next) => {
  try {
    const batch = await loadBatch(req.params.id, res);
    if (!batch) return;

    const body = req.body as z.infer<typeof updateSchema>;
    const updated = await batchesService.update(req.params.id, {
      name: body.name,
      description: body.description,
      startDate: body.startDate !== undefined
        ? (body.startDate ? new Date(body.startDate) : null)
        : undefined,
      endDate: body.endDate !== undefined
        ? (body.endDate ? new Date(body.endDate) : null)
        : undefined,
    });
    await recordAudit(req.user!.id, 'batch.update', 'Batch', batch.id, {
      title: updated.name,
      changes: Object.keys(body),
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/batches/{id}:
 *   delete:
 *     tags: [Batches]
 *     summary: Delete a batch (admin, or the orchestrator who created it)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Batch deleted
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id', canManageBatch({ allowManager: false }), async (req, res, next) => {
  try {
    const batch = await loadBatch(req.params.id, res);
    if (!batch) return;
    await batchesService.remove(req.params.id);
    await recordAudit(req.user!.id, 'batch.delete', 'Batch', batch.id, { title: batch.name });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Members
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/batches/{id}/members:
 *   get:
 *     tags: [Batches]
 *     summary: List batch members (manager+, or the orchestrator who created it)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: List of batch members
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/BatchMemberItem' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Batches]
 *     summary: Add users to a batch — auto-enrolls them in all batch courses (manager+, or the orchestrator who created it)
 *     description: >
 *       Accepts an array of userIds. Users already in the batch are silently skipped.
 *       All added users are immediately enrolled in every course currently assigned to
 *       this batch. Returns the full updated member list.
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
 *           schema: { $ref: '#/components/schemas/AddMembersRequest' }
 *     responses:
 *       201:
 *         description: Members added — returns full updated member list
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/BatchMemberItem' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found / one or more users not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id/members', canManageBatch(), async (req, res, next) => {
  try {
    const batch = await loadBatch(req.params.id, res);
    if (!batch) return;
    res.json(await batchesService.listMembers(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/members',
  canManageBatch(),
  validate(addMembersSchema),
  async (req, res, next) => {
    try {
      const batch = await loadBatch(req.params.id, res);
      if (!batch) return;
      const { userIds } = req.body as z.infer<typeof addMembersSchema>;
      const members = await batchesService.addMembers(req.params.id, userIds);
      await recordAudit(req.user!.id, 'batch.members_add', 'Batch', batch.id, {
        title: batch.name,
        userIds,
        count: userIds.length,
      });
      res.status(201).json(members);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        res.status(404).json({ error: { message: 'One or more users not found' } });
        return;
      }
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/batches/{id}/members/{userId}:
 *   delete:
 *     tags: [Batches]
 *     summary: Remove a user from a batch (manager+, or the orchestrator who created it)
 *     description: Removes the user from the batch. Their course enrollments are preserved.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Member removed
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: User not found in this batch
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id/members/:userId', canManageBatch(), async (req, res, next) => {
  try {
    await batchesService.removeMember(req.params.id, req.params.userId);
    await recordAudit(req.user!.id, 'batch.member_remove', 'Batch', req.params.id, { userId: req.params.userId });
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Member not found in this batch' } });
      return;
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Courses
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/batches/{id}/courses:
 *   get:
 *     tags: [Batches]
 *     summary: List courses assigned to a batch (manager+, or the orchestrator who created it)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: List of courses assigned to this batch
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/BatchCourseItem' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Batches]
 *     summary: Assign courses to a batch — auto-enrolls all batch members (manager+, or the orchestrator who created it)
 *     description: >
 *       Accepts an array of courseIds. Courses already assigned to the batch are silently
 *       skipped. All current batch members are immediately enrolled in any newly assigned
 *       courses. Returns the full updated course list.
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
 *           schema: { $ref: '#/components/schemas/AddCoursesRequest' }
 *     responses:
 *       201:
 *         description: Courses assigned — returns full updated course list
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/BatchCourseItem' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found / one or more courses not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id/courses', canManageBatch(), async (req, res, next) => {
  try {
    const batch = await loadBatch(req.params.id, res);
    if (!batch) return;
    res.json(await batchesService.listCourses(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/courses',
  canManageBatch(),
  validate(addCoursesSchema),
  async (req, res, next) => {
    try {
      const batch = await loadBatch(req.params.id, res);
      if (!batch) return;
      const { courseIds } = req.body as z.infer<typeof addCoursesSchema>;
      const courses = await batchesService.addCourses(req.params.id, courseIds);
      await recordAudit(req.user!.id, 'batch.courses_add', 'Batch', batch.id, {
        title: batch.name,
        courseIds,
        count: courseIds.length,
      });
      res.status(201).json(courses);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        res.status(404).json({ error: { message: 'One or more courses not found' } });
        return;
      }
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/batches/{id}/courses/{courseId}:
 *   delete:
 *     tags: [Batches]
 *     summary: Remove a course from a batch (manager+, or the orchestrator who created it)
 *     description: Removes the course from the batch. Members remain enrolled in the course.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Course removed from batch
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course not found in this batch
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id/courses/:courseId', canManageBatch(), async (req, res, next) => {
  try {
    await batchesService.removeCourse(req.params.id, req.params.courseId);
    await recordAudit(req.user!.id, 'batch.course_remove', 'Batch', req.params.id, { courseId: req.params.courseId });
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Course not found in this batch' } });
      return;
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Progress / dashboard
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/batches/{id}/progress:
 *   get:
 *     tags: [Batches]
 *     summary: Get per-member progress and overdue status for a batch (manager+, or the orchestrator who created it)
 *     description: >
 *       Returns completion stats for every member across all batch courses.
 *       A member is marked overdue when the batch endDate has passed and they
 *       have not completed all courses. Access to the courses is never revoked
 *       after endDate — this endpoint is for reporting only.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Batch progress report
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/BatchProgress' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Batch not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id/progress', canManageBatch(), async (req, res, next) => {
  try {
    const progress = await batchesService.getBatchProgress(req.params.id);
    if (!progress) {
      res.status(404).json({ error: { message: 'Batch not found' } });
      return;
    }
    res.json(progress);
  } catch (err) {
    next(err);
  }
});

export default router;

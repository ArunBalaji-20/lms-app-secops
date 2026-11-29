import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma, Role } from '@prisma/client';
import { authorize } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as learningPlansService from './learning_plans.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Four routers exported from this file, wired in app.ts:
 *   app.use('/api/learning-plans', learningPlansRouter)                              // plan CRUD
 *   app.use('/api/learning-plans/:planId/items', learningPlanItemsRouter)            // courses attached to a plan
 *   app.use('/api/learning-plans/:planId/enroll', planEnrollRouter)                  // self enroll / unenroll
 *   app.use('/api/learning-plan-enrollments', learningPlanEnrollmentsRouter)         // enrollment CRUD
 *
 * LearningPlan has no CourseContributor-style co-editor concept (see lib/courseAccess.ts —
 * that's Course-specific), so editing here is simpler: the creator, or an admin. Unlike Course,
 * managers are NOT treated as editors — only as read-privileged, matching the isCourseEditor()
 * convention of reserving edit rights for admin, not manager.
 */
const router = Router();
const learningPlanItemsRouter = Router({ mergeParams: true });
const planEnrollRouter = Router({ mergeParams: true });
const enrollmentsRouter = Router();

/** Audit metadata for a plan enrollment row — names so the log reads without joins. */
const planEnrollmentAuditMeta = (e: {
  userId: string;
  learningPlanId: string;
  learningPlan: { title: string } | null;
  user: { displayName: string } | null;
}) => ({ user: e.user?.displayName, userId: e.userId, plan: e.learningPlan?.title, learningPlanId: e.learningPlanId });

const PRIVILEGED_ROLES: Role[] = ['manager', 'admin'];
const isPrivilegedRole = (role: Role) => PRIVILEGED_ROLES.includes(role);
const isPrivilegedViewer = (req: Request) => isPrivilegedRole(req.user!.role);

const canEditPlan = (user: { id: string; role: Role }, plan: { createdBy: string }): boolean =>
  user.role === 'admin' || plan.createdBy === user.id;

const canViewPlan = (
  user: { id: string; role: Role },
  plan: { createdBy: string; isPublished: boolean },
): boolean => plan.isPublished || isPrivilegedRole(user.role) || canEditPlan(user, plan);

/* ------------------------------------------------------------------ *
 * Validation schemas
 * ------------------------------------------------------------------ */

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).optional(),
});

const createPlanSchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case')
    .optional(),
  description: z.string().trim().max(5000).optional(),
  isPublished: z.boolean().optional(),
});

const updatePlanSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case'),
    description: z.string().trim().max(5000).nullable(),
    isPublished: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

const addItemSchema = z.object({
  courseId: z.string().uuid(),
  sortOrder: z.number().int().min(0).optional(),
  isRequired: z.boolean().optional(),
});

const updateItemSchema = z
  .object({
    sortOrder: z.number().int().min(0),
    isRequired: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

const reorderItemsSchema = z.object({
  itemIds: z.array(z.string().uuid()).min(1),
});

const enrollmentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  learningPlanId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
});

const adminEnrollSchema = z.object({
  userId: z.string().uuid(),
  learningPlanId: z.string().uuid(),
});

const updateEnrollmentSchema = z.object({
  completed: z.boolean(),
});

/* ------------------------------------------------------------------ *
 * Request helpers
 * ------------------------------------------------------------------ */

/** Loads a plan and gates edit access; writes the error response itself on failure. */
const loadEditablePlanOr403 = async (req: Request, res: Response) => {
  const plan = await learningPlansService.findRaw(req.params.planId ?? req.params.id);
  if (!plan) {
    res.status(404).json({ error: { message: 'Learning plan not found' } });
    return null;
  }
  if (!canEditPlan(req.user!, plan)) {
    res.status(403).json({ error: { message: 'You can only modify learning plans you created' } });
    return null;
  }
  return plan;
};

/**
 * Gate a plan before enrolling: it must exist, and a draft plan is only enrollable by its
 * creator or a manager+. Writes the response and returns false on failure.
 */
const assertEnrollable = async (req: Request, res: Response, learningPlanId: string): Promise<boolean> => {
  const plan = await learningPlansService.findRaw(learningPlanId);
  if (!plan) {
    res.status(404).json({ error: { message: 'Learning plan not found' } });
    return false;
  }
  if (!plan.isPublished && !isPrivilegedViewer(req) && plan.createdBy !== req.user!.id) {
    res.status(403).json({ error: { message: 'Learning plan is not published' } });
    return false;
  }
  return true;
};

/* ------------------------------------------------------------------ *
 * OpenAPI component schemas
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * components:
 *   schemas:
 *     LearningPlan:
 *       type: object
 *       properties:
 *         id:          { type: string, format: uuid }
 *         slug:        { type: string, example: backend-engineer-onboarding }
 *         title:       { type: string }
 *         description: { type: string, nullable: true }
 *         isPublished: { type: boolean }
 *         createdBy:   { type: string, format: uuid }
 *         createdAt:   { type: string, format: date-time }
 *         updatedAt:   { type: string, format: date-time }
 *         creator:
 *           type: object
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *             email:       { type: string, format: email }
 *         _count:
 *           type: object
 *           properties:
 *             items:       { type: integer }
 *             enrollments: { type: integer }
 *     LearningPlanDetail:
 *       allOf:
 *         - $ref: '#/components/schemas/LearningPlan'
 *         - type: object
 *           properties:
 *             items:
 *               type: array
 *               items: { $ref: '#/components/schemas/LearningPlanItem' }
 *     LearningPlanCreate:
 *       type: object
 *       required: [title]
 *       properties:
 *         title:       { type: string, example: 'Backend Engineer Onboarding' }
 *         slug:        { type: string, description: 'kebab-case; derived from title when omitted' }
 *         description: { type: string }
 *         isPublished: { type: boolean, default: false }
 *     LearningPlanUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required. `description` accepts null to clear.'
 *       properties:
 *         title:       { type: string }
 *         slug:        { type: string }
 *         description: { type: string, nullable: true }
 *         isPublished: { type: boolean }
 *     LearningPlanItem:
 *       type: object
 *       properties:
 *         id:             { type: string, format: uuid }
 *         learningPlanId: { type: string, format: uuid }
 *         courseId:       { type: string, format: uuid }
 *         sortOrder:      { type: integer, example: 0 }
 *         isRequired:     { type: boolean }
 *         course:
 *           type: object
 *           properties:
 *             id:          { type: string, format: uuid }
 *             slug:        { type: string }
 *             title:       { type: string }
 *             difficulty:  { type: string, enum: [beginner, intermediate, advanced] }
 *             isPublished: { type: boolean }
 *     LearningPlanItemCreate:
 *       type: object
 *       required: [courseId]
 *       properties:
 *         courseId:   { type: string, format: uuid }
 *         sortOrder:  { type: integer, description: 'Defaults to the end of the plan when omitted.' }
 *         isRequired: { type: boolean, default: true }
 *     LearningPlanItemUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required.'
 *       properties:
 *         sortOrder:  { type: integer }
 *         isRequired: { type: boolean }
 *     LearningPlanItemReorder:
 *       type: object
 *       required: [itemIds]
 *       properties:
 *         itemIds:
 *           type: array
 *           items: { type: string, format: uuid }
 *           description: 'LearningPlanItem ids in the desired order; sortOrder is set to the array index.'
 *     LearningPlanEnrollment:
 *       type: object
 *       properties:
 *         id:             { type: string, format: uuid }
 *         userId:         { type: string, format: uuid }
 *         learningPlanId: { type: string, format: uuid }
 *         enrolledAt:     { type: string, format: date-time }
 *         completedAt:    { type: string, format: date-time, nullable: true }
 *         learningPlan:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             slug:        { type: string }
 *             title:       { type: string }
 *             isPublished: { type: boolean }
 *         user:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *             email:       { type: string, format: email }
 *     LearningPlanEnrollmentCreate:
 *       type: object
 *       required: [userId, learningPlanId]
 *       description: Manager+ route — enroll another user. Learners self-enroll via POST /api/learning-plans/{planId}/enroll.
 *       properties:
 *         userId:         { type: string, format: uuid }
 *         learningPlanId: { type: string, format: uuid }
 *     LearningPlanEnrollmentUpdate:
 *       type: object
 *       required: [completed]
 *       properties:
 *         completed:
 *           type: boolean
 *           description: true stamps completedAt=now(), false clears it.
 */

/* ------------------------------------------------------------------ *
 *  Learning plan CRUD — /api/learning-plans
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/learning-plans:
 *   get:
 *     tags: [Learning Plans]
 *     summary: List learning plans (paginated, filterable)
 *     description: >
 *       Managers and admins see all non-deleted plans. Everyone else sees the published catalog
 *       plus any plan they created.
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
 *         name: search
 *         description: Case-insensitive match on title / description
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated list of learning plans
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data: { type: array, items: { $ref: '#/components/schemas/LearningPlan' } }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    const { id, role } = req.user!;
    const visibleTo = role === 'manager' || role === 'admin' ? null : id;
    res.json(await learningPlansService.list({ ...query, visibleTo }));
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

/**
 * @openapi
 * /api/learning-plans/{slug}:
 *   get:
 *     tags: [Learning Plans]
 *     summary: Get a learning plan by slug, with its courses in order
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Learning plan detail
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanDetail' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Plan is unpublished and the caller is not its creator, a manager, or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const plan = await learningPlansService.getBySlug(req.params.slug);
    if (!plan) {
      res.status(404).json({ error: { message: 'Learning plan not found' } });
      return;
    }
    if (!canViewPlan(req.user!, plan)) {
      res.status(403).json({ error: { message: 'Learning plan is not published' } });
      return;
    }
    res.json(plan);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans:
 *   post:
 *     tags: [Learning Plans]
 *     summary: Create a learning plan (orchestrator+)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LearningPlanCreate' }
 *     responses:
 *       201:
 *         description: Created learning plan
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlan' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (learner)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: A learning plan with that slug already exists
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.post('/', authorize('orchestrator', 'admin'), validate(createPlanSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createPlanSchema>;
    const slug = body.slug ?? slugify(body.title);
    const plan = await learningPlansService.create({ ...body, slug }, req.user!.id);
    await recordAudit(req.user!.id, 'learning_plan.create', 'LearningPlan', plan.id, { title: plan.title, slug: plan.slug });
    res.status(201).json(plan);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'A learning plan with that slug already exists' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans/{id}:
 *   patch:
 *     tags: [Learning Plans]
 *     summary: Update a learning plan (creator or admin)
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
 *           schema: { $ref: '#/components/schemas/LearningPlanUpdate' }
 *     responses:
 *       200:
 *         description: Updated learning plan
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlan' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the creator and not an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: A learning plan with that slug already exists
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/:id', validate(updatePlanSchema), async (req, res, next) => {
  try {
    if (!(await loadEditablePlanOr403(req, res))) return;
    const plan = await learningPlansService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'learning_plan.update', 'LearningPlan', plan.id, {
      title: plan.title,
      slug: plan.slug,
      changes: Object.keys(req.body),
    });
    res.json(plan);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'A learning plan with that slug already exists' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans/{id}:
 *   delete:
 *     tags: [Learning Plans]
 *     summary: Soft-delete a learning plan (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Learning plan soft-deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role (not admin)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id', authorize('admin'), async (req, res, next) => {
  try {
    const existing = await learningPlansService.findRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Learning plan not found' } });
      return;
    }
    await learningPlansService.softDelete(req.params.id);
    await recordAudit(req.user!.id, 'learning_plan.delete', 'LearningPlan', existing.id, {
      title: existing.title,
      slug: existing.slug,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Plan items — /api/learning-plans/{planId}/items
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/learning-plans/{planId}/items:
 *   get:
 *     tags: [Learning Plans]
 *     summary: List the courses attached to a learning plan (ordered by sortOrder)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Ordered list of plan items
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/LearningPlanItem' }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Plan is unpublished and the caller is not its creator, a manager, or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
learningPlanItemsRouter.get('/', async (req, res, next) => {
  try {
    const planId = (req.params as { planId: string }).planId;
    const plan = await learningPlansService.findRaw(planId);
    if (!plan) {
      res.status(404).json({ error: { message: 'Learning plan not found' } });
      return;
    }
    if (!canViewPlan(req.user!, plan)) {
      res.status(403).json({ error: { message: 'Learning plan is not published' } });
      return;
    }
    res.json(await learningPlansService.listItems(planId));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans/{planId}/items:
 *   post:
 *     tags: [Learning Plans]
 *     summary: Add a course to a learning plan (creator or admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LearningPlanItemCreate' }
 *     responses:
 *       201:
 *         description: Added item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanItem' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the plan's creator and not an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan or course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: That course is already in this plan
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
learningPlanItemsRouter.post('/', validate(addItemSchema), async (req, res, next) => {
  try {
    const plan = await loadEditablePlanOr403(req, res);
    if (!plan) return;

    const body = req.body as z.infer<typeof addItemSchema>;
    const course = await learningPlansService.findCourseRaw(body.courseId);
    if (!course) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }

    const item = await learningPlansService.addItem({ ...body, learningPlanId: plan.id });
    await recordAudit(req.user!.id, 'learning_plan.item_add', 'LearningPlan', plan.id, {
      title: plan.title,
      courseId: body.courseId,
    });
    res.status(201).json(item);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'That course is already in this plan' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans/{planId}/items/reorder:
 *   patch:
 *     tags: [Learning Plans]
 *     summary: Reorder a plan's courses (creator or admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LearningPlanItemReorder' }
 *     responses:
 *       200:
 *         description: The plan's items in their new order
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/LearningPlanItem' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the plan's creator and not an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
learningPlanItemsRouter.patch('/reorder', validate(reorderItemsSchema), async (req, res, next) => {
  try {
    const plan = await loadEditablePlanOr403(req, res);
    if (!plan) return;

    await learningPlansService.reorderItems(plan.id, (req.body as z.infer<typeof reorderItemsSchema>).itemIds);
    await recordAudit(req.user!.id, 'learning_plan.reorder', 'LearningPlan', plan.id, { title: plan.title });
    res.json(await learningPlansService.listItems(plan.id));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plans/{planId}/items/{itemId}:
 *   patch:
 *     tags: [Learning Plans]
 *     summary: Update a plan item (creator or admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LearningPlanItemUpdate' }
 *     responses:
 *       200:
 *         description: Updated item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanItem' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the plan's creator and not an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan or item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Learning Plans]
 *     summary: Remove a course from a learning plan (creator or admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Item removed
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the plan's creator and not an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan or item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
learningPlanItemsRouter.patch('/:itemId', validate(updateItemSchema), async (req, res, next) => {
  try {
    const plan = await loadEditablePlanOr403(req, res);
    if (!plan) return;

    const item = await learningPlansService.findItemRaw(req.params.itemId);
    if (!item || item.learningPlanId !== plan.id) {
      res.status(404).json({ error: { message: 'Item not found' } });
      return;
    }
    const updated = await learningPlansService.updateItem(item.id, req.body);
    await recordAudit(req.user!.id, 'learning_plan.item_update', 'LearningPlan', plan.id, {
      title: plan.title,
      courseId: item.courseId,
      changes: Object.keys(req.body),
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

learningPlanItemsRouter.delete('/:itemId', async (req, res, next) => {
  try {
    const plan = await loadEditablePlanOr403(req, res);
    if (!plan) return;

    const item = await learningPlansService.findItemRaw(req.params.itemId);
    if (!item || item.learningPlanId !== plan.id) {
      res.status(404).json({ error: { message: 'Item not found' } });
      return;
    }
    await learningPlansService.removeItem(item.id);
    await recordAudit(req.user!.id, 'learning_plan.item_remove', 'LearningPlan', plan.id, {
      title: plan.title,
      courseId: item.courseId,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Self enroll / unenroll — nested under a plan
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/learning-plans/{planId}/enroll:
 *   get:
 *     tags: [Learning Plans]
 *     summary: Get the current user's enrollment for this plan
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: The caller's enrollment
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanEnrollment' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Not enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Learning Plans]
 *     summary: Enroll the current user in a plan (self-service)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       201:
 *         description: Enrollment created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanEnrollment' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Plan is not published
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: Already enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Learning Plans]
 *     summary: Unenroll the current user from a plan (self-service)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: planId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Unenrolled
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Not enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
planEnrollRouter.get('/', async (req, res, next) => {
  try {
    const planId = (req.params as { planId: string }).planId;
    const enrollment = await learningPlansService.findEnrollmentByUserAndPlan(req.user!.id, planId);
    if (!enrollment) {
      res.status(404).json({ error: { message: 'Not enrolled in this learning plan' } });
      return;
    }
    res.json(enrollment);
  } catch (err) {
    next(err);
  }
});

planEnrollRouter.post('/', async (req, res, next) => {
  try {
    const planId = (req.params as { planId: string }).planId;
    if (!(await assertEnrollable(req, res, planId))) return;
    const enrollment = await learningPlansService.createEnrollment(req.user!.id, planId);
    await recordAudit(
      req.user!.id,
      'plan_enrollment.create',
      'LearningPlanEnrollment',
      enrollment.id,
      planEnrollmentAuditMeta(enrollment),
    );
    res.status(201).json(enrollment);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'Already enrolled in this learning plan' } });
      return;
    }
    next(err);
  }
});

planEnrollRouter.delete('/', async (req, res, next) => {
  try {
    const planId = (req.params as { planId: string }).planId;
    const existing = await learningPlansService.findEnrollmentByUserAndPlan(req.user!.id, planId);
    await learningPlansService.removeEnrollmentByUserAndPlan(req.user!.id, planId);
    if (existing) {
      await recordAudit(
        req.user!.id,
        'plan_enrollment.delete',
        'LearningPlanEnrollment',
        existing.id,
        planEnrollmentAuditMeta(existing),
      );
    }
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Not enrolled in this learning plan' } });
      return;
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Enrollment CRUD — /api/learning-plan-enrollments
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/learning-plan-enrollments/me:
 *   get:
 *     tags: [Learning Plans]
 *     summary: List the current user's learning plan enrollments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: The caller's enrollments, newest first
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/LearningPlanEnrollment' }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
enrollmentsRouter.get('/me', async (req, res, next) => {
  try {
    res.json(await learningPlansService.listEnrollmentsByUser(req.user!.id));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/learning-plan-enrollments:
 *   get:
 *     tags: [Learning Plans]
 *     summary: List learning plan enrollments (manager+, paginated, filterable)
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
 *         name: learningPlanId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: userId
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Paginated enrollments
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data: { type: array, items: { $ref: '#/components/schemas/LearningPlanEnrollment' } }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Insufficient role
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Learning Plans]
 *     summary: Enroll another user in a plan (manager+)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LearningPlanEnrollmentCreate' }
 *     responses:
 *       201:
 *         description: Enrollment created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanEnrollment' } } }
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
 *         description: Learning plan not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: User already enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
enrollmentsRouter.get('/', authorize('manager', 'admin'), async (req, res, next) => {
  try {
    const query = enrollmentListQuerySchema.parse(req.query);
    res.json(await learningPlansService.listEnrollments(query));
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

enrollmentsRouter.post('/', authorize('manager', 'admin'), validate(adminEnrollSchema), async (req, res, next) => {
  try {
    const { userId, learningPlanId } = req.body as z.infer<typeof adminEnrollSchema>;
    const plan = await learningPlansService.findRaw(learningPlanId);
    if (!plan) {
      res.status(404).json({ error: { message: 'Learning plan not found' } });
      return;
    }
    const enrollment = await learningPlansService.createEnrollment(userId, learningPlanId);
    await recordAudit(
      req.user!.id,
      'plan_enrollment.create',
      'LearningPlanEnrollment',
      enrollment.id,
      planEnrollmentAuditMeta(enrollment),
    );
    res.status(201).json(enrollment);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        res.status(409).json({ error: { message: 'User is already enrolled in this learning plan' } });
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
 * /api/learning-plan-enrollments/{id}:
 *   get:
 *     tags: [Learning Plans]
 *     summary: Get a learning plan enrollment (owner or manager+)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Enrollment
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanEnrollment' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the owner and not manager+
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Enrollment not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   patch:
 *     tags: [Learning Plans]
 *     summary: Mark a learning plan enrollment complete / incomplete (owner or manager+)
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
 *           schema: { $ref: '#/components/schemas/LearningPlanEnrollmentUpdate' }
 *     responses:
 *       200:
 *         description: Updated enrollment
 *         content: { application/json: { schema: { $ref: '#/components/schemas/LearningPlanEnrollment' } } }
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
 *         description: Enrollment not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Learning Plans]
 *     summary: Delete a learning plan enrollment (owner or manager+)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Enrollment deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the owner and not manager+
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Enrollment not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
const loadOwnEnrollmentOr403 = async (req: Request, res: Response) => {
  const enrollment = await learningPlansService.getEnrollmentById(req.params.id);
  if (!enrollment) {
    res.status(404).json({ error: { message: 'Enrollment not found' } });
    return null;
  }
  if (!isPrivilegedViewer(req) && enrollment.userId !== req.user!.id) {
    res.status(403).json({ error: { message: 'You can only access your own enrollments' } });
    return null;
  }
  return enrollment;
};

enrollmentsRouter.get('/:id', async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (enrollment) res.json(enrollment);
  } catch (err) {
    next(err);
  }
});

enrollmentsRouter.patch('/:id', validate(updateEnrollmentSchema), async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (!enrollment) return;
    const { completed } = req.body as z.infer<typeof updateEnrollmentSchema>;
    const updated = await learningPlansService.setEnrollmentCompleted(enrollment.id, completed);
    await recordAudit(
      req.user!.id,
      completed ? 'plan_enrollment.complete' : 'plan_enrollment.reopen',
      'LearningPlanEnrollment',
      enrollment.id,
      planEnrollmentAuditMeta(enrollment),
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

enrollmentsRouter.delete('/:id', async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (!enrollment) return;
    await learningPlansService.removeEnrollment(enrollment.id);
    await recordAudit(
      req.user!.id,
      'plan_enrollment.delete',
      'LearningPlanEnrollment',
      enrollment.id,
      planEnrollmentAuditMeta(enrollment),
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export { learningPlanItemsRouter, planEnrollRouter, enrollmentsRouter as learningPlanEnrollmentsRouter };
export default router;

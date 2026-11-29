import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { canDeleteCourseContent, canEditCourse, canViewCourseOrEnrolled, COURSE_PUBLISHED_ERROR } from '../../lib/courseAccess.js';
import { validate } from '../../middleware/validate.js';
import * as modulesService from './modules.service.js';
import { schedulePublish } from '../courses/courses.confluence.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Mounted twice in app.ts:
 *   app.use('/api/modules', modulesRouter)
 *   app.use('/api/courses/:courseId/modules', modulesRouter)   // mergeParams -> req.params.courseId
 *
 * So every route is reachable both flat (`/api/modules/:id`) and nested
 * (`/api/courses/:courseId/modules/:id`).
 */
const router = Router({ mergeParams: true });

const createSchema = z.object({
  courseId: z.string().uuid().optional(), // required only when not in the path
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable(),
    sortOrder: z.number().int().min(0),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

const reorderSchema = z.object({
  courseId: z.string().uuid().optional(),
  moduleIds: z.array(z.string().uuid()).min(1),
});

const resolveCourseId = (req: Request): string | undefined =>
  (req.params as { courseId?: string }).courseId ??
  (req.body?.courseId as string | undefined) ??
  (req.query.courseId as string | undefined);

/**
 * Verify the course exists and the caller may mutate its modules
 * (admin, the course creator, or a listed contributor). Writes the error
 * response itself and returns false when access is denied.
 */
const assertCourseAccess = async (
  req: Request,
  res: Response,
  courseId: string,
  mode: 'edit' | 'delete' = 'edit',
): Promise<boolean> => {
  const course = await modulesService.findCourse(courseId);
  if (!course) {
    res.status(404).json({ error: { message: 'Course not found' } });
    return false;
  }
  // Contributors can edit a course's modules but only the creator or an admin can delete them.
  if (mode === 'delete' && !canDeleteCourseContent(req.user!, course)) {
    res.status(403).json({ error: { message: 'Only the course creator or an admin can delete modules' } });
    return false;
  }
  if (!canEditCourse(req.user!, course)) {
    res.status(403).json({
      error: { message: 'You can only modify modules of courses you created or contribute to' },
    });
    return false;
  }
  if (course.isPublished) {
    res.status(409).json({ error: COURSE_PUBLISHED_ERROR });
    return false;
  }
  return true;
};

/**
 * @openapi
 * components:
 *   schemas:
 *     Module:
 *       type: object
 *       properties:
 *         id:          { type: string, format: uuid }
 *         courseId:    { type: string, format: uuid }
 *         title:       { type: string }
 *         description: { type: string, nullable: true }
 *         sortOrder:   { type: integer, example: 0 }
 *         createdAt:   { type: string, format: date-time }
 *         updatedAt:   { type: string, format: date-time }
 *         _count:
 *           type: object
 *           properties:
 *             contentItems: { type: integer }
 *     ModuleDetail:
 *       allOf:
 *         - $ref: '#/components/schemas/Module'
 *         - type: object
 *           properties:
 *             contentItems:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:              { type: string, format: uuid }
 *                   title:           { type: string }
 *                   contentType:     { type: string, example: youtube_embed }
 *                   url:             { type: string, nullable: true }
 *                   s3Key:           { type: string, nullable: true }
 *                   durationMinutes: { type: integer, nullable: true }
 *                   sortOrder:       { type: integer }
 *                   isRequired:      { type: boolean }
 *     ModuleCreate:
 *       type: object
 *       required: [title]
 *       properties:
 *         courseId:    { type: string, format: uuid, description: 'Required only on the flat POST /api/modules route; taken from the path when nested.' }
 *         title:       { type: string, example: 'Container Fundamentals' }
 *         description: { type: string }
 *         sortOrder:   { type: integer, description: 'Defaults to the end of the list when omitted.' }
 *     ModuleUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required. `description` accepts null to clear.'
 *       properties:
 *         title:       { type: string }
 *         description: { type: string, nullable: true }
 *         sortOrder:   { type: integer }
 *     ModuleReorder:
 *       type: object
 *       required: [moduleIds]
 *       properties:
 *         courseId:  { type: string, format: uuid, description: 'Required only on the flat route; taken from the path when nested.' }
 *         moduleIds:
 *           type: array
 *           items: { type: string, format: uuid }
 *           description: 'Module ids in the desired order; sortOrder is set to the array index.'
 */

/**
 * @openapi
 * /api/courses/{courseId}/modules:
 *   get:
 *     tags: [Modules]
 *     summary: List the modules of a course (ordered by sortOrder)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Ordered list of modules
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Module' }
 *       400:
 *         description: courseId missing (flat route called without ?courseId=)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Course is unpublished and the caller is not its creator, a contributor, a manager or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', async (req, res, next) => {
  try {
    const courseId = resolveCourseId(req);
    if (!courseId) {
      res.status(400).json({ error: { message: 'courseId is required' } });
      return;
    }
    const course = await modulesService.findCourse(courseId);
    if (!course) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }
    if (!(await canViewCourseOrEnrolled(req.user!, course))) {
      res.status(403).json({ error: { message: 'Course is not published' } });
      return;
    }
    res.json(await modulesService.listByCourse(courseId));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/courses/{courseId}/modules:
 *   post:
 *     tags: [Modules]
 *     summary: Add a module to a course (course creator, contributor, or admin)
 *     description: >
 *       Also available flat as `POST /api/modules` with `courseId` in the body.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ModuleCreate' }
 *     responses:
 *       201:
 *         description: Created module
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Module' } } }
 *       400:
 *         description: Validation failed / courseId missing
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator, a contributor, or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.post('/', validate(createSchema), async (req, res, next) => {
  try {
    const courseId = resolveCourseId(req);
    if (!courseId) {
      res.status(400).json({ error: { message: 'courseId is required (path or body)' } });
      return;
    }
    if (!(await assertCourseAccess(req, res, courseId))) return;

    const body = req.body as z.infer<typeof createSchema>;
    const created = await modulesService.create({
      courseId,
      title: body.title,
      description: body.description,
      sortOrder: body.sortOrder,
    });
    await recordAudit(req.user!.id, 'module.create', 'Module', created.id, { title: created.title, courseId });
    res.status(201).json(created);
    schedulePublish(courseId, req.user!.displayName); // refresh the course's Confluence outline
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/courses/{courseId}/modules/reorder:
 *   patch:
 *     tags: [Modules]
 *     summary: Reorder a course's modules (course creator, contributor, or admin)
 *     description: >
 *       Also available flat as `PATCH /api/modules/reorder` with `courseId` in the body.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ModuleReorder' }
 *     responses:
 *       200:
 *         description: The course's modules in their new order
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Module' }
 *       400:
 *         description: Validation failed / courseId missing
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator, a contributor, or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/reorder', validate(reorderSchema), async (req, res, next) => {
  try {
    const courseId = resolveCourseId(req);
    if (!courseId) {
      res.status(400).json({ error: { message: 'courseId is required (path or body)' } });
      return;
    }
    if (!(await assertCourseAccess(req, res, courseId))) return;

    await modulesService.reorder(courseId, (req.body as z.infer<typeof reorderSchema>).moduleIds);
    await recordAudit(req.user!.id, 'module.reorder', 'Course', courseId, { courseId });
    res.json(await modulesService.listByCourse(courseId));
    schedulePublish(courseId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/modules/{id}:
 *   get:
 *     tags: [Modules]
 *     summary: Get a module with its content items
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Module detail
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ModuleDetail' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Course is unpublished and the caller is not its creator, a contributor, a manager or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Module not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const found = await modulesService.getById(req.params.id);
    if (!found) {
      res.status(404).json({ error: { message: 'Module not found' } });
      return;
    }
    const course = await modulesService.findCourse(found.courseId);
    if (!course) {
      // owning course soft-deleted out from under the module
      res.status(404).json({ error: { message: 'Module not found' } });
      return;
    }
    if (!(await canViewCourseOrEnrolled(req.user!, course))) {
      res.status(403).json({ error: { message: 'Course is not published' } });
      return;
    }
    res.json(found);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/modules/{id}:
 *   patch:
 *     tags: [Modules]
 *     summary: Update a module (course creator, contributor, or admin)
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
 *           schema: { $ref: '#/components/schemas/ModuleUpdate' }
 *     responses:
 *       200:
 *         description: Updated module
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Module' } } }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator, a contributor, or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Module not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/:id', validate(updateSchema), async (req, res, next) => {
  try {
    const existing = await modulesService.findRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Module not found' } });
      return;
    }
    if (!(await assertCourseAccess(req, res, existing.courseId))) return;

    const updated = await modulesService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'module.update', 'Module', existing.id, {
      title: updated.title,
      courseId: existing.courseId,
      changes: Object.keys(req.body),
    });
    res.json(updated);
    schedulePublish(existing.courseId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/modules/{id}:
 *   delete:
 *     tags: [Modules]
 *     summary: Soft-delete a module (course creator or admin — not contributors)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Module soft-deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Module not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await modulesService.findRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Module not found' } });
      return;
    }
    if (!(await assertCourseAccess(req, res, existing.courseId, 'delete'))) return;

    await modulesService.softDelete(req.params.id);
    await recordAudit(req.user!.id, 'module.delete', 'Module', existing.id, {
      title: existing.title,
      courseId: existing.courseId,
    });
    res.status(204).send();
    schedulePublish(existing.courseId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

export default router;

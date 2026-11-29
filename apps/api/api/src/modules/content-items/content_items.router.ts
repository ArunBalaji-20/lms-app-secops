import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { canDeleteCourseContent, canEditCourse, canViewCourseOrEnrolled, COURSE_PUBLISHED_ERROR } from '../../lib/courseAccess.js';
import { validate } from '../../middleware/validate.js';
import { SUBMISSION_TYPES } from '../../lib/submissionTypes.js';
import * as contentItemsService from './content_items.service.js';
import { schedulePublishForModule } from '../courses/courses.confluence.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Content items are the leaf learning units inside a module (a video, a reading,
 * an assignment, …). See `model ContentItem` in prisma/schema.prisma.
 *
 * Mounted twice in app.ts:
 *   app.use('/api/content-items', contentItemsRouter)
 *   app.use('/api/modules/:moduleId/content-items', contentItemsRouter)  // mergeParams -> req.params.moduleId
 *
 * Reads: any authenticated user (the global `authenticate` middleware in app.ts).
 * Writes: the creator of the owning course, any of its contributors, or an admin
 * — role is not consulted.
 */
const router = Router({ mergeParams: true });

/* ------------------------------------------------------------------ *
 * Validation schemas
 * ------------------------------------------------------------------ */

const jsonBlob = z.any();

const createSchema = z.object({
  moduleId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(50),
  url: z.string().trim().url().max(2000).optional(),
  s3Key: z.string().trim().min(1).max(1024).optional(),
  durationMinutes: z.number().int().min(0).max(100000).optional(),
  sortOrder: z.number().int().min(0).optional(),
  isRequired: z.boolean().optional(),
  summary: z.string().trim().max(5000).optional(),
  keyIdeas: jsonBlob.optional(),
  body: z.string().max(100000).optional(),
  topicAtAGlance: jsonBlob.optional(),
  requiresSubmission: z.boolean().optional(),
  allowedSubmissionTypes: z.array(z.enum(SUBMISSION_TYPES)).max(SUBMISSION_TYPES.length).optional(),
  submissionInstructions: z.string().trim().max(5000).optional(),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    contentType: z.string().trim().min(1).max(50),
    url: z.string().trim().url().max(2000).nullable(),
    s3Key: z.string().trim().min(1).max(1024).nullable(),
    durationMinutes: z.number().int().min(0).max(100000).nullable(),
    sortOrder: z.number().int().min(0),
    isRequired: z.boolean(),
    summary: z.string().trim().max(5000).nullable(),
    keyIdeas: jsonBlob.nullable(),
    body: z.string().max(100000).nullable(),
    topicAtAGlance: jsonBlob.nullable(),
    requiresSubmission: z.boolean(),
    allowedSubmissionTypes: z.array(z.enum(SUBMISSION_TYPES)).max(SUBMISSION_TYPES.length).nullable(),
    submissionInstructions: z.string().trim().max(5000).nullable(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

/* ------------------------------------------------------------------ *
 * Request helpers
 * ------------------------------------------------------------------ */

const resolveModuleId = (req: Request): string | undefined =>
  (req.params as { moduleId?: string }).moduleId ??
  (req.body?.moduleId as string | undefined) ??
  (req.query.moduleId as string | undefined);

const assertModuleAccess = async (
  req: Request,
  res: Response,
  moduleId: string,
  mode: 'edit' | 'delete' = 'edit',
): Promise<boolean> => {
  const mod = await contentItemsService.findModuleWithCourse(moduleId);
  if (!mod || mod.course.deletedAt) {
    res.status(404).json({ error: { message: 'Module not found' } });
    return false;
  }
  // Contributors can edit content items but only the creator or an admin can delete them.
  if (mode === 'delete' && !canDeleteCourseContent(req.user!, mod.course)) {
    res.status(403).json({ error: { message: 'Only the course creator or an admin can delete content items' } });
    return false;
  }
  if (!canEditCourse(req.user!, mod.course)) {
    res.status(403).json({
      error: { message: 'You can only modify content items of courses you created or contribute to' },
    });
    return false;
  }
  if (mod.course.isPublished) {
    res.status(409).json({ error: COURSE_PUBLISHED_ERROR });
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
 *     ContentItem:
 *       type: object
 *       properties:
 *         id:                     { type: string, format: uuid }
 *         moduleId:               { type: string, format: uuid }
 *         title:                  { type: string }
 *         contentType:            { type: string, example: youtube_embed }
 *         url:                    { type: string, nullable: true }
 *         s3Key:                  { type: string, nullable: true, description: 'S3 object key for uploaded content' }
 *         durationMinutes:        { type: integer, nullable: true }
 *         sortOrder:              { type: integer, example: 0 }
 *         isRequired:             { type: boolean }
 *         summary:                { type: string, nullable: true }
 *         keyIdeas:               { nullable: true, description: 'Free-form JSON (e.g. array of bullet strings)' }
 *         body:                   { type: string, nullable: true, description: 'Long-form markdown body' }
 *         topicAtAGlance:         { nullable: true, description: 'Free-form JSON' }
 *         requiresSubmission:     { type: boolean }
 *         allowedSubmissionTypes: { type: array, nullable: true, items: { type: string, enum: [link, text, gitlab_url, file_upload] }, example: [link, text] }
 *         submissionInstructions: { type: string, nullable: true }
 *         createdAt:              { type: string, format: date-time }
 *         updatedAt:              { type: string, format: date-time }
 *     ContentItemDetail:
 *       allOf:
 *         - $ref: '#/components/schemas/ContentItem'
 *         - type: object
 *           properties:
 *             resources:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:              { type: string, format: uuid }
 *                   resourceType:    { type: string }
 *                   title:           { type: string }
 *                   url:             { type: string }
 *                   author:          { type: string, nullable: true }
 *                   sourceLabel:     { type: string, nullable: true }
 *                   durationMinutes: { type: integer, nullable: true }
 *                   sortOrder:       { type: integer }
 *     ContentItemCreate:
 *       type: object
 *       required: [title, contentType]
 *       properties:
 *         moduleId:               { type: string, format: uuid, description: 'Required only on the flat POST /api/content-items route; taken from the path when nested.' }
 *         title:                  { type: string, example: 'What is a Container?' }
 *         contentType:            { type: string, example: youtube_embed }
 *         url:                    { type: string }
 *         s3Key:                  { type: string }
 *         durationMinutes:        { type: integer, example: 12 }
 *         sortOrder:              { type: integer, description: 'Defaults to the end of the module when omitted.' }
 *         isRequired:             { type: boolean, default: true }
 *         summary:                { type: string }
 *         keyIdeas:               { description: 'Free-form JSON' }
 *         body:                   { type: string }
 *         topicAtAGlance:         { description: 'Free-form JSON' }
 *         requiresSubmission:     { type: boolean, default: false }
 *         allowedSubmissionTypes: { type: array, items: { type: string, enum: [link, text, gitlab_url, file_upload] } }
 *         submissionInstructions: { type: string }
 *     ContentItemUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required. Nullable fields accept null to clear.'
 *       properties:
 *         title:                  { type: string }
 *         contentType:            { type: string }
 *         url:                    { type: string, nullable: true }
 *         s3Key:                  { type: string, nullable: true }
 *         durationMinutes:        { type: integer, nullable: true }
 *         sortOrder:              { type: integer }
 *         isRequired:             { type: boolean }
 *         summary:                { type: string, nullable: true }
 *         keyIdeas:               { nullable: true }
 *         body:                   { type: string, nullable: true }
 *         topicAtAGlance:         { nullable: true }
 *         requiresSubmission:     { type: boolean }
 *         allowedSubmissionTypes: { type: array, nullable: true, items: { type: string, enum: [link, text, gitlab_url, file_upload] } }
 *         submissionInstructions: { type: string, nullable: true }
 */

/* ------------------------------------------------------------------ *
 * Routes
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/modules/{moduleId}/content-items:
 *   get:
 *     tags: [Content Items]
 *     summary: List the content items of a module (ordered by sortOrder)
 *     description: >
 *       Also available flat as `GET /api/content-items?moduleId=...`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: moduleId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Ordered list of content items
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/ContentItem' }
 *       400:
 *         description: moduleId missing
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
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
router.get('/', async (req, res, next) => {
  try {
    const moduleId = resolveModuleId(req);
    if (!moduleId) {
      res.status(400).json({ error: { message: 'moduleId is required (path or ?moduleId=)' } });
      return;
    }
    const mod = await contentItemsService.findModuleWithCourse(moduleId);
    if (!mod || mod.course.deletedAt) {
      res.status(404).json({ error: { message: 'Module not found' } });
      return;
    }
    if (!(await canViewCourseOrEnrolled(req.user!, mod.course))) {
      res.status(403).json({ error: { message: 'Course is not published' } });
      return;
    }
    res.json(await contentItemsService.list(moduleId));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/modules/{moduleId}/content-items:
 *   post:
 *     tags: [Content Items]
 *     summary: Add a content item to a module (course creator, contributor, or admin)
 *     description: >
 *       Also available flat as `POST /api/content-items` with `moduleId` in the body.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: moduleId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ContentItemCreate' }
 *     responses:
 *       201:
 *         description: Created content item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ContentItem' } } }
 *       400:
 *         description: Validation failed / moduleId missing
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
router.post('/', validate(createSchema), async (req, res, next) => {
  try {
    const moduleId = resolveModuleId(req);
    if (!moduleId) {
      res.status(400).json({ error: { message: 'moduleId is required (path or body)' } });
      return;
    }
    if (!(await assertModuleAccess(req, res, moduleId))) return;

    const body = req.body as z.infer<typeof createSchema>;
    const created = await contentItemsService.create({ ...body, moduleId });
    await recordAudit(req.user!.id, 'content_item.create', 'ContentItem', created.id, {
      title: created.title,
      contentType: created.contentType,
      moduleId,
    });
    res.status(201).json(created);
    void schedulePublishForModule(moduleId, req.user!.displayName); // refresh the course's Confluence outline
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/content-items/{id}:
 *   get:
 *     tags: [Content Items]
 *     summary: Get a single content item with its attached resources
 *     description: >
 *       Also available nested as `GET /api/modules/{moduleId}/content-items/{id}`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Content item detail
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ContentItemDetail' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Course is unpublished and the caller is not its creator, a contributor, a manager or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const found = await contentItemsService.getById(req.params.id);
    if (!found) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    const mod = await contentItemsService.findModuleWithCourse(found.moduleId);
    if (!mod || mod.course.deletedAt) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    if (!(await canViewCourseOrEnrolled(req.user!, mod.course))) {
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
 * /api/content-items/{id}:
 *   patch:
 *     tags: [Content Items]
 *     summary: Update a content item (course creator, contributor, or admin)
 *     description: >
 *       Also available nested as `PATCH /api/modules/{moduleId}/content-items/{id}`.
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
 *           schema: { $ref: '#/components/schemas/ContentItemUpdate' }
 *     responses:
 *       200:
 *         description: Updated content item
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ContentItem' } } }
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
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/:id', validate(updateSchema), async (req, res, next) => {
  try {
    const existing = await contentItemsService.findContentItemRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    if (!(await assertModuleAccess(req, res, existing.moduleId))) return;

    const updated = await contentItemsService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'content_item.update', 'ContentItem', existing.id, {
      title: updated.title,
      moduleId: existing.moduleId,
      changes: Object.keys(req.body),
    });
    res.json(updated);
    void schedulePublishForModule(existing.moduleId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/content-items/{id}:
 *   delete:
 *     tags: [Content Items]
 *     summary: Soft-delete a content item (course creator or admin — not contributors)
 *     description: >
 *       Also available nested as `DELETE /api/modules/{moduleId}/content-items/{id}`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Content item soft-deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await contentItemsService.findContentItemRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    if (!(await assertModuleAccess(req, res, existing.moduleId, 'delete'))) return;

    await contentItemsService.softDelete(req.params.id);
    await recordAudit(req.user!.id, 'content_item.delete', 'ContentItem', existing.id, {
      title: existing.title,
      moduleId: existing.moduleId,
    });
    res.status(204).send();
    void schedulePublishForModule(existing.moduleId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { canDeleteCourseContent, canEditCourse, COURSE_PUBLISHED_ERROR } from '../../lib/courseAccess.js';
import { validate } from '../../middleware/validate.js';
import * as topicResourcesService from './topic_resources.service.js';
import { schedulePublishForContentItem } from '../courses/courses.confluence.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Topic resources are extra links/readings attached to a content item (a doc link, a video,
 * a course, …). See `model TopicResource` in prisma/schema.prisma. No `deletedAt` on this
 * model, so delete is a hard delete — unlike Course/Module/ContentItem.
 *
 * Mounted twice in app.ts:
 *   app.use('/api/topic-resources', topicResourcesRouter)
 *   app.use('/api/content-items/:contentItemId/resources', topicResourcesRouter)  // mergeParams -> req.params.contentItemId
 *
 * Reads: any authenticated user (the global `authenticate` middleware in app.ts).
 * Writes: the course creator, a contributor, or an admin (same rule as modules and content
 * items); deleting is the creator or an admin only — contributors can't delete.
 */
const router = Router({ mergeParams: true });

/* ------------------------------------------------------------------ *
 * Validation schemas
 * ------------------------------------------------------------------ */

const createSchema = z.object({
  contentItemId: z.string().uuid().optional(), // required only when not in the path
  resourceType: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1).max(300),
  url: z.string().trim().url().max(2000),
  author: z.string().trim().min(1).max(200).optional(),
  sourceLabel: z.string().trim().min(1).max(200).optional(),
  durationMinutes: z.number().int().min(0).max(100000).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const updateSchema = z
  .object({
    resourceType: z.string().trim().min(1).max(50),
    title: z.string().trim().min(1).max(300),
    url: z.string().trim().url().max(2000),
    author: z.string().trim().min(1).max(200).nullable(),
    sourceLabel: z.string().trim().min(1).max(200).nullable(),
    durationMinutes: z.number().int().min(0).max(100000).nullable(),
    sortOrder: z.number().int().min(0),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

/* ------------------------------------------------------------------ *
 * Request helpers
 * ------------------------------------------------------------------ */

const resolveContentItemId = (req: Request): string | undefined =>
  (req.params as { contentItemId?: string }).contentItemId ??
  (req.body?.contentItemId as string | undefined) ??
  (req.query.contentItemId as string | undefined);

const assertContentItemAccess = async (
  req: Request,
  res: Response,
  contentItemId: string,
  mode: 'edit' | 'delete' = 'edit',
): Promise<boolean> => {
  const item = await topicResourcesService.findContentItemWithCourse(contentItemId);
  if (!item || item.module.course.deletedAt) {
    res.status(404).json({ error: { message: 'Content item not found' } });
    return false;
  }
  const course = item.module.course;
  if (mode === 'delete' && !canDeleteCourseContent(req.user!, course)) {
    res.status(403).json({ error: { message: 'Only the course creator or an admin can delete resources' } });
    return false;
  }
  if (!canEditCourse(req.user!, course)) {
    res.status(403).json({ error: { message: 'You can only modify resources on courses you created or contribute to' } });
    return false;
  }
  if (course.isPublished) {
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
 *     TopicResource:
 *       type: object
 *       properties:
 *         id:              { type: string, format: uuid }
 *         contentItemId:   { type: string, format: uuid }
 *         resourceType:    { type: string, example: doc_link }
 *         title:           { type: string }
 *         url:             { type: string }
 *         author:          { type: string, nullable: true }
 *         sourceLabel:     { type: string, nullable: true }
 *         durationMinutes: { type: integer, nullable: true }
 *         sortOrder:       { type: integer, example: 0 }
 *         createdAt:       { type: string, format: date-time }
 *     TopicResourceCreate:
 *       type: object
 *       required: [resourceType, title, url]
 *       properties:
 *         contentItemId:   { type: string, format: uuid, description: 'Required only on the flat POST /api/topic-resources route; taken from the path when nested.' }
 *         resourceType:    { type: string, example: doc_link }
 *         title:           { type: string, example: 'Kubernetes Docs — Pods' }
 *         url:             { type: string, example: 'https://kubernetes.io/docs/concepts/workloads/pods/' }
 *         author:          { type: string }
 *         sourceLabel:     { type: string, example: kubernetes.io }
 *         durationMinutes: { type: integer }
 *         sortOrder:       { type: integer, description: 'Defaults to the end of the content item when omitted.' }
 *     TopicResourceUpdate:
 *       type: object
 *       description: 'All fields optional; at least one required. Nullable fields accept null to clear.'
 *       properties:
 *         resourceType:    { type: string }
 *         title:           { type: string }
 *         url:             { type: string }
 *         author:          { type: string, nullable: true }
 *         sourceLabel:     { type: string, nullable: true }
 *         durationMinutes: { type: integer, nullable: true }
 *         sortOrder:       { type: integer }
 */

/* ------------------------------------------------------------------ *
 * Routes
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/content-items/{contentItemId}/resources:
 *   get:
 *     tags: [Topic Resources]
 *     summary: List the resources attached to a content item (ordered by sortOrder)
 *     description: >
 *       Also available flat as `GET /api/topic-resources?contentItemId=...`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: contentItemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Ordered list of resources
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/TopicResource' }
 *       400:
 *         description: contentItemId missing
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', async (req, res, next) => {
  try {
    const contentItemId = resolveContentItemId(req);
    if (!contentItemId) {
      res.status(400).json({ error: { message: 'contentItemId is required (path or ?contentItemId=)' } });
      return;
    }
    const item = await topicResourcesService.findContentItemWithCourse(contentItemId);
    if (!item || item.module.course.deletedAt) {
      res.status(404).json({ error: { message: 'Content item not found' } });
      return;
    }
    res.json(await topicResourcesService.list(contentItemId));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/content-items/{contentItemId}/resources:
 *   post:
 *     tags: [Topic Resources]
 *     summary: Add a resource to a content item (course creator, contributor, or admin)
 *     description: >
 *       Also available flat as `POST /api/topic-resources` with `contentItemId` in the body.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: contentItemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/TopicResourceCreate' }
 *     responses:
 *       201:
 *         description: Created resource
 *         content: { application/json: { schema: { $ref: '#/components/schemas/TopicResource' } } }
 *       400:
 *         description: Validation failed / contentItemId missing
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
router.post('/', validate(createSchema), async (req, res, next) => {
  try {
    const contentItemId = resolveContentItemId(req);
    if (!contentItemId) {
      res.status(400).json({ error: { message: 'contentItemId is required (path or body)' } });
      return;
    }
    if (!(await assertContentItemAccess(req, res, contentItemId))) return;

    const body = req.body as z.infer<typeof createSchema>;
    const created = await topicResourcesService.create({ ...body, contentItemId });
    await recordAudit(req.user!.id, 'resource.create', 'TopicResource', created.id, {
      title: created.title,
      contentItemId,
    });
    res.status(201).json(created);
    void schedulePublishForContentItem(contentItemId, req.user!.displayName); // refresh the Confluence outline
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/topic-resources/{id}:
 *   get:
 *     tags: [Topic Resources]
 *     summary: Get a single resource
 *     description: >
 *       Also available nested as `GET /api/content-items/{contentItemId}/resources/{id}`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Resource
 *         content: { application/json: { schema: { $ref: '#/components/schemas/TopicResource' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Resource not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const found = await topicResourcesService.getById(req.params.id);
    if (!found) {
      res.status(404).json({ error: { message: 'Resource not found' } });
      return;
    }
    res.json(found);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/topic-resources/{id}:
 *   patch:
 *     tags: [Topic Resources]
 *     summary: Update a resource (course creator, contributor, or admin)
 *     description: >
 *       Also available nested as `PATCH /api/content-items/{contentItemId}/resources/{id}`.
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
 *           schema: { $ref: '#/components/schemas/TopicResourceUpdate' }
 *     responses:
 *       200:
 *         description: Updated resource
 *         content: { application/json: { schema: { $ref: '#/components/schemas/TopicResource' } } }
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
 *         description: Resource not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/:id', validate(updateSchema), async (req, res, next) => {
  try {
    const existing = await topicResourcesService.findResourceRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Resource not found' } });
      return;
    }
    if (!(await assertContentItemAccess(req, res, existing.contentItemId))) return;

    const updated = await topicResourcesService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'resource.update', 'TopicResource', existing.id, {
      title: updated.title,
      contentItemId: existing.contentItemId,
      changes: Object.keys(req.body),
    });
    res.json(updated);
    void schedulePublishForContentItem(existing.contentItemId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/topic-resources/{id}:
 *   delete:
 *     tags: [Topic Resources]
 *     summary: Delete a resource (course creator or admin — not contributors)
 *     description: >
 *       Also available nested as `DELETE /api/content-items/{contentItemId}/resources/{id}`.
 *       Hard delete — TopicResource has no `deletedAt` column.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Resource deleted
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Resource not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await topicResourcesService.findResourceRaw(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Resource not found' } });
      return;
    }
    if (!(await assertContentItemAccess(req, res, existing.contentItemId, 'delete'))) return;

    await topicResourcesService.remove(req.params.id);
    await recordAudit(req.user!.id, 'resource.delete', 'TopicResource', existing.id, {
      title: existing.title,
      contentItemId: existing.contentItemId,
    });
    res.status(204).send();
    void schedulePublishForContentItem(existing.contentItemId, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize, isCourseEditor, isCourseOwner } from '../../middleware/roles.js';
import {
  canDeleteCourseContent,
  canEditCourse,
  canViewCourse,
  canViewCourseOrEnrolled,
  COURSE_PUBLISHED_ERROR,
} from '../../lib/courseAccess.js';
import { validate } from '../../middleware/validate.js';
import { renderCourseAsMarkdown } from '../import/curriculum/markdownExporter.js';
import * as coursesService from './courses.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';
import { publishCourseById, schedulePublish } from './courses.confluence.js';
import { isConfigured as isConfluenceConfigured, ConfluenceError } from '../../lib/confluence.js';

const router = Router();

const transferOwnershipSchema = z.object({
  newOwnerId: z.string().uuid(),
  /** Keep the previous owner on as a contributor (edit access). Skipped if they're inactive. */
  keepPreviousOwnerAsContributor: z.boolean().default(true),
});

/**
 * Pulling a course back to draft is the first step of deleting it, so — like
 * delete — it's for the creator or an admin only; contributors may publish but
 * not unpublish. Runs after isCourseEditor(), so the course is known to exist.
 */
const assertCanUnpublish = async (req: Request, res: Response): Promise<boolean> => {
  const course = await coursesService.findById(req.params.id);
  if (course && !canDeleteCourseContent(req.user!, course)) {
    res.status(403).json({ error: { message: 'Only the course creator or an admin can unpublish this course' } });
    return false;
  }
  return true;
};

const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  track: z.string().trim().min(1).optional(),
  tag: z.string().trim().min(1).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  search: z.string().trim().min(1).optional(),
});

const createCourseSchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case')
    .optional(),
  description: z.string().trim().max(5000).optional(),
  difficulty: z.enum(DIFFICULTIES).default('beginner'),
  estimatedHours: z.number().positive().max(9999).optional(),
  thumbnailKey: z.string().trim().min(1).optional(),
  isPublished: z.boolean().optional(),
  trackId: z.string().uuid({ message: 'A track is required' }),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
});

const updateCourseSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case'),
    description: z.string().trim().max(5000).nullable(),
    difficulty: z.enum(DIFFICULTIES),
    estimatedHours: z.number().positive().max(9999).nullable(),
    thumbnailKey: z.string().trim().min(1).nullable(),
    isPublished: z.boolean(),
    trackId: z.string().uuid().nullable(),
    tags: z.array(z.string().trim().min(1).max(50)).max(20),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

/**
 * @openapi
 * /api/courses:
 *   get:
 *     tags: [Courses]
 *     summary: List courses (paginated, filterable)
 *     description: >
 *       Managers and admins see all non-deleted courses. Everyone else sees the published
 *       catalog plus any course they created or contribute to.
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
 *         name: track
 *         description: Filter by track slug
 *         schema: { type: string }
 *       - in: query
 *         name: tag
 *         description: Filter by a single tag
 *         schema: { type: string }
 *       - in: query
 *         name: difficulty
 *         schema: { type: string, enum: [beginner, intermediate, advanced] }
 *       - in: query
 *         name: search
 *         description: Case-insensitive match on title / description
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated list of courses
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Course' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Invalid query parameters
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.get('/', async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    // Filtered to what the caller may see — courses with no track only show up for their editors.
    const result = await coursesService.list({ ...query, visibleTo: req.user! });
    res.json(result);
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
 * /api/courses/{slug}:
 *   get:
 *     tags: [Courses]
 *     summary: Get a course by slug, with its modules and content items
 *     description: >
 *       Also returns `viewerAccess` — what the caller may do to this course
 *       (`canEdit`: creator, contributor or admin; `canDelete`: creator or admin,
 *       which also covers unpublishing and deleting modules / content / resources).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Course detail
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/CourseDetail' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Course is unpublished and the caller is not its creator, a contributor, a manager or an admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const found = await coursesService.getBySlug(req.params.slug);
    if (!found) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }

    // The access helpers take contributor ids; the response keeps their public names.
    const course = found;
    const accessFields = { ...course, contributors: course.contributors.map((c) => ({ userId: c.id })) };
    if (!(await canViewCourseOrEnrolled(req.user!, accessFields))) {
      res.status(403).json({
        error: {
          message: course.trackId === null ? 'This course is not currently available' : 'Course is not published',
        },
      });
      return;
    }

    // Computed here so the UI shows exactly the controls the API will accept.
    const viewerAccess = {
      canEdit: canEditCourse(req.user!, accessFields),
      canDelete: canDeleteCourseContent(req.user!, course),
    };
    res.json({ ...course, viewerAccess });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/courses/{slug}/export:
 *   get:
 *     tags: [Courses]
 *     summary: Export a course as a markdown curriculum file
 *     description: >
 *       Renders the course's modules/content items/resources back into the same
 *       "Day | Topic | Description | References" table format that
 *       POST /api/import/parse and /api/import/commit read — the reverse direction of the
 *       import feature. Works for any course regardless of how it was created (imported or
 *       built by hand through the regular CRUD endpoints). Best-effort round trip: a module's
 *       own title has no slot in this table format (only "Day N" does), so it isn't preserved —
 *       only each content item's title/body/resources are.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: The rendered markdown file
 *         content:
 *           text/markdown:
 *             schema: { type: string }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Course is unpublished and the caller is not its creator, a contributor, a manager or an admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.get('/:slug/export', async (req, res, next) => {
  try {
    const found = await coursesService.getForExport(req.params.slug);
    if (!found) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }

    const { contributors, ...course } = found;
    if (!canViewCourse(req.user!, { ...course, contributors })) {
      res.status(403).json({ error: { message: 'Course is not published' } });
      return;
    }

    const markdown = renderCourseAsMarkdown(course);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${course.slug}.md"`);
    res.send(markdown);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/courses:
 *   post:
 *     tags: [Courses]
 *     summary: Create a course (orchestrator, manager or admin)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CourseCreate' }
 *     responses:
 *       201:
 *         description: Created course
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Course' }
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Insufficient role (learner)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: A course with that slug already exists
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.post('/', authorize('orchestrator', 'manager', 'admin'), validate(createCourseSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createCourseSchema>;
    const slug = body.slug ?? slugify(body.title);
    const course = await coursesService.create({ ...body, slug }, req.user!.id);
    await recordAudit(req.user!.id, 'course.create', 'Course', course.id, { title: course.title, slug: course.slug });
    res.status(201).json(course);

    // Mirror the new course into Confluence. Debounced and not awaited: the
    // course is already committed and the response already sent, so a slow or
    // misconfigured Confluence can neither delay nor fail course creation.
    // Modules added afterwards re-publish the page through the same path.
    schedulePublish(course.id, req.user!.displayName);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'A course with that slug already exists' } });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
      res.status(400).json({ error: { message: 'That track does not exist' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/courses/{id}:
 *   patch:
 *     tags: [Courses]
 *     summary: Update a course (course creator, contributor, or admin)
 *     description: >
 *       A published course is read-only — this returns 409 (code COURSE_PUBLISHED) unless the
 *       request only changes isPublished, or also sets isPublished:false. The same lock applies
 *       to the course's modules, content items and topic resources.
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
 *           schema: { $ref: '#/components/schemas/CourseUpdate' }
 *     responses:
 *       200:
 *         description: Updated course
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Course' }
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Insufficient role, or not the owning orchestrator
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: Slug already exists, or the course is published (unpublish before editing)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
/**
 * @openapi
 * /api/courses/{id}/publish:
 *   post:
 *     tags: [Courses]
 *     summary: Publish a course on the portal and to Confluence (creator, contributor, or admin; unpublishing is creator or admin only)
 *     description: >
 *       Sets `isPublished` so learners can see the course, then publishes its page
 *       (including the module/topic outline) to Confluence and waits for the result.
 *       The portal publish is authoritative: if Confluence fails, the course is still
 *       published and `confluence.status` reports the problem.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               isPublished:
 *                 type: boolean
 *                 default: true
 *                 description: Pass false to unpublish from the portal (the Confluence page is still refreshed).
 *     responses:
 *       200:
 *         description: Portal state updated; see confluence.status for the Confluence outcome
 *       403:
 *         description: Not an editor of this course
 *       404:
 *         description: Course not found
 */
router.post('/:id/publish', isCourseEditor(), async (req, res, next) => {
  try {
    const isPublished = req.body?.isPublished !== false;
    if (!isPublished && !(await assertCanUnpublish(req, res))) return;
    const course = await coursesService.update(req.params.id, { isPublished });
    await recordAudit(req.user!.id, isPublished ? 'course.publish' : 'course.unpublish', 'Course', course.id, {
      title: course.title,
      slug: course.slug,
    });

    // The portal publish has already succeeded. Confluence is best-effort on top
    // of it — awaited (so the caller gets a real answer) but never fatal.
    let confluence: { status: 'ok' | 'error' | 'disabled'; url?: string; message?: string };

    if (!isConfluenceConfigured()) {
      confluence = { status: 'disabled', message: 'Confluence is not configured on this server' };
    } else {
      try {
        const result = await publishCourseById(req.params.id, req.user!.displayName);
        confluence = result
          ? { status: 'ok', url: result.url }
          : { status: 'disabled', message: 'Confluence is not configured on this server' };
      } catch (err) {
        const message =
          err instanceof ConfluenceError
            ? `${err.message} — ${err.body}`
            : err instanceof Error
              ? err.message
              : 'Unknown Confluence error';
        console.error(`[confluence] publish failed for course ${req.params.id}: ${message}`);
        confluence = { status: 'error', message };
      }
    }

    res.json({ course, confluence });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }
    next(err);
  }
});

router.patch('/:id', isCourseEditor(), validate(updateCourseSchema), async (req, res, next) => {
  try {
    if (req.body.isPublished === false && !(await assertCanUnpublish(req, res))) return;

    // A live course is read-only. Allowed while published: publishing state changes
    // alone, or edits sent together with isPublished:false (the course ends up a draft).
    const editsContent = Object.keys(req.body).some((key) => key !== 'isPublished');
    if (editsContent && req.body.isPublished !== false) {
      const current = await coursesService.findById(req.params.id);
      if (current?.isPublished) {
        res.status(409).json({ error: COURSE_PUBLISHED_ERROR });
        return;
      }
    }

    const course = await coursesService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'course.update', 'Course', course.id, {
      title: course.title,
      slug: course.slug,
      changes: Object.keys(req.body),
    });
    res.json(course);

    // Course-level edits (title, description, tags, track…) change the page too,
    // not just module/topic edits — refresh it with who made the change.
    schedulePublish(course.id, req.user!.displayName);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        res.status(409).json({ error: { message: 'A course with that slug already exists' } });
        return;
      }
      if (err.code === 'P2025') {
        res.status(404).json({ error: { message: 'Course not found' } });
        return;
      }
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/courses/{id}/transfer-ownership:
 *   post:
 *     tags: [Courses]
 *     summary: Transfer a course to a new owner (course creator or admin)
 *     description: >
 *       The new owner must be an active orchestrator, manager or admin (learners can't own courses).
 *       They take over as creator and are removed from the contributor list; the previous
 *       owner is added as a contributor unless keepPreviousOwnerAsContributor is false or
 *       they're no longer active. Admins use this when the owner has left.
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
 *           schema:
 *             type: object
 *             required: [newOwnerId]
 *             properties:
 *               newOwnerId: { type: string, format: uuid }
 *               keepPreviousOwnerAsContributor: { type: boolean, default: true }
 *     responses:
 *       200:
 *         description: Ownership transferred
 *       400:
 *         description: New owner isn't an orchestrator/admin, or already owns the course
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not the course creator or an admin
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course or new owner not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.post(
  '/:id/transfer-ownership',
  isCourseOwner('id', 'Only the course creator or an admin can transfer ownership'),
  validate(transferOwnershipSchema),
  async (req, res, next) => {
    try {
      const { newOwnerId, keepPreviousOwnerAsContributor } = req.body as z.infer<typeof transferOwnershipSchema>;
      const result = await coursesService.transferOwnership(req.params.id, newOwnerId, keepPreviousOwnerAsContributor);
      await recordAudit(req.user!.id, 'course.transfer_ownership', 'Course', result.course.id, {
        title: result.course.title,
        slug: result.course.slug,
        from: result.previousOwner.displayName,
        fromId: result.previousOwner.id,
        to: result.newOwner.displayName,
        toId: result.newOwner.id,
        previousOwnerKeptAsContributor: result.previousOwnerKeptAsContributor,
      });
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 400 || status === 404) {
        res.status(status).json({ error: { message: (err as Error).message } });
        return;
      }
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/courses/{id}:
 *   delete:
 *     tags: [Courses]
 *     summary: "Soft-delete a draft course (course creator or admin — not contributors)"
 *     description: >
 *       The course must be unpublished first — POST /api/courses/{id}/publish with
 *       { "isPublished": false } (or PATCH { "isPublished": false }) before deleting it.
 *       This mirrors the same "pull to draft" step required to edit a live course.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Course soft-deleted
 *       400:
 *         description: Course is still published — unpublish it first
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Not the course creator or an admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.delete('/:id', isCourseOwner('id', 'Only the course creator or an admin can delete this course'), async (req, res, next) => {
  try {
    const existing = await coursesService.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }
    if (existing.isPublished) {
      res.status(400).json({ error: { message: 'Unpublish this course before deleting it.' } });
      return;
    }
    await coursesService.softDelete(req.params.id);
    await recordAudit(req.user!.id, 'course.delete', 'Course', existing.id, { title: existing.title, slug: existing.slug });
    res.status(204).send();

    // The Confluence page is deliberately kept: republishing stamps a deletion
    // banner on top so the content survives with clear provenance, rather than
    // being deleted or silently left pointing at a dead course.
    schedulePublish(existing.id, req.user!.displayName);
  } catch (err) {
    next(err);
  }
});

export default router;

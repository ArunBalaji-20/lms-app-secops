import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authorize } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as tracksService from './tracks.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Tracks
 *     description: Learning tracks — top-level catalog grouping for courses
 * components:
 *   schemas:
 *     Track:
 *       type: object
 *       properties:
 *         id:          { type: string, format: uuid }
 *         slug:        { type: string, example: devops-foundations }
 *         title:       { type: string, example: DevOps Foundations }
 *         description: { type: string, nullable: true }
 *         iconKey:     { type: string, nullable: true }
 *         isPublished: { type: boolean }
 *         sortOrder:   { type: integer }
 *         createdBy:   { type: string, format: uuid, nullable: true, description: 'Null for tracks that predate ownership (admin-managed)' }
 *         creator:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *         createdAt:   { type: string, format: date-time }
 *         updatedAt:   { type: string, format: date-time }
 *     TrackInput:
 *       type: object
 *       required: [slug, title]
 *       properties:
 *         slug:        { type: string, example: devops-foundations, description: 'lowercase words separated by hyphens' }
 *         title:       { type: string, example: DevOps Foundations }
 *         description: { type: string }
 *         iconKey:     { type: string }
 *         isPublished: { type: boolean, default: false }
 *         sortOrder:   { type: integer, default: 0 }
 */

// orchestrator, manager and admin may see unpublished (draft) tracks.
const canSeeDrafts = (req: Request) =>
  req.user?.role === 'orchestrator' ||
  req.user?.role === 'manager' ||
  req.user?.role === 'admin';

const slug = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be lowercase words separated by hyphens');

const createSchema = z.object({
  slug,
  title: z.string().min(1).max(160),
  description: z.string().max(2000).optional(),
  iconKey: z.string().max(200).optional(),
  isPublished: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

const updateSchema = createSchema.partial();

/**
 * Orchestrators own the tracks they create: the creator (or an admin) may edit or
 * delete one. Tracks with no creator predate ownership and are admin-only.
 */
const canManageTrack = (user: { id: string; role: string }, track: { createdBy: string | null }) =>
  user.role === 'admin' || (track.createdBy !== null && track.createdBy === user.id);

/** Loads the track and checks ownership; sends 404/403 itself and returns null on failure. */
const loadManageableTrack = async (req: Request, res: Response) => {
  const track = await tracksService.findRaw(req.params.id);
  if (!track) {
    res.status(404).json({ error: { message: 'Track not found' } });
    return null;
  }
  if (!canManageTrack(req.user!, track)) {
    res.status(403).json({ error: { message: 'Only the track creator or an admin can change this track' } });
    return null;
  }
  return track;
};

// P2002 = unique constraint (duplicate slug); P2025 = record not found.
const isPrismaCode = (err: unknown, code: string) =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === code;

/**
 * @openapi
 * /api/tracks:
 *   get:
 *     tags: [Tracks]
 *     summary: List tracks
 *     description: Any authenticated user. Learners see published tracks only; orchestrator+ also see drafts. Ordered by sortOrder.
 *     responses:
 *       200:
 *         description: Ordered list of tracks
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Track' }
 *       401: { description: Missing or invalid token, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// GET /api/tracks — any authenticated user
router.get('/', async (req, res, next) => {
  try {
    res.json(await tracksService.findAll(canSeeDrafts(req)));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/tracks/{slug}:
 *   get:
 *     tags: [Tracks]
 *     summary: Get a track by slug
 *     description: Any authenticated user. A draft track returns 404 for learners.
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *         example: devops-foundations
 *     responses:
 *       200:
 *         description: The track
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Track' }
 *       404: { description: Track not found, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// GET /api/tracks/:slug — any authenticated user
router.get('/:slug', async (req, res, next) => {
  try {
    const track = await tracksService.findBySlug(req.params.slug, canSeeDrafts(req));
    if (!track) {
      res.status(404).json({ error: { message: 'Track not found' } });
      return;
    }
    res.json(track);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/tracks:
 *   post:
 *     tags: [Tracks]
 *     summary: Create a track
 *     description: Orchestrator or admin. The caller becomes the track's creator and is responsible for it.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/TrackInput' }
 *     responses:
 *       201:
 *         description: Track created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Track' }
 *       400: { description: Validation failed, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       403: { description: Insufficient role, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       409: { description: Slug already exists, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// POST /api/tracks — orchestrator ,manager, admin; the caller becomes the creator
router.post('/', authorize('orchestrator','manager','admin'), validate(createSchema), async (req, res, next) => {
  try {
    const track = await tracksService.create({ ...req.body, creator: { connect: { id: req.user!.id } } });
    await recordAudit(req.user!.id, 'track.create', 'Track', track.id, { title: track.title, slug: track.slug });
    res.status(201).json(track);
  } catch (err) {
    if (isPrismaCode(err, 'P2002')) {
      res.status(409).json({ error: { message: 'A track with that slug already exists', code: 'SLUG_TAKEN' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/tracks/{id}:
 *   patch:
 *     tags: [Tracks]
 *     summary: Update a track
 *     description: The track's creator or an admin. All fields optional.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/TrackInput' }
 *     responses:
 *       200:
 *         description: Updated track
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Track' }
 *       400: { description: Validation failed, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       403: { description: Not the track creator or an admin, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       404: { description: Track not found, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       409: { description: Slug already exists, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// PATCH /api/tracks/:id — the track's creator or an admin or manager
router.patch('/:id', authorize('orchestrator','manager', 'admin'), validate(updateSchema), async (req, res, next) => {
  try {
    if (!(await loadManageableTrack(req, res))) return;
    const track = await tracksService.update(req.params.id, req.body);
    await recordAudit(req.user!.id, 'track.update', 'Track', track.id, {
      title: track.title,
      slug: track.slug,
      changes: Object.keys(req.body),
    });
    res.json(track);
  } catch (err) {
    if (isPrismaCode(err, 'P2025')) {
      res.status(404).json({ error: { message: 'Track not found' } });
      return;
    }
    if (isPrismaCode(err, 'P2002')) {
      res.status(409).json({ error: { message: 'A track with that slug already exists', code: 'SLUG_TAKEN' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/tracks/{id}:
 *   delete:
 *     tags: [Tracks]
 *     summary: Delete a track
 *     description: >
 *       The track's creator or an admin. Only an empty track can be deleted — move or
 *       remove its courses first (409 otherwise). Hard delete: Track has no soft-delete column.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Deleted }
 *       403: { description: Not the track creator or an admin, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       404: { description: Track not found, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       409: { description: Track still has courses, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// DELETE /api/tracks/:id — the track's creator or an admin, and only once it's empty
router.delete('/:id', authorize('orchestrator', 'admin','manager'), async (req, res, next) => {
  try {
    const existing = await loadManageableTrack(req, res);
    if (!existing) return;

    // Deleting would silently leave courses with no track (often other orchestrators'),
    // so it's blocked for everyone — admins included — until the track is empty.
    const courseCount = await tracksService.countActiveCourses(existing.id);
    if (courseCount > 0) {
      res.status(409).json({
        error: {
          message: `Move or remove the ${courseCount} course${courseCount === 1 ? '' : 's'} in this track before deleting it`,
          code: 'TRACK_NOT_EMPTY',
        },
      });
      return;
    }

    const track = await tracksService.remove(existing.id);
    await recordAudit(req.user!.id, 'track.delete', 'Track', track.id, { title: track.title, slug: track.slug });
    res.status(204).end();
  } catch (err) {
    if (isPrismaCode(err, 'P2025')) {
      res.status(404).json({ error: { message: 'Track not found' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/tracks/{id}/courses/{courseId}:
 *   delete:
 *     tags: [Tracks]
 *     summary: Remove a course from a track (track creator or admin)
 *     description: >
 *       Lets a track owner curate their track even though the courses in it belong to
 *       other orchestrators. The course is left with no track (its owner picks a new one);
 *       nothing else about the course changes, and the track owner gains no rights over it.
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
 *       204: { description: Course removed from the track }
 *       403: { description: Not the track creator or an admin, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       404: { description: Track not found, or the course isn't in this track, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
// DELETE /api/tracks/:id/courses/:courseId — the track's creator or an admin
router.delete('/:id/courses/:courseId', authorize('orchestrator', 'manager', 'admin'), async (req, res, next) => {
  try {
    const track = await loadManageableTrack(req, res);
    if (!track) return;

    const course = await tracksService.findCourseInTrack(track.id, req.params.courseId);
    if (!course) {
      res.status(404).json({ error: { message: 'That course is not in this track' } });
      return;
    }

    await tracksService.detachCourse(course.id);
    await recordAudit(req.user!.id, 'track.course_remove', 'Track', track.id, {
      title: track.title,
      course: course.title,
      courseId: course.id,
      courseOwnerId: course.createdBy,
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;

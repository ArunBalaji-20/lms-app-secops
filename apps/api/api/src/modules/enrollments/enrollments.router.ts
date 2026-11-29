import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize, canListCourseLearnerData } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as enrollmentsService from './enrollments.service.js';
import { canEditCourse } from '../../lib/courseAccess.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Two routers exported from this file, wired in app.ts:
 *   app.use('/api/courses/:courseId/enroll', courseEnrollRouter)  // self enroll / unenroll
 *   app.use('/api/enrollments', enrollmentsRouter)                // CRUD
 */
const router = Router();
const courseEnrollRouter = Router({ mergeParams: true });

/** Audit metadata for an enrollment row — names so the log reads without joins. */
const enrollmentAuditMeta = (e: {
  userId: string;
  courseId: string;
  course: { title: string } | null;
  user: { displayName: string } | null;
}) => ({ user: e.user?.displayName, userId: e.userId, course: e.course?.title, courseId: e.courseId });

const PRIVILEGED_ROLES = ['manager', 'admin'];
const isPrivileged = (req: Request) => PRIVILEGED_ROLES.includes(req.user!.role);

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  courseId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
});

const adminEnrollSchema = z.object({
  userId: z.string().uuid(),
  courseId: z.string().uuid(),
});

const updateEnrollmentSchema = z.object({
  completed: z.boolean(),
});

/**
 * Gate a course before enrolling: it must exist, and unpublished courses are
 * only enrollable by their creator or a manager+. Writes the response and
 * returns false on failure.
 */
const assertEnrollable = async (
  req: Request,
  res: Response,
  courseId: string,
): Promise<boolean> => {
  const course = await enrollmentsService.findCourse(courseId);
  if (!course) {
    res.status(404).json({ error: { message: 'Course not found' } });
    return false;
  }
  // A course with no track is hidden from everyone but its editors, so nobody new can join it.
  if (course.trackId === null && !canEditCourse(req.user!, course)) {
    res.status(403).json({ error: { message: 'This course is not currently available' } });
    return false;
  }
  if (!course.isPublished && !isPrivileged(req) && course.createdBy !== req.user!.id) {
    res.status(403).json({ error: { message: 'Course is not published' } });
    return false;
  }
  return true;
};

/**
 * @openapi
 * components:
 *   schemas:
 *     Enrollment:
 *       type: object
 *       properties:
 *         id:          { type: string, format: uuid }
 *         userId:      { type: string, format: uuid }
 *         courseId:    { type: string, format: uuid }
 *         enrolledAt:  { type: string, format: date-time }
 *         completedAt: { type: string, format: date-time, nullable: true }
 *         course:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             slug:        { type: string }
 *             title:       { type: string }
 *             difficulty:  { type: string, enum: [beginner, intermediate, advanced] }
 *             isPublished: { type: boolean }
 *         user:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:          { type: string, format: uuid }
 *             displayName: { type: string }
 *             email:       { type: string, format: email }
 *     EnrollmentCreate:
 *       type: object
 *       required: [userId, courseId]
 *       description: Admin/manager route — enroll another user. Learners self-enroll via POST /api/courses/{courseId}/enroll.
 *       properties:
 *         userId:   { type: string, format: uuid }
 *         courseId: { type: string, format: uuid }
 *     EnrollmentUpdate:
 *       type: object
 *       required: [completed]
 *       properties:
 *         completed:
 *           type: boolean
 *           description: true stamps completedAt=now(), false clears it.
 */

/* ------------------------------------------------------------------ *
 *  Self enroll / unenroll — nested under a course
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/courses/{courseId}/enroll:
 *   get:
 *     tags: [Enrollments]
 *     summary: Get the current user's enrollment for this course
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: The caller's enrollment
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Enrollment' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Not enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   post:
 *     tags: [Enrollments]
 *     summary: Enroll the current user in a course (self-service)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       201:
 *         description: Enrollment created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Enrollment' } } }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Course is not published
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: Already enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *   delete:
 *     tags: [Enrollments]
 *     summary: Unenroll the current user from a course (self-service)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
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
courseEnrollRouter.get('/', async (req, res, next) => {
  try {
    const courseId = (req.params as { courseId: string }).courseId;
    const enrollment = await enrollmentsService.findByUserAndCourse(req.user!.id, courseId);
    res.json(enrollment ?? null);
  } catch (err) {
    next(err);
  }
});

courseEnrollRouter.post('/', async (req, res, next) => {
  try {
    const courseId = (req.params as { courseId: string }).courseId;
    if (!(await assertEnrollable(req, res, courseId))) return;
    const enrollment = await enrollmentsService.create(req.user!.id, courseId);
    await recordAudit(req.user!.id, 'enrollment.create', 'Enrollment', enrollment.id, enrollmentAuditMeta(enrollment));
    res.status(201).json(enrollment);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'Already enrolled in this course' } });
      return;
    }
    next(err);
  }
});

courseEnrollRouter.delete('/', async (req, res, next) => {
  try {
    const courseId = (req.params as { courseId: string }).courseId;
    const existing = await enrollmentsService.findByUserAndCourse(req.user!.id, courseId);
    await enrollmentsService.removeByUserAndCourse(req.user!.id, courseId);
    if (existing) {
      await recordAudit(req.user!.id, 'enrollment.delete', 'Enrollment', existing.id, enrollmentAuditMeta(existing));
    }
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Not enrolled in this course' } });
      return;
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 *  Enrollment CRUD — /api/enrollments
 * ------------------------------------------------------------------ */

/**
 * @openapi
 * /api/enrollments/me:
 *   get:
 *     tags: [Enrollments]
 *     summary: List the current user's enrollments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: The caller's enrollments, newest first
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Enrollment' }
 *       401:
 *         description: Missing or invalid token
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/me', async (req, res, next) => {
  try {
    res.json(await enrollmentsService.listByUser(req.user!.id));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/enrollments:
 *   get:
 *     tags: [Enrollments]
 *     summary: List enrollments (manager+, or course creator/contributor with ?courseId=)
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
 *         name: courseId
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
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Enrollment' }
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
 *     tags: [Enrollments]
 *     summary: Enroll another user in a course (manager+)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/EnrollmentCreate' }
 *     responses:
 *       201:
 *         description: Enrollment created
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Enrollment' } } }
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
 *         description: Course not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: User already enrolled
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', canListCourseLearnerData, async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    res.json(await enrollmentsService.list(query));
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

router.post('/', authorize('manager', 'admin'), validate(adminEnrollSchema), async (req, res, next) => {
  try {
    const { userId, courseId } = req.body as z.infer<typeof adminEnrollSchema>;
    const course = await enrollmentsService.findCourse(courseId);
    if (!course) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }
    // Managers can't see courses with no track, so they can't enrol people into one; admins can.
    if (course.trackId === null && req.user!.role !== 'admin') {
      res.status(403).json({ error: { message: 'This course is not in a track — only an admin can enrol learners into it' } });
      return;
    }
    const enrollment = await enrollmentsService.create(userId, courseId);
    await recordAudit(req.user!.id, 'enrollment.create', 'Enrollment', enrollment.id, enrollmentAuditMeta(enrollment));
    res.status(201).json(enrollment);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        res.status(409).json({ error: { message: 'User is already enrolled in this course' } });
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
 * /api/enrollments/{id}:
 *   get:
 *     tags: [Enrollments]
 *     summary: Get an enrollment (owner or manager+)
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
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Enrollment' } } }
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
 *     tags: [Enrollments]
 *     summary: Mark an enrollment complete / incomplete (owner or manager+)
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
 *           schema: { $ref: '#/components/schemas/EnrollmentUpdate' }
 *     responses:
 *       200:
 *         description: Updated enrollment
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Enrollment' } } }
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
 *     tags: [Enrollments]
 *     summary: Delete an enrollment (owner or manager+)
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
  const enrollment = await enrollmentsService.getById(req.params.id);
  if (!enrollment) {
    res.status(404).json({ error: { message: 'Enrollment not found' } });
    return null;
  }
  if (!isPrivileged(req) && enrollment.userId !== req.user!.id) {
    res.status(403).json({ error: { message: 'You can only access your own enrollments' } });
    return null;
  }
  return enrollment;
};

router.get('/:id', async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (enrollment) res.json(enrollment);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateEnrollmentSchema), async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (!enrollment) return;
    const { completed } = req.body as z.infer<typeof updateEnrollmentSchema>;
    const updated = await enrollmentsService.setCompleted(enrollment.id, completed);
    await recordAudit(
      req.user!.id,
      completed ? 'enrollment.complete' : 'enrollment.reopen',
      'Enrollment',
      enrollment.id,
      enrollmentAuditMeta(enrollment),
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const enrollment = await loadOwnEnrollmentOr403(req, res);
    if (!enrollment) return;
    await enrollmentsService.remove(enrollment.id);
    await recordAudit(req.user!.id, 'enrollment.delete', 'Enrollment', enrollment.id, enrollmentAuditMeta(enrollment));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export { courseEnrollRouter };
export default router;

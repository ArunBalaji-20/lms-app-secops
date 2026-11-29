import { Router } from 'express';
import { z } from 'zod';
import { Role, Prisma } from '@prisma/client';
import { authorize } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as usersService from './users.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';
import prisma from '../../lib/prisma.js';
import { reviewableCourseFilter } from '../../lib/courseAccess.js';

const router = Router();

const searchQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const updateRoleSchema = z.object({
  role: z.enum(['learner', 'orchestrator', 'manager', 'admin']),
});

/**
 * @openapi
 * /api/users/me:
 *   get:
 *     tags: [Users]
 *     summary: Get current user profile
 *     description: >
 *       Also returns `canReviewSubmissions` — true for admins and for anyone (any role) who
 *       created, contributes to, or owns the track of at least one course, so the frontend
 *       can offer the Submissions page to learner contributors too — and `hasSubmissions`,
 *       true once the user has ever submitted work (any role), for the My Submissions link.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated user's profile
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/User'
 *                 - type: object
 *                   properties:
 *                     canReviewSubmissions: { type: boolean }
 *                     hasSubmissions: { type: boolean }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/me', async (req, res, next) => {
  try {
    const { azureOid, deletedAt, ...safeUser } = req.user!;
    const [reviewable, submitted] = await Promise.all([
      safeUser.role === 'admin'
        ? Promise.resolve(1)
        : prisma.course.count({ where: { deletedAt: null, ...reviewableCourseFilter(safeUser.id) } }),
      prisma.submission.count({ where: { userId: safeUser.id } }),
    ]);
    res.json({ ...safeUser, canReviewSubmissions: reviewable > 0, hasSubmissions: submitted > 0 });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/users/me/contributor-courses:
 *   get:
 *     tags: [Users]
 *     summary: List course IDs where the current user is a contributor
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Array of course UUIDs the caller contributes to
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: string
 *                 format: uuid
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/me/contributor-courses', async (req, res, next) => {
  try {
    const courseIds = await usersService.listContributorCourseIds(req.user!.id);
    res.json(courseIds);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/users:
 *   get:
 *     tags: [Users]
 *     summary: List all active users (manager+)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Array of users
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/User'
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Insufficient role (learner / orchestrator)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/', authorize('manager', 'admin'), async (_req, res, next) => {
  try {
    const users = await usersService.findAll();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/users/search:
 *   get:
 *     tags: [Users]
 *     summary: Search active users by name or email (orchestrator+)
 *     description: >
 *       Returns public fields only (id, name, email, avatar, role). Used by course
 *       creators to find contributors — orchestrators can't read the full GET /api/users list.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         description: Case-insensitive match on display name or email; omit for the first page alphabetically
 *         schema: { type: string }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       200:
 *         description: Matching users, alphabetical
 *       400:
 *         description: Invalid query parameters
 *       403:
 *         description: Learners can't search users
 */
// Registered before '/:id' so "search" isn't treated as a user id.
router.get('/search', authorize('orchestrator', 'manager', 'admin'), async (req, res, next) => {
  try {
    const parsed = searchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          message: 'Validation failed',
          details: parsed.error.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
        },
      });
      return;
    }
    res.json(await usersService.search(parsed.data.q || undefined, parsed.data.limit));
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Find a user by id (manager+)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: The matching user
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Insufficient role (learner / orchestrator)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/:id', authorize('manager', 'admin'), async (req, res, next) => {
  try {
    const user = await usersService.findById(req.params.id);
    if (!user) {
      res.status(404).json({ error: { message: 'User not found' } });
      return;
    }
    res.json(user);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/users/{id}/role:
 *   patch:
 *     tags: [Users]
 *     summary: Update a user's role (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [role]
 *             properties:
 *               role:
 *                 type: string
 *                 enum: [learner, orchestrator, manager, admin]
 *     responses:
 *       200:
 *         description: Updated user
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Insufficient role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.patch('/:id/role', authorize('admin'), validate(updateRoleSchema), async (req, res, next) => {
  try {
    const previous = await usersService.findById(req.params.id);
    const user = await usersService.updateRole(req.params.id, req.body.role as Role);
    await recordAudit(req.user!.id, 'user.role_change', 'User', user.id, {
      user: user.displayName,
      email: user.email,
      from: previous?.role ?? null,
      to: user.role,
    });
    res.json(user);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      res.status(404).json({ error: { message: 'User not found' } });
      return;
    }
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { isCourseEditor, isCourseOwner } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as contributorsService from './contributors.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

// Mounted at /api/courses/:courseId/contributors
const router = Router({ mergeParams: true });

const addContributorSchema = z.object({
  userId: z.string().uuid(),
});

/**
 * @openapi
 * /api/courses/{courseId}/contributors:
 *   get:
 *     tags: [Contributors]
 *     summary: List contributors for a course
 *     description: >
 *       Returns all contributors on the course. Only the course creator, one of its
 *       contributors, or an admin can view this list.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *         description: UUID of the course
 *     responses:
 *       200:
 *         description: List of contributors
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Contributor' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Not the course creator or admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.get(
  '/',
  isCourseEditor('courseId'),
  async (req, res, next) => {
    try {
      const contributors = await contributorsService.list(req.params.courseId);
      res.json(contributors);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/courses/{courseId}/contributors:
 *   post:
 *     tags: [Contributors]
 *     summary: Add a contributor to a course
 *     description: >
 *       Adds an existing user as a contributor on the course, granting them edit access.
 *       Only the course creator, one of its contributors, or an admin can add
 *       contributors. The course creator cannot be added as a contributor (they
 *       already own it).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *         description: UUID of the course
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ContributorAdd' }
 *     responses:
 *       201:
 *         description: Contributor added successfully
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Contributor' }
 *       400:
 *         description: Validation failed (invalid userId format)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Not the course creator or admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Course or user not found / user inactive
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: User is already a contributor, or is the course creator
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.post(
  '/',
  isCourseOwner('courseId'),
  validate(addContributorSchema),
  async (req, res, next) => {
    try {
      const { userId } = req.body as { userId: string };
      const contributor = await contributorsService.add(req.params.courseId, userId);
      await recordAudit(req.user!.id, 'contributor.add', 'Course', req.params.courseId, {
        user: contributor.user.displayName,
        userId,
        courseId: req.params.courseId,
      });
      res.status(201).json(contributor);
    } catch (err: any) {
      if (err.status === 404) {
        res.status(404).json({ error: { message: err.message } });
        return;
      }
      if (err.status === 409) {
        res.status(409).json({ error: { message: err.message } });
        return;
      }
      if (err.code === 'P2002') {
        res.status(409).json({ error: { message: 'User is already a contributor on this course' } });
        return;
      }
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/courses/{courseId}/contributors/{userId}:
 *   delete:
 *     tags: [Contributors]
 *     summary: Remove a contributor from a course
 *     description: >
 *       Removes a contributor's edit access from the course. Only the course creator,
 *       one of its contributors, or an admin can remove contributors.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: courseId
 *         required: true
 *         schema: { type: string, format: uuid }
 *         description: UUID of the course
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string, format: uuid }
 *         description: UUID of the contributor to remove
 *     responses:
 *       204:
 *         description: Contributor removed successfully
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Not the course creator or admin
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Contributor not found on this course
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.delete(
  '/:userId',
  isCourseOwner('courseId'),
  async (req, res, next) => {
    try {
      await contributorsService.remove(req.params.courseId, req.params.userId);
      await recordAudit(req.user!.id, 'contributor.remove', 'Course', req.params.courseId, {
        userId: req.params.userId,
        courseId: req.params.courseId,
      });
      res.status(204).send();
    } catch (err: any) {
      if (err.status === 404) {
        res.status(404).json({ error: { message: err.message } });
        return;
      }
      next(err);
    }
  },
);

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import * as submissionsService from './submissions.service.js';
import prisma from '../../lib/prisma.js';
import { canReviewSubmissions, canViewLearnerData, courseReviewerSelect, reviewableCourseFilter } from '../../lib/courseAccess.js';
import { SUBMISSION_TYPES, httpUrl } from '../../lib/submissionTypes.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

/**
 * Mounted at /api/submissions in app.ts.
 *
 * Learners   — submit, resubmit their own work
 * Orchestrators — review submissions for courses they created
 * Managers   — view all submissions
 * Admins     — full access
 */
const router = Router();

const REVIEW_STATUSES = ['approved', 'rejected'] as const;

// Each submission type must carry its own payload — a text submission with no text
// would otherwise be accepted and reach the reviewer empty.
const hasRequiredPayload = (d: {
  submissionType: (typeof SUBMISSION_TYPES)[number];
  linkUrl?: string | null;
  gitlabUrl?: string | null;
  s3Key?: string | null;
  textContent?: string | null;
}) => {
  if (d.submissionType === 'link') return !!d.linkUrl;
  if (d.submissionType === 'gitlab_url') return !!d.gitlabUrl;
  if (d.submissionType === 'file_upload') return !!d.s3Key;
  return !!d.textContent;
};
const SUBMISSION_PAYLOAD_MESSAGE =
  'linkUrl required for link type; gitlabUrl required for gitlab_url type; s3Key required for file_upload type; textContent required for text type';

const listQuerySchema = z.object({
  userId: z.string().uuid().optional(),
  contentItemId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
  status: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createSchema = z.object({
  contentItemId: z.string().uuid(),
  submissionType: z.enum(SUBMISSION_TYPES),
  linkUrl: httpUrl.optional(),
  gitlabUrl: httpUrl.optional(),
  s3Key: z.string().trim().min(1).max(1024).optional(),
  fileName: z.string().trim().min(1).max(500).optional(),
  fileSizeBytes: z.number().int().min(1).optional(),
  textContent: z.string().trim().min(1).max(20000).optional(),
}).refine(hasRequiredPayload, { message: SUBMISSION_PAYLOAD_MESSAGE });

const reviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
  reviewerNotes: z.string().trim().max(5000).optional(),
});

const resubmitSchema = z.object({
  submissionType: z.enum(SUBMISSION_TYPES),
  linkUrl: httpUrl.nullable().optional(),
  gitlabUrl: httpUrl.nullable().optional(),
  s3Key: z.string().trim().min(1).max(1024).nullable().optional(),
  fileName: z.string().trim().min(1).max(500).nullable().optional(),
  fileSizeBytes: z.number().int().min(1).nullable().optional(),
  textContent: z.string().trim().min(1).max(20000).nullable().optional(),
}).refine(hasRequiredPayload, { message: SUBMISSION_PAYLOAD_MESSAGE });

/**
 * @openapi
 * /api/submissions:
 *   get:
 *     tags: [Submissions]
 *     summary: List submissions
 *     description: >
 *       Managers and admins see every submission. Course creators, contributors (any role)
 *       and track owners see submissions for the courses they run. Everyone else sees only their own.
 *       Pass `userId` equal to your own id to list just your own submissions.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: userId
 *         schema: { type: string, format: uuid }
 *         description: Filter by user
 *       - in: query
 *         name: contentItemId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: courseId
 *         schema: { type: string, format: uuid }
 *         description: Only submissions for topics in this course
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [submitted, approved, rejected] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated list of submissions
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Submission' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/', async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    const user = req.user!;

    // Managers and admins see everyone's submissions, filtered only by the query.
    if (user.role === 'manager' || user.role === 'admin') {
      res.json(await submissionsService.list(query));
      return;
    }

    // ?userId=<self> always means "my own submissions", in any course.
    if (query.userId === user.id) {
      res.json(await submissionsService.list(query));
      return;
    }

    // Course creators, contributors (whatever their role) and track owners see submissions
    // for the courses they run. Anyone who runs no course sees only their own.
    const editable = await prisma.course.findMany({
      where: { deletedAt: null, ...reviewableCourseFilter(user.id) },
      select: { id: true },
    });
    if (editable.length === 0) {
      res.json(await submissionsService.list({ ...query, userId: user.id }));
      return;
    }

    const courseIds = editable.map((c) => c.id).filter((id) => !query.courseId || id === query.courseId);
    res.json(await submissionsService.list({ ...query, courseIds }));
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
 * /api/submissions/{id}:
 *   get:
 *     tags: [Submissions]
 *     summary: Get a single submission
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Submission detail
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Submission' }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not your submission
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Submission not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const submission = await submissionsService.getById(req.params.id);
    if (!submission) {
      res.status(404).json({ error: { message: 'Submission not found' } });
      return;
    }

    const user = req.user!;

    if (submission.userId !== user.id && user.role !== 'admin') {
      // everyone else needs learner-data access (managers) or review rights to the submission's course
      const course = await prisma.course.findUnique({
        where: { id: submission.contentItem.module.course.id },
        select: courseReviewerSelect,
      });
      if (!course || !(canViewLearnerData(user, course) || canReviewSubmissions(user, course))) {
        res.status(403).json({ error: { message: 'Forbidden' } });
        return;
      }
    }

    res.json(submission);
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/submissions:
 *   post:
 *     tags: [Submissions]
 *     summary: Submit work for a content item (any authenticated user)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/SubmissionCreate' }
 *     responses:
 *       201:
 *         description: Submission created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Submission' }
 *       400:
 *         description: Validation failed / content item does not require submission
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Content item not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       409:
 *         description: Already submitted — use PATCH /:id/resubmit to update
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.post('/', validate(createSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createSchema>;
    const submission = await submissionsService.create({ ...body, userId: req.user!.id });
    await recordAudit(req.user!.id, 'submission.create', 'Submission', submission.id, {
      title: submission.contentItem.title,
      submissionType: submission.submissionType,
    });
    res.status(201).json(submission);
  } catch (err: any) {
    if (err.status === 404) {
      res.status(404).json({ error: { message: err.message } });
      return;
    }
    if (err.status === 400) {
      res.status(400).json({ error: { message: err.message } });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: { message: 'You already submitted for this content item. Use PATCH /:id/resubmit to update it.' } });
      return;
    }
    next(err);
  }
});

/**
 * @openapi
 * /api/submissions/{id}/review:
 *   patch:
 *     tags: [Submissions]
 *     summary: Approve or reject a submission (course creator, contributor, track owner, or admin)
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
 *           schema: { $ref: '#/components/schemas/SubmissionReview' }
 *     responses:
 *       200:
 *         description: Submission reviewed
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Submission' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Forbidden
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Submission not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch(
  '/:id/review',
  validate(reviewSchema),
  async (req, res, next) => {
    try {
      const submission = await submissionsService.getById(req.params.id);
      if (!submission) {
        res.status(404).json({ error: { message: 'Submission not found' } });
        return;
      }

      const user = req.user!;
      // Admins can review anything; everyone else must be the course creator, a contributor
      // or the owner of the course's track
      if (user.role !== 'admin') {
        const course = await prisma.course.findUnique({
          where: { id: submission.contentItem.module.course.id },
          select: courseReviewerSelect,
        });
        if (!course || !canReviewSubmissions(user, course)) {
          res.status(403).json({ error: { message: 'You can only review submissions for courses you created, contribute to, or whose track you own' } });
          return;
        }
      }

      const body = req.body as z.infer<typeof reviewSchema>;
      const updated = await submissionsService.review(req.params.id, {
        ...body,
        reviewerId: user.id,
      });
      await recordAudit(user.id, 'submission.review', 'Submission', submission.id, {
        title: submission.contentItem.title,
        userId: submission.userId,
        from: submission.status,
        to: updated.status,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/submissions/{id}/resubmit:
 *   patch:
 *     tags: [Submissions]
 *     summary: Update and resubmit rejected/previous submission (own submission only)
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
 *           schema: { $ref: '#/components/schemas/SubmissionResubmit' }
 *     responses:
 *       200:
 *         description: Resubmitted
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Submission' }
 *       400:
 *         description: Validation failed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       401:
 *         description: Unauthorized
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       403:
 *         description: Not your submission
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 *       404:
 *         description: Submission not found
 *         content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } }
 */
router.patch('/:id/resubmit', validate(resubmitSchema), async (req, res, next) => {
  try {
    const submission = await submissionsService.getById(req.params.id);
    if (!submission) {
      res.status(404).json({ error: { message: 'Submission not found' } });
      return;
    }

    if (submission.userId !== req.user!.id) {
      res.status(403).json({ error: { message: 'You can only resubmit your own submissions' } });
      return;
    }

    if (submission.status === 'approved') {
      res.status(400).json({ error: { message: 'Approved submissions cannot be resubmitted' } });
      return;
    }

    const body = req.body as z.infer<typeof resubmitSchema>;
    const updated = await submissionsService.resubmit(req.params.id, submission.contentItem.id, body);
    await recordAudit(req.user!.id, 'submission.resubmit', 'Submission', submission.id, {
      title: submission.contentItem.title,
      submissionType: updated.submissionType,
    });
    res.json(updated);
  } catch (err: any) {
    if (err.status === 404 || err.status === 400) {
      res.status(err.status).json({ error: { message: err.message } });
      return;
    }
    next(err);
  }
});

export default router;

import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authorize } from '../../middleware/roles.js';
import {
  parseCurriculumFile,
  commitCurriculumFile,
  UnsupportedFileTypeError,
  CommitValidationError,
} from './import.service.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

/**
 * @openapi
 * /api/import/parse:
 *   post:
 *     tags: [Import]
 *     summary: Parse an uploaded curriculum file (.md or .pdf) into schema-shaped preview data
 *     description: >
 *       Parses the uploaded curriculum document into a Course/Module/ContentItem/TopicResource
 *       shape that mirrors the Prisma schema. This is preview-only: the result is returned (and
 *       logged) but nothing is written to the database. A future "commit" endpoint can take this
 *       same shape and persist it once the parsing is trusted.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *             required: [file]
 *     responses:
 *       200:
 *         description: Parsed preview (Course/Module/ContentItem/TopicResource shape) plus any parsing warnings
 *       400:
 *         description: Missing file or unsupported file type
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Insufficient role (orchestrator, manager or admin required)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.post('/parse', authorize('orchestrator', 'manager', 'admin'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({
        error: { message: 'No file uploaded. Send it as multipart/form-data under field "file".' },
      });
      return;
    }

    const result = await parseCurriculumFile(req.file.buffer, req.file.originalname);

    // Preview only — intentionally not persisted. Printed here so it's visible without a DB write.
    console.log(`[import:parse] parsed "${req.file.originalname}":`);
    console.log(JSON.stringify(result, null, 2));

    res.json(result);
  } catch (err) {
    if (err instanceof UnsupportedFileTypeError) {
      res.status(400).json({ error: { message: err.message } });
      return;
    }
    next(err);
  }
});

const commitOptionsSchema = z.object({
  isPublished: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  trackId: z.string().uuid({ message: 'A track is required' }),
});

/**
 * @openapi
 * /api/import/commit:
 *   post:
 *     tags: [Import]
 *     summary: Parse an uploaded curriculum file (.md or .pdf) and write it to the database
 *     description: >
 *       Creates one Course with nested Modules, ContentItems, and TopicResources in a single
 *       atomic write. PDF commits use the same geometric table extraction as /api/import/parse's
 *       preview — check a PDF's preview output first if you're unsure how well it'll map, since
 *       fidelity depends on how closely the file matches the expected table layout (denser/more
 *       irregular PDFs split less cleanly than the simple markdown table format does). The slug
 *       is always derived from the parsed title — there's no override field, so a stray value
 *       from an API client's autofill can't clobber it.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *               isPublished:
 *                 type: string
 *                 enum: ['true', 'false']
 *                 description: Optional — defaults to false (draft)
 *               trackId:
 *                 type: string
 *                 format: uuid
 *                 description: Required — every course must belong to a track
 *             required: [file, trackId]
 *     responses:
 *       201:
 *         description: Created course (with nested modules / content items / resources) plus any parsing warnings
 *       400:
 *         description: Missing file, unsupported file type, invalid options, or nothing parseable in the file
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Insufficient role (orchestrator, manager or admin required)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: A course with that slug already exists
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.post('/commit', authorize('orchestrator', 'manager', 'admin'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({
        error: { message: 'No file uploaded. Send it as multipart/form-data under field "file".' },
      });
      return;
    }

    const parsedOptions = commitOptionsSchema.safeParse(req.body);
    if (!parsedOptions.success) {
      res.status(400).json({
        error: {
          message: 'Validation failed',
          details: parsedOptions.error.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
        },
      });
      return;
    }

    const { course, warnings } = await commitCurriculumFile(
      req.file.buffer,
      req.file.originalname,
      req.user!.id,
      parsedOptions.data,
    );

    console.log(`[import:commit] created course "${course.slug}" from "${req.file.originalname}"`);
    await recordAudit(req.user!.id, 'course.import', 'Course', course.id, {
      slug: course.slug,
      fileName: req.file.originalname,
      warnings: warnings.length,
    });

    res.status(201).json({ course, warnings });
  } catch (err) {
    if (err instanceof CommitValidationError) {
      res.status(400).json({ error: { message: err.message } });
      return;
    }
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

export default router;

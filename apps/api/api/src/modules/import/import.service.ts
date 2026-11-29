import path from 'node:path';
import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma.js';
import { parseMarkdownCurriculum } from './curriculum/markdownParser.js';
import { parsePdfCurriculum } from './curriculum/pdfParser.js';
import type { CurriculumParseResult } from './curriculum/types.js';

export class UnsupportedFileTypeError extends Error {
  constructor(public ext: string) {
    super(`Unsupported file type "${ext || '(none)'}". Only .md, .markdown, and .pdf are supported.`);
  }
}

/** Thrown for any reason a commit can't proceed (wrong file type, nothing parsed, etc). */
export class CommitValidationError extends Error {}

/**
 * Parses an uploaded curriculum file into the Course/Module/ContentItem/TopicResource shape.
 * Preview only — nothing here is written to the database.
 */
export async function parseCurriculumFile(buffer: Buffer, originalName: string): Promise<CurriculumParseResult> {
  const ext = path.extname(originalName).toLowerCase();

  if (ext === '.md' || ext === '.markdown') {
    const { course, warnings } = parseMarkdownCurriculum(buffer.toString('utf-8'), originalName);
    return { sourceFormat: 'markdown', fileName: originalName, course, warnings };
  }

  if (ext === '.pdf') {
    const { course, warnings } = await parsePdfCurriculum(buffer, originalName);
    return { sourceFormat: 'pdf', fileName: originalName, course, warnings };
  }

  throw new UnsupportedFileTypeError(ext);
}

const commitCourseSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  difficulty: true,
  estimatedHours: true,
  isPublished: true,
  trackId: true,
  createdBy: true,
  createdAt: true,
  modules: {
    orderBy: { sortOrder: 'asc' },
    select: {
      id: true,
      title: true,
      description: true,
      sortOrder: true,
      contentItems: {
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          title: true,
          contentType: true,
          body: true,
          sortOrder: true,
          isRequired: true,
          resources: {
            select: { id: true, resourceType: true, title: true, url: true, sourceLabel: true },
          },
        },
      },
    },
  },
} satisfies Prisma.CourseSelect;

type CommittedCourse = Prisma.CourseGetPayload<{ select: typeof commitCourseSelect }>;

const serializeCommitted = (course: CommittedCourse) => ({
  ...course,
  estimatedHours: course.estimatedHours != null ? Number(course.estimatedHours) : null,
});

export interface CommitOverrides {
  isPublished?: boolean;
  /** Required — every imported course must belong to a track, same as a manually created one. */
  trackId: string;
}

/**
 * Parses an uploaded curriculum file (markdown or PDF) and writes it straight to the database as
 * a Course with nested Modules / ContentItems / TopicResources (a single atomic nested create).
 *
 * PDF commits use the same geometric table extraction as `parseCurriculumFile`'s preview — reach
 * for `parseCurriculumFile` first to check a PDF's output before committing it, since PDF fidelity
 * varies with how closely a given file matches the expected table layout (see its `warnings`).
 */
export async function commitCurriculumFile(
  buffer: Buffer,
  originalName: string,
  createdBy: string,
  overrides: CommitOverrides,
) {
  const ext = path.extname(originalName).toLowerCase();

  const parsed =
    ext === '.md' || ext === '.markdown'
      ? parseMarkdownCurriculum(buffer.toString('utf-8'), originalName)
      : ext === '.pdf'
        ? await parsePdfCurriculum(buffer, originalName)
        : null;

  if (!parsed) {
    throw new CommitValidationError(
      `Unsupported file type "${ext || '(none)'}". Only .md, .markdown, and .pdf can be committed.`,
    );
  }

  const { course, warnings } = parsed;

  if (!course.modules.length) {
    throw new CommitValidationError('Nothing to commit: no "Day N" rows were found in this file.');
  }

  const created = await prisma.course.create({
    data: {
      slug: course.slug,
      title: course.title,
      description: course.description ?? undefined,
      difficulty: course.difficulty,
      estimatedHours: course.estimatedHours ?? undefined,
      isPublished: overrides.isPublished ?? false,
      trackId: overrides.trackId,
      createdBy,
      modules: {
        create: course.modules.map((m) => ({
          title: m.title,
          description: m.description ?? undefined,
          sortOrder: m.sortOrder,
          contentItems: {
            create: m.contentItems.map((ci) => ({
              title: ci.title,
              contentType: ci.contentType,
              body: ci.body ?? undefined,
              keyIdeas: ci.keyIdeas ?? undefined,
              topicAtAGlance: ci.topicAtAGlance ?? undefined,
              submissionInstructions: ci.submissionInstructions ?? undefined,
              allowedSubmissionTypes: ci.allowedSubmissionTypes ?? undefined,
              requiresSubmission: !!(ci.allowedSubmissionTypes?.length),
              sortOrder: ci.sortOrder,
              isRequired: ci.isRequired,
              resources: {
                create: ci.resources.map((r) => ({
                  resourceType: r.resourceType,
                  title: r.title,
                  url: r.url,
                  sourceLabel: r.sourceLabel,
                })),
              },
            })),
          },
        })),
      },
    },
    select: commitCourseSelect,
  });

  return { course: serializeCommitted(created), warnings };
}

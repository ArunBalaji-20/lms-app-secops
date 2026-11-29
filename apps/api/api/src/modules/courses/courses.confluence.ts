/**
 * Publishes a course — and its module/topic outline — to Confluence.
 * See ../../lib/confluence.ts for the page tree and the HTTP client.
 *
 * Two entry points:
 *
 *   publishCourseById()  awaited; used by POST /api/courses/:id/publish so the
 *                        caller can be told whether it worked and where it went.
 *   schedulePublish*()   fire-and-forget + debounced; used by the module,
 *                        content-item and resource mutations, which fire in
 *                        bursts while an author builds a course. A course is
 *                        already saved by the time these run, so a Confluence
 *                        outage must never turn a successful edit into an error.
 */

import prisma from '../../lib/prisma.js';
import { ConfluenceError, isConfigured, syncCourse, type SyncResult } from '../../lib/confluence.js';

/** Course + everything the Confluence page renders, in display order. */
const publishSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  difficulty: true,
  estimatedHours: true,
  isPublished: true,
  updatedAt: true,
  deletedAt: true,
  tags: { select: { tag: true }, orderBy: { tag: 'asc' } },
  creator: { select: { displayName: true } },
  track: { select: { title: true, description: true, slug: true } },
  modules: {
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' },
    select: {
      title: true,
      description: true,
      contentItems: {
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: { title: true, contentType: true, url: true, durationMinutes: true, body: true },
      },
    },
  },
} as const;

/**
 * Publishes one course. Resolves with the Confluence page, or null when the
 * integration is switched off. Throws only if Confluence itself rejects it.
 */
export async function publishCourseById(
  courseId: string,
  /**
   * Display name of whoever triggered this, for the "Last updated" row.
   * The Course row has no `updatedBy` column, so the acting user is carried
   * through from the request rather than read back from the database.
   */
  actorName?: string,
): Promise<SyncResult | null> {
  if (!isConfigured()) return null;

  // No `deletedAt: null` filter: a soft-deleted course still publishes, so its
  // page can carry the deletion banner instead of silently going stale.
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: publishSelect,
  });
  if (!course) throw new Error(`Course ${courseId} not found`);

  return syncCourse({
    course: {
      slug: course.slug,
      title: course.title,
      description: course.description,
      difficulty: course.difficulty,
      estimatedHours: course.estimatedHours != null ? Number(course.estimatedHours) : null,
      tags: course.tags.map((t) => t.tag),
      createdByName: course.creator?.displayName ?? 'Unknown',
      updatedAt: (course.deletedAt ?? course.updatedAt)?.toISOString() ?? null,
      updatedByName: actorName ?? null,
      isDeleted: course.deletedAt != null,
      isPublished: course.isPublished,
      modules: course.modules.map((m) => ({
        title: m.title,
        description: m.description,
        contentItems: m.contentItems.map((ci) => ({
          title: ci.title,
          contentType: ci.contentType,
          url: ci.url,
          durationMinutes: ci.durationMinutes,
          body: ci.body,
        })),
      })),
    },
    track: course.track,
  });
}

/* ------------------------------------------------------------------ *
 * Debounced background publishing
 * ------------------------------------------------------------------ */

/**
 * Building a course fires many mutations in a row (add module, add five topics,
 * reorder…). Without coalescing that's one Confluence write — and one page
 * version — per keystroke-sized edit, so each course gets a single timer and
 * only the last edit in a burst actually publishes.
 */
const DEBOUNCE_MS = 4000;
const pending = new Map<string, NodeJS.Timeout>();
/** Last actor seen per course, so a coalesced burst still names someone. */
const lastActor = new Map<string, string>();

export function schedulePublish(courseId: string, actorName?: string): void {
  if (!isConfigured() || !courseId) return;

  if (actorName) lastActor.set(courseId, actorName);

  const existing = pending.get(courseId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    pending.delete(courseId);
    const actor = lastActor.get(courseId);
    lastActor.delete(courseId);
    void publishCourseById(courseId, actor)
      .then((result) => {
        if (result) {
          console.log(
            `[confluence] ${result.created ? 'created' : 'updated'} page for course ${courseId} → ${result.url}`,
          );
        }
      })
      .catch((err) => {
        if (err instanceof ConfluenceError) {
          console.error(
            `[confluence] failed to publish course ${courseId}: ${err.message} — ${err.body}`,
          );
        } else {
          console.error(`[confluence] failed to publish course ${courseId}:`, err);
        }
      });
  }, DEBOUNCE_MS);

  // Don't hold the process open just for a pending publish.
  timer.unref?.();
  pending.set(courseId, timer);
}

/** Module mutations know a moduleId; resolve it to the course that owns it. */
export async function schedulePublishForModule(moduleId: string, actorName?: string): Promise<void> {
  if (!isConfigured()) return;
  const mod = await prisma.module
    .findUnique({ where: { id: moduleId }, select: { courseId: true } })
    .catch(() => null);
  if (mod?.courseId) schedulePublish(mod.courseId, actorName);
}

/** Content-item and resource mutations resolve contentItem → module → course. */
export async function schedulePublishForContentItem(contentItemId: string, actorName?: string): Promise<void> {
  if (!isConfigured()) return;
  const item = await prisma.contentItem
    .findUnique({
      where: { id: contentItemId },
      select: { module: { select: { courseId: true } } },
    })
    .catch(() => null);
  if (item?.module?.courseId) schedulePublish(item.module.courseId, actorName);
}

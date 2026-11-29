/**
 * Confluence Cloud integration — mirrors the course catalog into a page tree:
 *
 *     <space or CONFLUENCE_ROOT_PAGE_ID>
 *       └── DevOps Foundations        (track page, created on demand)
 *             ├── Intro to Kubernetes (course page)
 *             └── Terraform Essentials
 *
 * Note these are Confluence *pages*, not blog posts. Blog posts
 * (POST /wiki/api/v2/blogposts) have no parentId and live in a flat,
 * date-ordered feed, so they cannot express the Track → Course nesting.
 *
 * The whole feature is opt-in: with the env vars unset, `isConfigured()`
 * returns false and every entry point becomes a no-op, so local dev and CI
 * run exactly as they did before.
 *
 * Required env:
 *   CONFLUENCE_BASE_URL    https://your-site.atlassian.net
 *   CONFLUENCE_EMAIL       atlassian account email (the API token's owner)
 *   CONFLUENCE_API_TOKEN   from https://id.atlassian.com/manage-profile/security/api-tokens
 *   CONFLUENCE_SPACE_KEY   e.g. LEARN
 * Optional:
 *   CONFLUENCE_ROOT_PAGE_ID  parent for the track pages (default: space root)
 *   LMS_PUBLIC_URL           used to link each page back to the course
 */

const API = '/wiki/api/v2';

/**
 * Recognises a page this integration owns, so we never overwrite someone's
 * hand-written page that happens to share a title.
 *
 * This deliberately keys off the "Open in LMS" link in the page body rather
 * than a hidden HTML comment: **Confluence strips comments out of storage
 * format**, so a `<!-- marker -->` silently vanishes on save, every page then
 * looks unowned, and each re-publish creates a duplicate instead of updating.
 * The trailing quote pins the match to the full href, so course `intro` does
 * not match a page for course `intro-advanced`.
 */
const ownershipMarker = (slug: string) => `/courses/${encodeURIComponent(slug)}"`;

export interface ConfluenceConfig {
  baseUrl: string;
  email: string;
  apiToken: string;
  spaceKey: string;
  rootPageId?: string;
  lmsPublicUrl: string;
}

/** Warn at most once, so the check can stay on the hot path without spamming. */
let warnedPartial = false;

export function getConfig(): ConfluenceConfig | null {
  const baseUrl = process.env.CONFLUENCE_BASE_URL?.replace(/\/+$/, '');
  const email = process.env.CONFLUENCE_EMAIL;
  const apiToken = process.env.CONFLUENCE_API_TOKEN;
  const spaceKey = process.env.CONFLUENCE_SPACE_KEY;

  const required = {
    CONFLUENCE_BASE_URL: baseUrl,
    CONFLUENCE_EMAIL: email,
    CONFLUENCE_API_TOKEN: apiToken,
    CONFLUENCE_SPACE_KEY: spaceKey,
  };
  const missing = Object.entries(required)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  if (missing.length > 0) {
    // None set at all = the integration simply isn't switched on; stay quiet.
    // Some set = almost certainly a misconfiguration, so say so once rather
    // than silently doing nothing.
    if (missing.length < Object.keys(required).length && !warnedPartial) {
      warnedPartial = true;
      console.warn(
        `[confluence] partially configured — missing ${missing.join(', ')}. ` +
          'Course publishing to Confluence is DISABLED; the portal is unaffected.',
      );
    }
    return null;
  }

  // Re-assert for the type checker: `missing` being empty proves these are set,
  // but that reasoning doesn't narrow the types on its own.
  if (!baseUrl || !email || !apiToken || !spaceKey) return null;

  return {
    baseUrl,
    email,
    apiToken,
    spaceKey,
    rootPageId: process.env.CONFLUENCE_ROOT_PAGE_ID || undefined,
    lmsPublicUrl: (process.env.LMS_PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
  };
}

export const isConfigured = () => getConfig() !== null;

/** Anything non-2xx from Confluence, with the body kept for the log line. */
export class ConfluenceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
    this.name = 'ConfluenceError';
  }
}

async function call<T>(
  cfg: ConfluenceConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString('base64');

  // Don't let a hanging Confluence keep a socket (or a test run) open forever.
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ConfluenceError(
      `Confluence ${init.method ?? 'GET'} ${path} failed with ${res.status}`,
      res.status,
      body.slice(0, 500),
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/* ------------------------------------------------------------------ *
 * Space + page primitives (Confluence Cloud REST v2)
 * ------------------------------------------------------------------ */

interface PageSummary {
  id: string;
  title: string;
  version?: { number: number };
  body?: { storage?: { value: string } };
}

/** v2 addresses spaces by numeric id, but a space KEY is what humans know. */
let spaceIdCache: { key: string; id: string } | null = null;

async function resolveSpaceId(cfg: ConfluenceConfig): Promise<string> {
  if (spaceIdCache?.key === cfg.spaceKey) return spaceIdCache.id;

  const data = await call<{ results: { id: string; key: string }[] }>(
    cfg,
    `${API}/spaces?keys=${encodeURIComponent(cfg.spaceKey)}`,
  );
  const space = data.results?.[0];
  if (!space) throw new Error(`Confluence space "${cfg.spaceKey}" not found or not visible`);

  spaceIdCache = { key: cfg.spaceKey, id: space.id };
  return space.id;
}

/** Page titles are unique per space, so title is a usable lookup key. */
async function findPageByTitle(
  cfg: ConfluenceConfig,
  spaceId: string,
  title: string,
): Promise<PageSummary | null> {
  const qs = new URLSearchParams({
    'space-id': spaceId,
    title,
    'body-format': 'storage',
    limit: '1',
  });
  const data = await call<{ results: PageSummary[] }>(cfg, `${API}/pages?${qs}`);
  return data.results?.[0] ?? null;
}

/**
 * Renders Markdown into Confluence storage format using Confluence's own
 * converter, so the markup is always exactly what this instance expects.
 */
async function markdownToStorage(cfg: ConfluenceConfig, markdown: string): Promise<string> {
  const res = await call<{ value: string }>(cfg, '/wiki/rest/api/contentbody/convert/storage', {
    method: 'POST',
    body: JSON.stringify({ value: markdown, representation: 'markdown' }),
  });
  return res.value;
}

async function createPage(
  cfg: ConfluenceConfig,
  input: { spaceId: string; title: string; parentId?: string; value: string },
): Promise<PageSummary> {
  return call<PageSummary>(cfg, `${API}/pages`, {
    method: 'POST',
    body: JSON.stringify({
      spaceId: input.spaceId,
      status: 'current',
      title: input.title,
      ...(input.parentId ? { parentId: input.parentId } : {}),
      body: { representation: 'storage', value: input.value },
    }),
  });
}

async function updatePage(
  cfg: ConfluenceConfig,
  input: { id: string; title: string; value: string; currentVersion: number },
): Promise<PageSummary> {
  return call<PageSummary>(cfg, `${API}/pages/${input.id}`, {
    method: 'PUT',
    body: JSON.stringify({
      id: input.id,
      status: 'current',
      title: input.title,
      body: { representation: 'storage', value: input.value },
      version: { number: input.currentVersion + 1, message: 'Updated by LMS' },
    }),
  });
}

/* ------------------------------------------------------------------ *
 * Page content
 *
 * The page is composed as **Markdown** and handed to Confluence's own renderer
 * (`POST /wiki/rest/api/contentbody/convert/storage`, representation
 * `markdown`) rather than being hand-built as XHTML. Confluence's converter is
 * authoritative about its own storage format, so this can't drift from it or
 * emit markup the API rejects with a 500.
 *
 * Topic bodies are already Markdown in the database, so they go in verbatim —
 * only their heading levels are shifted so they nest under the page's own
 * headings instead of restarting at `#`.
 * ------------------------------------------------------------------ */

/** Escapes the characters that would break out of a GFM table cell. */
const cell = (text: string): string => text.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();

/**
 * Shifts every ATX heading down `by` levels, capped at 6.
 *
 * A topic body typically starts at `# Title`; left alone that would render as
 * an `<h1>` mid-page and outrank the course's own structure.
 */
function demoteHeadings(md: string, by: number): string {
  return md.replace(/^(#{1,6})(\s)/gm, (_m, hashes: string, space: string) =>
    '#'.repeat(Math.min(hashes.length + by, 6)) + space,
  );
}

function trackPageMarkdown(track: { title: string; description: string | null }): string {
  return [
    track.description?.trim() ?? '',
    '',
    'Courses in this track are published as child pages below.',
  ].join('\n');
}

export interface CoursePageContentItem {
  title: string;
  contentType: string;
  /** Video / doc link for the topic, when it has one. */
  url: string | null;
  durationMinutes: number | null;
  /** The topic's Markdown content — rendered into the page as-is. */
  body: string | null;
}

export interface CoursePageModule {
  title: string;
  description: string | null;
  contentItems: CoursePageContentItem[];
}

export interface CoursePageInput {
  slug: string;
  title: string;
  description: string | null;
  difficulty: string;
  estimatedHours: number | null;
  tags: string[];
  createdByName: string;
  isPublished: boolean;
  /** In sortOrder. Empty for a course whose modules haven't been added yet. */
  modules: CoursePageModule[];
  /** ISO timestamp of the course's last change, for the "Last updated" row. */
  updatedAt: string | null;
  /** Who made that change. Falls back to the creator when unknown. */
  updatedByName: string | null;
  /** Soft-deleted in the LMS: the page keeps its content but gets a banner. */
  isDeleted: boolean;
}

/**
 * Closes a code fence a topic body left open.
 *
 * Bodies are concatenated into one document, so a single unclosed ``` doesn't
 * just break its own topic — it swallows every heading and paragraph after it
 * until the *next* body happens to open one, turning half the page into a code
 * block. Balancing per body keeps one malformed topic from corrupting the rest.
 */
function balanceFences(md: string): string {
  const fences = (md.match(/^\s{0,3}```/gm) ?? []).length;
  return fences % 2 === 0 ? md : `${md}\n\`\`\``;
}

/** Human-readable UTC stamp, e.g. "28 Sep 2026, 14:03 UTC". */
function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hour12: false,
  })} UTC`;
}

/** The whole course page, as Markdown, for Confluence to render. */
function coursePageMarkdown(cfg: ConfluenceConfig, course: CoursePageInput): string {
  const lmsUrl = `${cfg.lmsPublicUrl}/courses/${encodeURIComponent(course.slug)}`;
  const out: string[] = [];

  // Deletion banner sits above everything, so it's the first thing a reader sees.
  // The content below it is deliberately left intact.
  if (course.isDeleted) {
    out.push(
      `> ### \u26a0\ufe0f Deleted from the LMS`,
      `>`,
      `> This course was deleted${course.updatedAt ? ` on ${stamp(course.updatedAt)}` : ''}` +
        `${course.updatedByName ? ` by ${course.updatedByName}` : ''}.` +
        ` It is no longer available at the link below. This page is kept for reference.`,
      '',
    );
  }

  if (course.description?.trim()) out.push(course.description.trim(), '');

  const rows: [string, string][] = [
    ['Status', course.isDeleted ? 'Deleted from the LMS' : course.isPublished ? 'Published' : 'Draft'],
    ['Difficulty', course.difficulty],
  ];
  if (course.estimatedHours != null) rows.push(['Estimated hours', String(course.estimatedHours)]);
  if (course.tags.length) rows.push(['Tags', course.tags.join(', ')]);
  rows.push(['Author', course.createdByName]);
  if (course.updatedAt) {
    rows.push([
      'Last updated',
      `${stamp(course.updatedAt)}${course.updatedByName ? ` by ${course.updatedByName}` : ''}`,
    ]);
  }
  rows.push(['Open in LMS', lmsUrl]);

  out.push('|  |  |', '| --- | --- |');
  for (const [k, v] of rows) out.push(`| **${cell(k)}** | ${cell(v)} |`);
  out.push('');

  out.push('## Course outline', '');

  if (course.modules.length === 0) {
    out.push('_No modules have been added yet._');
    return out.join('\n');
  }

  const topicCount = course.modules.reduce((n, m) => n + m.contentItems.length, 0);
  out.push(
    `${course.modules.length} module${course.modules.length === 1 ? '' : 's'} · ` +
      `${topicCount} topic${topicCount === 1 ? '' : 's'}`,
    '',
  );

  course.modules.forEach((m, i) => {
    out.push(`### ${i + 1}. ${m.title}`, '');
    if (m.description?.trim()) out.push(balanceFences(m.description.trim()), '');

    if (m.contentItems.length === 0) {
      out.push('_No topics in this module yet._', '');
      return;
    }

    for (const ci of m.contentItems) {
      const meta = [ci.contentType, ci.durationMinutes != null ? `${ci.durationMinutes} min` : null]
        .filter(Boolean)
        .join(' · ');
      out.push(`#### ${ci.title}${meta ? ` _(${meta})_` : ''}`, '');
      if (ci.url) out.push(`[${ci.url}](${ci.url})`, '');
      if (ci.body?.trim()) {
        // #### above, so the body's own `#` starts at `#####`.
        out.push(balanceFences(demoteHeadings(ci.body.trim(), 4)), '');
      } else if (!ci.url) {
        out.push('_No content yet._', '');
      }
    }
  });

  return out.join('\n');
}

export interface SyncInput {
  course: CoursePageInput;
  /** null for a course that belongs to no track — it lands at the root instead. */
  track: { title: string; description: string | null; slug: string } | null;
}

export interface SyncResult {
  pageId: string;
  url: string;
  created: boolean;
}

/**
 * Publishes one course as a page under its track's page, creating the track
 * page first if it doesn't exist yet.
 *
 * Idempotent: re-running updates the existing page rather than duplicating it.
 * A same-titled page that this integration did NOT create is never overwritten —
 * the course page gets a slug-suffixed title instead.
 */
export async function syncCourse(input: SyncInput): Promise<SyncResult> {
  const cfg = getConfig();
  if (!cfg) throw new Error('Confluence is not configured');

  const spaceId = await resolveSpaceId(cfg);

  // 1. The track page is the parent. No track → publish at the configured root.
  let parentId = cfg.rootPageId;
  if (input.track) {
    const existing = await findPageByTitle(cfg, spaceId, input.track.title);
    if (existing) {
      parentId = existing.id;
    } else {
      const page = await createPage(cfg, {
        spaceId,
        title: input.track.title,
        parentId: cfg.rootPageId,
        value: await markdownToStorage(cfg, trackPageMarkdown(input.track)),
      });
      parentId = page.id;
    }
  }

  // 2. The course page itself.
  const value = await markdownToStorage(cfg, coursePageMarkdown(cfg, input.course));
  const existing = await findPageByTitle(cfg, spaceId, input.course.title);

  // Only reuse a page we recognise as ours; otherwise sidestep the collision.
  const isOurs =
    existing?.body?.storage?.value?.includes(ownershipMarker(input.course.slug)) ?? false;

  let page: PageSummary;
  let created: boolean;

  if (existing && isOurs) {
    page = await updatePage(cfg, {
      id: existing.id,
      title: existing.title,
      value,
      currentVersion: existing.version?.number ?? 1,
    });
    created = false;
  } else {
    page = await createPage(cfg, {
      spaceId,
      title: existing ? `${input.course.title} (${input.course.slug})` : input.course.title,
      parentId,
      value,
    });
    created = true;
  }

  return {
    pageId: page.id,
    url: `${cfg.baseUrl}/wiki/spaces/${cfg.spaceKey}/pages/${page.id}`,
    created,
  };
}

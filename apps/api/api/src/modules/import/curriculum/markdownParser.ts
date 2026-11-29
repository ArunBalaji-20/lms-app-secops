import type { ParsedCourse, ParsedModule, ParsedContentItem, ParsedResource } from './types.js';
import { deriveTitleFromUrl, extractLinks, resourceTypeForUrl, sourceLabelForUrl } from './urlExtract.js';

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Links from one cell, typed by the column they came from rather than by their
 * URL. The "Video links" column always produces `video` resources (the portal
 * embeds those); "References" carries docs/blogs/articles.
 */
function linksToResources(text: string, forceType?: string): ParsedResource[] {
  return extractLinks(text).map((l) => {
    const resourceType = forceType ?? resourceTypeForUrl(l.url);
    // A bare video URL derives a useless title from its path ("watch", or a
    // Vimeo id). Only markdown links carry a real one, so fall back to a label
    // that reads properly in the portal.
    const hasRealTitle = l.title !== deriveTitleFromUrl(l.url);
    const title =
      resourceType === 'video' && !hasRealTitle ? 'Video walkthrough' : l.title || l.url;
    return { resourceType, title, url: l.url, sourceLabel: sourceLabelForUrl(l.url) };
  });
}

/** Column indices the parser cares about, resolved from the header row. */
interface ColumnMap {
  module: number;
  topic: number;
  description: number;
  references: number;
  video: number;
  keyIdeas: number;
  tldr: number;
  submission: number;
}

/**
 * Links for one row, honouring the column split. With no recognisable
 * References or Video column it scans the whole row, so files written before
 * the Video links column keep importing exactly as they did.
 */
function rowResources(row: string[], cols: ColumnMap): ParsedResource[] {
  if (cols.references === -1 && cols.video === -1) {
    return linksToResources(row.join(' '));
  }

  const out: ParsedResource[] = [];
  if (cols.video !== -1) mergeResources(out, linksToResources(row[cols.video] ?? '', 'video'));
  if (cols.references !== -1) mergeResources(out, linksToResources(row[cols.references] ?? ''));

  // Stray cells (a row with extra "|" separators) still contribute, so a
  // malformed row costs a warning rather than its links. Named content columns
  // (module, topic, description, key ideas, tl;dr) are excluded — they're not links.
  const known = new Set([cols.references, cols.video, cols.module, cols.topic, cols.description, cols.keyIdeas, cols.tldr, cols.submission].filter((i) => i !== -1));
  row.forEach((cell, i) => {
    if (i > 2 && !known.has(i)) mergeResources(out, linksToResources(cell));
  });
  return out;
}

function mergeResources(target: ParsedResource[], incoming: ParsedResource[]) {
  const seen = new Set(target.map((r) => r.url));
  for (const r of incoming) {
    if (!seen.has(r.url)) {
      target.push(r);
      seen.add(r.url);
    }
  }
}

function parseTableRow(line: string): string[] {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  // A `\|` inside a cell is GFM's own escape for a literal pipe — split only on unescaped ones,
  // then unescape what's left so the cell gets the real `|` character back.
  return inner.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.every((c) => /^:?-+:?$/.test(c || '-'));
}

/** Parse `- idea1<br>- idea2` back into `string[]`. */
function parseKeyIdeasCell(cell: string): string[] | undefined {
  if (!cell.trim()) return undefined;
  const parts = cell.split(/<br\s*\/?>/i).map((s) => s.replace(/^-\s*/, '').trim()).filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

/** Parse `{refresher}` or `{refresher}<br>[analogy] {analogy}` back into the object shape. */
function parseTldrCell(cell: string): { refresher?: string; analogy?: string } | undefined {
  if (!cell.trim()) return undefined;
  const parts = cell.split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);
  const result: { refresher?: string; analogy?: string } = {};
  for (const part of parts) {
    const analogyMatch = part.match(/^\[analogy\]\s*(.*)/i);
    if (analogyMatch) {
      result.analogy = analogyMatch[1].trim();
    } else if (!result.refresher) {
      result.refresher = part;
    }
  }
  return result.refresher || result.analogy ? result : undefined;
}

/**
 * Parse `[submit: gitlab_url, text]<br>Instruction text` back into
 * `{ allowedSubmissionTypes, submissionInstructions }`.
 */
function parseSubmissionCell(cell: string): { allowedSubmissionTypes?: string[]; submissionInstructions?: string } | undefined {
  if (!cell.trim()) return undefined;
  const parts = cell.split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);
  const result: { allowedSubmissionTypes?: string[]; submissionInstructions?: string } = {};
  const remaining: string[] = [];
  for (const part of parts) {
    const typesMatch = part.match(/^\[submit:\s*(.*?)\]/i);
    if (typesMatch) {
      result.allowedSubmissionTypes = typesMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    } else {
      remaining.push(part);
    }
  }
  if (remaining.length > 0) result.submissionInstructions = remaining.join(' ');
  return result.allowedSubmissionTypes || result.submissionInstructions ? result : undefined;
}

/**
 * Parses a "curriculum table" markdown doc (# Title, intro text, then a
 * | Day | Topic | Description | References | table) into the Course/Module/
 * ContentItem/TopicResource shape. Handles rowspan-style continuation rows
 * (blank/numbered leading cell = more detail for the current content item;
 * a non-empty, non-numbered leading cell = a new sub-topic in the same day).
 */
export function parseMarkdownCurriculum(
  content: string,
  fileName: string,
): { course: ParsedCourse; warnings: string[] } {
  const warnings: string[] = [];
  const lines = content.split(/\r?\n/);

  const tableLineIdx = lines.findIndex((l) => l.trim().startsWith('|'));
  const titleLine = lines.find((l) => l.trim().startsWith('# '));
  const title = titleLine ? titleLine.replace(/^#+\s*/, '').trim() : fileName.replace(/\.(md|markdown)$/i, '');

  const introLines = (tableLineIdx > -1 ? lines.slice(0, tableLineIdx) : lines)
    .filter((l) => l.trim() && !l.trim().startsWith('# '))
    .map((l) => l.trim());
  const description = introLines.length ? introLines.join('\n').slice(0, 2000) : null;

  const course: ParsedCourse = {
    title,
    slug: slugify(title),
    description,
    difficulty: 'beginner',
    estimatedHours: null,
    tags: [],
    modules: [],
  };

  if (tableLineIdx === -1) {
    warnings.push('No markdown table found — could not extract day-by-day curriculum structure.');
    return { course, warnings };
  }

  const tableLines = lines.slice(tableLineIdx).filter((l) => l.trim().startsWith('|'));
  const rows = tableLines.map(parseTableRow);
  const dataRows = rows.slice(1).filter((r) => !isSeparatorRow(r));

  // Soft template check: the import still runs whatever the headings say, but a
  // file that drifted from the downloadable template is flagged on the review
  // step so the author can fix it before anything is written.
  const EXPECTED_COLUMNS = ['module', 'topic', 'description', 'references', 'video links', 'key ideas', 'tl;dr', 'submission'];
  const header = (rows[0] ?? []).map((c) => c.trim().toLowerCase());
  if (header.length) {
    const missing = EXPECTED_COLUMNS.filter((c) => !header.includes(c));
    if (missing.length) {
      warnings.push(
        `Table headings don't match the course template — missing ${missing
          .map((c) => `"${c.replace(/^./, (x) => x.toUpperCase())}"`)
          .join(', ')}. Found: ${header.filter(Boolean).join(' | ') || '(none)'}. ` +
          'Download the template and keep its five columns to import reliably.',
      );
    } else if (header.length > EXPECTED_COLUMNS.length) {
      warnings.push(
        `The table has ${header.length} columns; the template has 4 ` +
          '(Day, Topic, Description, References). Extra columns are ignored.',
      );
    }
  }

  // Resolved by name so column order doesn't matter, and a file written before
  // the Video links / Key Ideas / TL;DR columns still parses (index -1).
  const findCol = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const cols: ColumnMap = {
    module: findCol('module', 'module title', 'section'),
    topic: findCol('topic'),
    description: findCol('description'),
    references: findCol('references', 'reference'),
    video: findCol('video links', 'video link', 'videos', 'video'),
    keyIdeas: findCol('key ideas', 'key idea', 'keyideas'),
    tldr: findCol('tl;dr', 'tldr', 'tl dr', 'summary'),
    submission: findCol('submission', 'submit', 'lab'),
  };
  // Fall back to positional indices for older files without named topic/description columns.
  const topicIdx = cols.topic !== -1 ? cols.topic : 1;
  const descIdx = cols.description !== -1 ? cols.description : (cols.topic !== -1 ? cols.topic + 1 : 2);

  // Track modules by their title key (new format) or day number (old format).
  const modulesByKey = new Map<string, ParsedModule>();
  let currentModule: ParsedModule | null = null;
  let currentItem: ParsedContentItem | null = null;

  /** Build a content item from the current row. */
  function makeItem(title: string, row: string[]): ParsedContentItem {
    const bodyParts: string[] = [];
    if ((row[descIdx] ?? '').trim()) bodyParts.push(row[descIdx].trim());
    const sub = cols.submission !== -1 ? parseSubmissionCell(row[cols.submission] ?? '') : undefined;
    return {
      title,
      contentType: 'markdown',
      body: bodyParts.join('\n\n') || null,
      keyIdeas: cols.keyIdeas !== -1 ? parseKeyIdeasCell(row[cols.keyIdeas] ?? '') : undefined,
      topicAtAGlance: cols.tldr !== -1 ? parseTldrCell(row[cols.tldr] ?? '') : undefined,
      submissionInstructions: sub?.submissionInstructions,
      allowedSubmissionTypes: sub?.allowedSubmissionTypes,
      sortOrder: currentModule!.contentItems.length,
      isRequired: true,
      resources: rowResources(row, cols),
    };
  }

  for (const row of dataRows) {
    const cell0 = (row[0] ?? '').trim();

    if (cols.module !== -1) {
      // ── New format: Module column drives structure ──────────────────────
      const moduleCell = (row[cols.module] ?? '').trim();
      const topicCell = (row[topicIdx] ?? '').trim();

      if (moduleCell) {
        // New module + first topic
        let mod = modulesByKey.get(moduleCell);
        if (!mod) {
          mod = { title: moduleCell, description: null, sortOrder: modulesByKey.size, contentItems: [] };
          modulesByKey.set(moduleCell, mod);
        }
        currentModule = mod;
        if (topicCell) {
          currentItem = makeItem(topicCell, row);
          currentModule.contentItems.push(currentItem);
        }
        continue;
      }

      if (topicCell && currentModule) {
        // New topic in the same module
        currentItem = makeItem(topicCell, row);
        currentModule.contentItems.push(currentItem);
        continue;
      }

      // Both module and topic are empty → text continuation for current item
      if (currentItem) {
        const descText = (row[descIdx] ?? '').trim();
        if (descText) {
          currentItem.body = [currentItem.body, descText].filter(Boolean).join('\n\n');
        }
        mergeResources(currentItem.resources, rowResources(row, cols));
      }
      continue;
    }

    // ── Old format: "Day N" in cell0 drives structure ──────────────────────
    const dayMatch = cell0.match(/^Day\s*(\d+)/i);

    if (dayMatch) {
      const dayNum = parseInt(dayMatch[1], 10);
      const key = `day-${dayNum}`;
      let mod = modulesByKey.get(key);
      if (!mod) {
        mod = { title: `Day ${dayNum}`, description: null, sortOrder: dayNum, contentItems: [] };
        modulesByKey.set(key, mod);
      }
      currentModule = mod;

      const itemTitle = (row[topicIdx] ?? '').trim() || `Day ${dayNum}`;
      currentItem = makeItem(itemTitle, row);
      currentModule.contentItems.push(currentItem);
      continue;
    }

    const isContinuation = cell0 === '' || /^\d+\.\s/.test(cell0);

    if (isContinuation) {
      if (!currentItem) {
        warnings.push('Found a continuation row before any "Day N" row — skipped it.');
        continue;
      }
      const extraText = row
        .filter((c) => c.trim() && !/^https?:\/\//i.test(c.trim()))
        .map((c) => c.trim());
      if (extraText.length) {
        currentItem.body = [currentItem.body, ...extraText].filter(Boolean).join('\n\n');
      }
      mergeResources(currentItem.resources, rowResources(row, cols));
      continue;
    }

    // Non-empty, non-Day leading cell: new sub-topic within the current module.
    if (!currentModule) {
      warnings.push(`Found row "${cell0}" before any "Day N" row — skipped it.`);
      continue;
    }
    currentItem = makeItem(cell0, row);
    currentModule.contentItems.push(currentItem);
  }

  course.modules = Array.from(modulesByKey.values()).sort((a, b) => a.sortOrder - b.sortOrder);

  // A data row with more cells than the header means stray `|` separators — most
  // often several links typed as separate columns instead of one References cell.
  // It still parses (links are read from the whole row), but it isn't the
  // template's shape, so flag it rather than let the file drift.
  if (header.length) {
    const ragged = dataRows.filter((r) => r.length > header.length).length;
    if (ragged > 0) {
      warnings.push(
        `${ragged} row${ragged === 1 ? '' : 's'} ha${ragged === 1 ? 's' : 've'} more cells than the ` +
          `${header.length} table headings — check for extra "|" separators. ` +
          'Multiple links belong in the single References cell, separated by spaces.',
      );
    }
  }

  // Videos belong in the Video links column — that's what the portal embeds.
  // A video URL under References would render as a plain link instead.
  if (cols.references !== -1) {
    const misplaced = dataRows.reduce(
      (n, row) =>
        n +
        extractLinks(row[cols.references] ?? '').filter(
          (l) => resourceTypeForUrl(l.url) === 'video',
        ).length,
      0,
    );
    if (misplaced > 0) {
      warnings.push(
        `${misplaced} video link${misplaced === 1 ? '' : 's'} found in the References column. ` +
          'Move them to "Video links" so they embed in the portal — References is for docs, ' +
          'blogs and articles.',
      );
    }
  }

  // Resources are deduped by URL, which is right for a link repeated across rows
  // but looks like data loss when someone pastes the same URL several times into
  // one References cell. Report it instead of dropping them silently.
  const rawUrlCount = dataRows.reduce(
    (n, row) => n + (row.join(' ').match(/https?:\/\/[^\s<>()[\]|]+/g) ?? []).length,
    0,
  );
  const keptUrlCount = course.modules.reduce(
    (n, m) => n + m.contentItems.reduce((k, i) => k + i.resources.length, 0),
    0,
  );
  if (rawUrlCount > keptUrlCount) {
    const dropped = rawUrlCount - keptUrlCount;
    warnings.push(
      `${dropped} duplicate link${dropped === 1 ? '' : 's'} ignored — ` +
        `${rawUrlCount} links were found but only ${keptUrlCount} ` +
        `point${keptUrlCount === 1 ? 's' : ''} somewhere different. ` +
        'Each resource needs its own URL.',
    );
  }

  if (!course.modules.length) {
    warnings.push('A table was found but no rows matched the expected "Day N" pattern — nothing was extracted.');
  }

  return { course, warnings };
}

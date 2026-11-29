import pdfParse from 'pdf-parse';
import type { ParsedCourse, ParsedModule, ParsedContentItem } from './types.js';
import { extractLinks, resourceTypeForUrl, sourceLabelForUrl } from './urlExtract.js';
import { extractCurriculumTable, type ExtractedRow } from './pdfTableExtractor.js';

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function linksToResources(text: string) {
  return extractLinks(text).map((l) => ({
    resourceType: resourceTypeForUrl(l.url),
    title: l.title || l.url,
    url: l.url,
    sourceLabel: sourceLabelForUrl(l.url),
  }));
}

function splitChunk(chunk: string): { itemTitle: string; body: string } {
  const cleaned = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
  const listMarkerIdx = chunk.search(/\n?1\.\s/);

  if (listMarkerIdx > 0) {
    return { itemTitle: cleaned(chunk.slice(0, listMarkerIdx)).slice(0, 150), body: chunk.trim() };
  }
  const firstLine = chunk.split('\n').find((l) => l.trim()) ?? '';
  return { itemTitle: firstLine.trim().slice(0, 150), body: chunk.trim() };
}

function chunksToModules(text: string, matches: RegExpMatchArray[]): ParsedModule[] {
  const modulesByDay = new Map<number, ParsedModule>();

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const dayNum = parseInt(m[1], 10);
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > 60) continue;

    const start = m.index! + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : text.length;
    const chunk = text.slice(start, end).trim();
    const { itemTitle, body } = splitChunk(chunk);

    let mod = modulesByDay.get(dayNum);
    if (!mod) {
      mod = { title: `Day ${dayNum}`, description: null, sortOrder: dayNum, contentItems: [] };
      modulesByDay.set(dayNum, mod);
    }

    const item: ParsedContentItem = {
      title: itemTitle || `Day ${dayNum}`,
      contentType: 'markdown',
      body: body || null,
      sortOrder: mod.contentItems.length,
      isRequired: true,
      resources: linksToResources(chunk),
    };
    mod.contentItems.push(item);
  }

  return Array.from(modulesByDay.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

function rowsToModules(rows: ExtractedRow[]): ParsedModule[] {
  const modulesByDay = new Map<number, ParsedModule>();
  let current: ParsedModule | null = null;

  for (const row of rows) {
    if (row.day !== null) {
      current = modulesByDay.get(row.day) ?? null;
      if (!current) {
        current = { title: `Day ${row.day}`, description: null, sortOrder: row.day, contentItems: [] };
        modulesByDay.set(row.day, current);
      }
    }
    if (!current) continue; // no Day marker seen yet — shouldn't happen, but guard anyway

    current.contentItems.push({
      title: row.topic || current.title,
      contentType: 'markdown',
      body: row.description || null,
      sortOrder: current.contentItems.length,
      isRequired: true,
      resources: row.resources,
    });
  }

  return Array.from(modulesByDay.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Parses a curriculum PDF into the Course/Module/ContentItem/TopicResource shape.
 *
 * Primary path: geometric table extraction (`extractCurriculumTable`), which reads each glyph's
 * real position to separate Day/Topic/Description/References into true columns and pulls resource
 * URLs straight from the PDF's link annotations — giving PDF output the same level of detail as
 * markdown input for the table layout these curriculum docs actually use.
 *
 * Fallback path: if that table structure isn't found (a PDF that doesn't match the expected
 * layout), falls back to the older best-effort text-flow heuristic below, which can't reliably
 * separate columns or recover most resource links.
 */
export async function parsePdfCurriculum(
  buffer: Buffer,
  fileName: string,
): Promise<{ course: ParsedCourse; warnings: string[] }> {
  const geometric = await extractCurriculumTable(buffer);

  if (geometric.confident) {
    const title = geometric.title || fileName.replace(/\.pdf$/i, '');
    const course: ParsedCourse = {
      title,
      slug: slugify(title),
      description: geometric.introText.slice(0, 2000) || null,
      difficulty: 'beginner',
      estimatedHours: null,
      tags: [],
      modules: rowsToModules(geometric.rows),
    };

    const warnings = [...geometric.warnings];
    const totalResources = geometric.rows.reduce((n, r) => n + r.resources.length, 0);
    if (totalResources === 0) {
      warnings.push(
        'No hyperlink annotations were found in this PDF, so no resource links could be recovered (columns were still split correctly).',
      );
    }
    return { course, warnings };
  }

  return parsePdfCurriculumTextFlow(buffer, fileName, geometric.warnings);
}

/**
 * Best-effort fallback for PDFs that don't match the expected "Day | Topic | ..." table layout.
 * Text extraction has no table structure — columns are flattened into a single text stream — so
 * this only reliably recovers day boundaries (via literal "Day N" markers, or a leading-digit
 * fallback) and keeps each day's text whole rather than guessing at column splits.
 */
async function parsePdfCurriculumTextFlow(
  buffer: Buffer,
  fileName: string,
  extraWarnings: string[],
): Promise<{ course: ParsedCourse; warnings: string[] }> {
  const warnings: string[] = [
    ...extraWarnings,
    'Falling back to text-flow parsing: Day/Topic/Description/References columns cannot be reliably split apart. Each detected day is kept as one content item with its full text in "body".',
    'Hyperlink URLs behind plain-text labels are usually not present in a PDF\'s text layer, so few or no resource links may be recovered — only literal URLs printed as visible text will show up.',
  ];

  const data = await pdfParse(buffer);
  const text = data.text.replace(/\r\n/g, '\n');
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = lines[0] || fileName.replace(/\.pdf$/i, '');

  const course: ParsedCourse = {
    title,
    slug: slugify(title),
    description: lines.slice(1, 6).join(' ').slice(0, 2000) || null,
    difficulty: 'beginner',
    estimatedHours: null,
    tags: [],
    modules: [],
  };

  const dayMatches = [...text.matchAll(/\bDay\s+(\d{1,2})(?!\d)/g)];
  const distinctPrimaryDays = new Set(dayMatches.map((m) => parseInt(m[1], 10)));

  // Require at least 2 distinct days before trusting this signal — a single match is often a
  // false positive from a stray "Day N" mention inside a task description (e.g. "Expose Day 3's
  // deployment..."), not an actual table structure.
  if (distinctPrimaryDays.size >= 2) {
    course.modules = chunksToModules(text, dayMatches);
    return { course, warnings };
  }

  warnings.push(
    'No reliable "Day N" table structure found — falling back to a leading-digit heuristic (a bare number followed by a capital letter), which is lower-confidence and more likely to mis-split.',
  );
  const fallbackMatches = [...text.matchAll(/(?:^|\n)(\d{1,2})(?=[A-Z])/g)];
  course.modules = chunksToModules(text, fallbackMatches);

  if (!course.modules.length) {
    warnings.push('Could not detect any day boundaries in this PDF — nothing was extracted.');
  }

  return { course, warnings };
}

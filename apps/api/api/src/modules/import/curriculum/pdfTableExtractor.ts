import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ParsedResource } from './types.js';
import { resourceTypeForUrl, sourceLabelForUrl, deriveTitleFromUrl } from './urlExtract.js';

/**
 * Geometric (position-aware) extractor for the "Day | Topic | Description | References"-style
 * table used across the curriculum PDFs. Unlike plain text extraction — which flattens all
 * columns into one text stream with no way to tell them apart — this reads each glyph's real
 * (x, y) position, buckets text into columns by x, and buckets lines into table rows by
 * tracking the "Day" column and the "Topic" column opening/closing. It also reads the PDF's
 * link annotations directly, which carry the real target URL behind a plain-text label like
 * "AWS Provider - Terraform Registry" — something the text layer alone can never recover.
 */

interface RawLine {
  page: number;
  y: number;
  cells: { x: number; width: number; str: string }[];
}

interface LinkAnnotation {
  url: string;
  y0: number;
  y1: number;
  page: number;
}

export interface ExtractedRow {
  /** Day number this row belongs to, or null if it's a continuation/sub-topic of the current day. */
  day: number | null;
  topic: string;
  description: string;
  referencesText: string;
  resources: ParsedResource[];
}

export interface TableExtractionResult {
  title: string;
  introText: string;
  rows: ExtractedRow[];
  /** True when a "Day ..." table header was actually found and rows were extracted from it. */
  confident: boolean;
  warnings: string[];
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Groups items into column start-edges using the true visual gap (end of one glyph run to the
 * start of the next), not just the difference between start positions — a header word can render
 * as multiple glyph runs with an oddly wide gap between them (seen in practice with "Description"
 * splitting into "Descr" + "iption"), and comparing start positions alone mistakes that for a
 * real column boundary.
 */
function clusterColumnEdges(items: { x: number; width: number }[], gapThreshold = 15): number[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const edges: number[] = [];
  let lastEnd = -Infinity;
  for (const it of sorted) {
    if (it.x - lastEnd > gapThreshold) edges.push(Math.round(it.x));
    lastEnd = Math.max(lastEnd, it.x + it.width);
  }
  return edges;
}

function columnIndexFor(x: number, edges: number[]): number {
  let idx = 0;
  for (let i = 0; i < edges.length; i++) {
    if (x >= edges[i] - 5) idx = i;
  }
  return idx;
}

function matchResources(
  lines: { page: number; y: number }[],
  annotations: LinkAnnotation[],
  fallbackTitle: string,
): ParsedResource[] {
  const seen = new Set<string>();
  const matched: string[] = [];
  for (const a of annotations) {
    const onThisRow = lines.some((l) => l.page === a.page && l.y >= a.y0 - 2 && l.y <= a.y1 + 2);
    if (!onThisRow || seen.has(a.url)) continue;
    seen.add(a.url);
    matched.push(a.url);
  }

  // With exactly one resource in the row, the whole References-column text is an unambiguous
  // (and often nicely descriptive) title. With several, attributing that same block of text to
  // every one of them would just repeat it N times, so fall back to a per-URL derived title instead.
  return matched.map((url) => ({
    resourceType: resourceTypeForUrl(url),
    title: matched.length === 1 ? fallbackTitle || url : deriveTitleFromUrl(url),
    url,
    sourceLabel: sourceLabelForUrl(url),
  }));
}

export async function extractCurriculumTable(buffer: Buffer): Promise<TableExtractionResult> {
  const warnings: string[] = [];
  const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;

  const allLines: RawLine[] = [];
  const annotations: LinkAnnotation[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const [content, annots] = await Promise.all([page.getTextContent(), page.getAnnotations()]);

    for (const a of annots as any[]) {
      if (a.subtype === 'Link' && typeof a.url === 'string' && a.url) {
        const [, y0, , y1] = a.rect;
        annotations.push({ url: a.url, y0, y1, page: p });
      }
    }

    // Keep whitespace-only items (they carry the actual space characters between words) — only
    // drop items with no string content at all. Dropping whitespace items was an earlier bug
    // that silently ran every word in a cell together.
    const byY = new Map<number, { x: number; width: number; str: string }[]>();
    for (const it of content.items as any[]) {
      if (!('str' in it) || it.str === '') continue;
      const y = Math.round(it.transform[5]);
      if (!byY.has(y)) byY.set(y, []);
      byY.get(y)!.push({ x: it.transform[4], width: it.width ?? 0, str: it.str });
    }
    for (const y of [...byY.keys()].sort((a, b) => b - a)) {
      const cells = byY.get(y)!.sort((a, b) => a.x - b.x);
      if (cells.some((c) => c.str.trim())) allLines.push({ page: p, y, cells });
    }
  }

  if (!allLines.length) {
    return { title: '', introText: '', rows: [], confident: false, warnings: ['No extractable text found in PDF.'] };
  }

  const title = clean(allLines[0].cells.map((c) => c.str).join(''));

  // The header row's Day column contains exactly the word "Day" and nothing else — true for
  // every curriculum PDF we've seen, even though the other column headers vary ("References" vs
  // "Hands-on Task"). Checking only the *first* token on a line isn't enough: a genuine "Day 3"
  // data row can also tokenize with "Day" as its own standalone glyph run, separate from the "3"
  // (seen in practice), so its first token alone is indistinguishable from a real header's. The
  // full Day-column text has to be checked — a header's is just "Day"; a data row's is "Day 3"
  // or "3".
  //
  // Multi-page PDFs commonly repeat this header on every new page — and critically, the column
  // x-positions can genuinely shift between occurrences (different page, different exact layout).
  // Using only the *first* header's positions for the whole document causes later pages to be
  // read with the wrong column boundaries, which silently bleeds text across columns. So every
  // occurrence is found and used to re-calibrate the column edges from that point on.
  const headers: { lineIndex: number; edges: number[]; labels: string }[] = [];
  for (let i = 0; i < allLines.length; i++) {
    // Whitespace items report a width spanning their whole visual gap (sometimes the entire
    // rest of the line), which would make the end-inclusive gap math never see a gap at all —
    // only real word-glyph widths are reliable for this (per-line column-text reconstruction
    // below still uses whitespace items, for real spacing).
    const nonWs = allLines[i].cells.filter((c) => c.str.trim());
    if (!nonWs.length) continue;
    const candidateEdges = clusterColumnEdges(nonWs);
    if (candidateEdges.length < 3) continue;
    const byCol = candidateEdges.map(() => '');
    for (const c of nonWs) byCol[columnIndexFor(c.x, candidateEdges)] += c.str;
    const col0Text = byCol[0].trim();
    if (/^day$/i.test(col0Text)) {
      headers.push({ lineIndex: i, edges: candidateEdges, labels: clean(byCol.join('|')).toLowerCase() });
    }
  }

  if (!headers.length) {
    warnings.push('Could not find a "Day | Topic | ..." table header via layout analysis.');
    return { title, introText: '', rows: [], confident: false, warnings };
  }

  if (headers.length > 1) {
    warnings.push(
      `Table header repeated ${headers.length} times across the document with shifting column positions — recalibrated columns at each occurrence.`,
    );
  }

  const firstHeaderIdx = headers[0].lineIndex;
  const introText = allLines
    .slice(0, firstHeaderIdx)
    .map((l) => clean(l.cells.map((c) => c.str).join('')))
    .filter(Boolean)
    .join('\n');

  const headerLineSet = new Map(headers.map((h) => [h.lineIndex, h]));
  const firstHeaderLabels = headers[0].labels;
  let edges = headers[0].edges;
  const rows: ExtractedRow[] = [];
  let current: ExtractedRow | null = null;
  let currentLines: { page: number; y: number }[] = [];
  let topicOpen = false;
  let topicClosedOnce = false;
  let topicEmptyStreak = 0;
  // A genuinely new day always has a higher number than the last one seen. This also protects
  // against a differently-shaped embedded sub-table restarting its own "Day 1" numbering later in
  // the document (seen in practice — a "Day | Learnings | Tasks | References" bonus section) —
  // without this, that would be misread as the start of a brand new module instead of more
  // content belonging to the day it's actually nested under.
  let maxDaySeen = 0;
  // Columns wrap at different cadences (e.g. a long References cell keeps producing lines after
  // the Topic cell's own wrapped text has finished), so a single line with an empty Topic column
  // isn't a reliable "this cell is done" signal on its own — real closes run for many consecutive
  // empty lines, spurious ones from wrap-cadence drift are usually just one line.
  const TOPIC_CLOSE_THRESHOLD = 2;

  const finalizeCurrent = () => {
    if (!current) return;
    current.topic = clean(current.topic);
    current.description = clean(current.description);
    current.referencesText = clean(current.referencesText);
    current.resources = matchResources(currentLines, annotations, current.referencesText);
    rows.push(current);
  };

  for (let i = firstHeaderIdx + 1; i < allLines.length; i++) {
    // A header repeating with the SAME column labels as the first one ("Topic"/"Description"/...)
    // is just this table continuing onto a new page — recalibrate and skip it as a content row.
    // A header repeating with DIFFERENT labels (seen in practice: "Learnings"/"Tasks" instead of
    // "Topic"/"Description") is a structurally different embedded section — forcing it through
    // the same column model it wasn't built for just fragments and corrupts content, so instead
    // everything from here to the end of the document is captured as one flat block of text
    // under the current day, honestly rather than with false precision.
    const recalibrated = headerLineSet.get(i);
    if (recalibrated) {
      if (recalibrated.labels !== firstHeaderLabels) {
        finalizeCurrent();
        const tailLines = allLines.slice(i + 1);
        current = {
          day: null,
          topic: 'Additional content',
          description: tailLines.map((l) => l.cells.map((c) => c.str).join('')).join(' '),
          referencesText: '',
          resources: [],
        };
        currentLines = tailLines.map((l) => ({ page: l.page, y: l.y }));
        finalizeCurrent();
        current = null;
        break;
      }
      edges = recalibrated.edges;
      continue;
    }

    const line = allLines[i];
    const numCols = edges.length;
    const cols: string[] = new Array(numCols).fill('');
    for (const c of line.cells) cols[columnIndexFor(c.x, edges)] += c.str;

    const col0 = cols[0].trim();
    const col1 = (cols[1] ?? '').trim();
    const dayMatch = col0.match(/^Day\s*(\d{1,2})$/i) ?? col0.match(/^(\d{1,2})$/);
    const dayNum = dayMatch ? parseInt(dayMatch[1], 10) : null;

    // The Day column should be empty on every line except a row's very first (where it holds a
    // real day marker) — a continuation line never legitimately has anything there. Non-empty,
    // non-day-marker content showing up in that x-range means something not actually part of the
    // table grid bled into it (seen in practice: a decorative pull-quote and a section heading
    // positioned further left than normal row content). Treat that as a hard close so it can't
    // silently glue onto whatever row was open — better a few odd small rows than corrupting a
    // clean one.
    if (col0 && dayNum === null && topicOpen) {
      topicOpen = false;
      topicClosedOnce = true;
    }

    if (dayNum !== null && dayNum > maxDaySeen) {
      maxDaySeen = dayNum;
      finalizeCurrent();
      current = { day: dayNum, topic: '', description: '', referencesText: '', resources: [] };
      currentLines = [];
      topicOpen = false;
      topicClosedOnce = false;
      topicEmptyStreak = 0;
    } else if (col1 && topicClosedOnce) {
      // The Topic column re-opened after being closed for a real stretch: a new sub-topic
      // sharing the current day (e.g. a "Hands-on Lab" row with no Day marker of its own).
      finalizeCurrent();
      current = { day: null, topic: '', description: '', referencesText: '', resources: [] };
      currentLines = [];
      topicOpen = false;
      topicClosedOnce = false;
      topicEmptyStreak = 0;
    }

    if (!current) continue; // stray content before the first Day marker — ignore

    if (col1) {
      current.topic += (current.topic ? ' ' : '') + col1;
      topicOpen = true;
      topicEmptyStreak = 0;
    } else if (topicOpen) {
      topicEmptyStreak++;
      if (topicEmptyStreak > TOPIC_CLOSE_THRESHOLD) {
        topicOpen = false;
        topicClosedOnce = true;
      }
    }

    for (let c = 2; c < numCols; c++) {
      const text = (cols[c] ?? '').trim();
      if (!text) continue;
      if (c === 2) current.description += (current.description ? ' ' : '') + text;
      else current.referencesText += (current.referencesText ? ' ' : '') + text;
    }

    currentLines.push({ page: line.page, y: line.y });
  }
  finalizeCurrent();

  return { title, introText, rows, confident: rows.length > 0, warnings };
}

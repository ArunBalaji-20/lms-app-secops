/**
 * The reverse of markdownParser.ts: renders a Course (with its Modules/ContentItems/
 * TopicResources) back into the curriculum table format `parseMarkdownCurriculum` reads,
 * so a course built by hand through the regular CRUD endpoints can be exported and re-imported
 * elsewhere. Full round-trip: Module, Topic, Description, Key Ideas, TL;DR, Submission, References.
 */

export interface ExportResource {
  title: string;
  url: string;
}

export interface ExportContentItem {
  title: string;
  body: string | null;
  url: string | null;
  keyIdeas: unknown;
  topicAtAGlance: unknown;
  submissionInstructions: string | null;
  allowedSubmissionTypes: unknown;
  resources: ExportResource[];
}

export interface ExportModule {
  title: string;
  contentItems: ExportContentItem[];
}

export interface ExportCourse {
  title: string;
  description: string | null;
  modules: ExportModule[];
}

/** GFM table cells can't contain a literal newline or an unescaped `|`. */
const escapeCell = (text: string): string =>
  text
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();

/**
 * A content item's "Description" column. Prefers the markdown `body`; falls back to rendering
 * `url` as a link so a link-only item (e.g. a youtube_embed with no body text) isn't dropped.
 */
function describeItem(item: ExportContentItem): string {
  if (item.body?.trim()) return item.body.trim();
  if (item.url) return `[${item.title}](${item.url})`;
  return '';
}

function referencesFor(item: ExportContentItem): string {
  return item.resources.map((r) => `[${r.title || r.url}](${r.url})`).join('<br>');
}

/** Serialise keyIdeas (string[]) as `- idea1<br>- idea2` for a table cell. */
function keyIdeasCell(item: ExportContentItem): string {
  if (!Array.isArray(item.keyIdeas) || item.keyIdeas.length === 0) return '';
  return item.keyIdeas
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => `- ${s.trim()}`)
    .join('<br>');
}

/**
 * Serialise topicAtAGlance as plain text for a table cell.
 * Format: `{refresher}` or `{refresher}<br>[analogy] {analogy}` when both are present.
 */
function tldrCell(item: ExportContentItem): string {
  const raw = item.topicAtAGlance;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const obj = raw as Record<string, unknown>;
  const refresher =
    typeof obj.refresher === 'string' ? obj.refresher
    : typeof obj.summary === 'string' ? obj.summary
    : typeof obj.concise === 'string' ? obj.concise
    : null;
  const analogy = typeof obj.analogy === 'string' ? obj.analogy : null;
  if (!refresher && !analogy) return '';
  const parts: string[] = [];
  if (refresher) parts.push(refresher.trim());
  if (analogy) parts.push(`[analogy] ${analogy.trim()}`);
  return parts.join('<br>');
}

/**
 * Serialise submission data as a single cell.
 * Format: `[submit: gitlab_url, text]<br>Instruction text` when types + instructions exist,
 * `[submit: gitlab_url, text]` when only types, or just the instruction text when no types.
 */
function submissionCell(item: ExportContentItem): string {
  const types = Array.isArray(item.allowedSubmissionTypes)
    ? (item.allowedSubmissionTypes as string[]).filter(Boolean)
    : [];
  const instructions = item.submissionInstructions?.trim() ?? '';
  if (types.length === 0 && !instructions) return '';
  const parts: string[] = [];
  if (types.length > 0) parts.push(`[submit: ${types.join(', ')}]`);
  if (instructions) parts.push(instructions);
  return parts.join('<br>');
}

export function renderCourseAsMarkdown(course: ExportCourse): string {
  const lines: string[] = [`# ${course.title}`, ''];

  if (course.description?.trim()) {
    lines.push(course.description.trim(), '');
  }

  const hasContent = course.modules.some((m) => m.contentItems.length > 0);
  if (hasContent) {
    lines.push('| Module | Topic | Description | Key Ideas | TL;DR | Submission | References |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');

    course.modules.forEach((mod) => {
      mod.contentItems.forEach((item, itemIndex) => {
        // Module cell only appears on the first row; empty on continuation rows.
        const moduleCell = itemIndex === 0 ? escapeCell(mod.title) : '';
        const topic = escapeCell(item.title);
        const description = escapeCell(describeItem(item));
        const keyIdeas = escapeCell(keyIdeasCell(item));
        const tldr = escapeCell(tldrCell(item));
        const submission = escapeCell(submissionCell(item));
        const references = escapeCell(referencesFor(item));
        lines.push(`| ${moduleCell} | ${topic} | ${description} | ${keyIdeas} | ${tldr} | ${submission} | ${references} |`);
      });
    });
  }

  return lines.join('\n') + '\n';
}

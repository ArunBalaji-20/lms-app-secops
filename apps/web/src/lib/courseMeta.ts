import { stripMarkdown } from './formatMarkdown'

/**
 * Imported curricula put their metadata into the description as text, e.g.
 *
 *   **Owner:** @Kishore D@Sreeyashini Arul
 *   **Total Days: **7 ( 5 +2 )
 *   **References:**
 *   1. <https://…>
 *
 * or "Owner: @A @B …" followed by a "Kubernetes Curriculum (10 Days)" heading.
 * Shown raw that's an unreadable run-on line, so this pulls the owners and
 * duration out into fields and leaves only the prose as the summary.
 * Descriptions without any of these lines come back unchanged as `summary`.
 */
export interface CourseMeta {
  owners: string[]
  /** Total length in days, when the description states one. */
  days: number | null
  /** How the days split up, as written — e.g. "5 + 2". */
  daysBreakdown: string | null
  /** Remaining prose, plain text, single line. */
  summary: string
}

const OWNER_LINE = /^owners?\s*:\s*(.+)$/i
const TOTAL_DAYS_LINE = /^total\s+days\s*:\s*(\d+)\s*(?:\(\s*([\d\s+]+?)\s*\))?/i
const DAYS_IN_HEADING = /\((\d+)\s*days?\)\s*$/i
const REFERENCES_HEADER = /^references?\s*:?\s*$/i
const LIST_ITEM_OR_URL = /^(\d+[.)]|[-*•])\s|https?:\/\//i

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

export function parseCourseMeta(description: string | null | undefined, title?: string): CourseMeta {
  const meta: CourseMeta = { owners: [], days: null, daysBreakdown: null, summary: '' }
  if (!description) return meta

  const cleanTitle = title ? normalize(stripMarkdown(title)) : null
  const kept: string[] = []
  let inReferences = false

  for (const raw of description.split('\n')) {
    const line = stripMarkdown(raw)
    if (!line) continue

    const owner = line.match(OWNER_LINE)
    if (owner) {
      meta.owners = owner[1]
        .split('@')
        .map((name) => name.trim())
        .filter(Boolean)
      continue
    }

    const total = line.match(TOTAL_DAYS_LINE)
    if (total) {
      meta.days = Number(total[1])
      meta.daysBreakdown = total[2] ? total[2].replace(/\s*\+\s*/g, ' + ').trim() : null
      continue
    }

    if (REFERENCES_HEADER.test(line)) {
      inReferences = true
      continue
    }
    // Links under "References:" belong to the course page, not a one-line summary.
    if (inReferences && LIST_ITEM_OR_URL.test(line)) continue
    inReferences = false

    // A short "Kubernetes Curriculum (10 Days)" heading carries the duration.
    const heading = line.length <= 80 ? line.match(DAYS_IN_HEADING) : null
    if (heading) {
      meta.days ??= Number(heading[1])
      continue
    }

    // Imports often repeat the course title as the first line.
    if (cleanTitle && normalize(line) === cleanTitle) continue

    kept.push(line)
  }

  meta.summary = kept.join(' ').replace(/\s+/g, ' ').trim()
  return meta
}

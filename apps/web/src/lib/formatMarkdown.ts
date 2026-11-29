/**
 * Course content imported from plain-text/PDF sources often loses its real
 * line breaks — a whole list ends up as one run-on sentence like
 * "...zones. - Set up an ASG. - Attach it to the ALB. - Provision RDS..."
 * instead of real Markdown bullets. That's what made these read as an
 * unreadable wall of text: nothing was ever a genuine list for the Markdown
 * renderer to pick up.
 *
 * This inserts real line breaks back in, conservatively — only at bullet/step
 * boundaries that are unambiguous (sentence-ending punctuation immediately
 * before " - ", or a numbered marker "N." followed by a capital letter or
 * bold text), so it never fires on ordinary hyphenated words ("hard-coded")
 * or asides ("values - location, address spaces" reads on as one item, since
 * "location" isn't capitalized after a full stop).
 */
function normalizeListMarkers(text: string): string {
  return text
    // Every hyperlink gets its own line after it — whether it's butted
    // directly against the next label with no separator at all
    // ("...storage_account)**azurerm_client_config**...") or just has a
    // single space before the next one ("...machine) **Windows VM** -
    // ..."), a long list of "Label - link" pairs reads far better one per
    // line than run together. Covers Markdown links `[text](url)` and
    // autolinks `<url>`. (Bare, unwrapped URLs are deliberately not handled
    // here — with no delimiter marking where the URL ends, a regex can't
    // tell "end of URL" from "still part of it", so it can only guess by
    // backtracking to the nearest letter, which just as often lands
    // mid-word one character early. Wrapped links have an unambiguous
    // closing character to anchor on; bare ones don't.)
    .replace(/(\]\([^()\s]*\))\s*/g, '$1\n\n')
    .replace(/(<https?:\/\/[^\s>]+>)\s*/g, '$1\n\n')
    // A bold "**Section Label:**" that starts right after a sentence ends is
    // a new section header (e.g. "...from EC2. **Ground Rules (mandatory):**"),
    // not a continuation of the previous bullet — give it its own paragraph
    // (blank line) so it breaks out of the list above and reads as a heading,
    // with the bullets that follow it starting a fresh list.
    .replace(/\.\s+(\*\*[^*\n]+?:\*\*)/g, '.\n\n$1')
    .replace(/([.:])\s*(\*{0,2})\s*-\s(?=[A-Z])/g, '$1$2\n- ')
    // "N." markers show up two ways in the source: "1. Zero hard-coded" (space
    // after the period) and "1.**State migration**" (no space, straight into a
    // bold label) — this normalizes both to a real line break + single space.
    .replace(/\s(\d{1,2})\.\s*(?=[A-Z*])/g, '\n$1. ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Some source labels are malformed CommonMark — e.g. `**Azure : **` has a
 * trailing space *inside* the span, right before the closing `**`. Per the
 * CommonMark spec that space means the closing marker can't actually close
 * emphasis, so it renders as a literal, un-bolded `**` instead of bold text.
 * This trims that inner whitespace (`**Azure : **` → `**Azure :**`) so the
 * markers pair up correctly and render as real bold, the way they were
 * clearly meant to.
 *
 * Split on the literal `**` delimiter rather than a regex match — a regex
 * has no memory of which `**` it already used as a closer, so with more than
 * one bold span in the same text it would happily pair the closer of span A
 * with the opener of span B, silently eating the space between them and
 * leaving span B's own spacing unfixed. Splitting processes every `**...**`
 * pair independently by position, so spans can never cross-contaminate.
 */
function fixMalformedBoldSpacing(text: string): string {
  const parts = text.split('**')
  for (let i = 1; i < parts.length; i += 2) {
    parts[i] = parts[i].trim()
  }
  return parts.join('**')
}

/** Full pipeline for content that should render as rich Markdown (bodies, instructions, descriptions). */
export function prepareMarkdown(text: string): string {
  return normalizeListMarkers(fixMalformedBoldSpacing(text))
}

/**
 * Strips Markdown syntax down to plain text — for headings/labels, which
 * should never show raw `**`, `\_`, `[text](url)`, etc. (unlike body content,
 * headings aren't rendered through a Markdown parser at all: they're always
 * short, and bold/links add nothing a heading's own styling doesn't already
 * convey).
 */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\\([\\`*_{}[\]()#+.!>~|-])/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/\*([^*\n]+?)\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/`([^`\n]+?)`/g, '$1')
    // Only strip leftover *asterisks*/backticks here — NOT underscores.
    // Course content is full of snake_case identifiers (null_resource,
    // common_tags, azurerm_client_config...) that aren't emphasis markers at
    // all; stripping bare `_` was mangling those into "nullresource".
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A clean, short, plain-text heading — some imported topics have their full
 *  instructions dumped into the title field with no separate short label, so
 *  past a length this truncates at a natural word boundary instead of
 *  showing paragraphs of raw text as a page heading. */
export function deriveTitleLabel(rawTitle: string, maxLength = 90): string {
  const clean = stripMarkdown(rawTitle)
  if (clean.length <= maxLength) return clean
  const cut = clean.slice(0, maxLength)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

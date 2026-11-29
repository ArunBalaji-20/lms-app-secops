// A course topic as the manual course builder edits it — one field per column of
// the downloadable course template (public/templates/course-template.md):
//
//   Topic · Description · Key Ideas · TL;DR · Submission · References · Video links
//
// (Module is the module card the topic sits in.) What's saved here is exactly what
// the markdown importer stores for the same row, so a course built by hand and one
// imported from the template look and behave the same. The link rules below mirror
// api/src/modules/import/curriculum/urlExtract.ts — keep the two in step.

import type { CreatedTopicResourceDetail, TopicTldr } from './api'
import {
  EMPTY_SUBMISSION_CONFIG,
  submissionConfigCreatePayload,
  submissionConfigError,
  submissionConfigFrom,
  submissionConfigPayload,
  type SubmissionConfig,
} from './submissionTypes'

/** A link row in the form; `id` is set for resources that already exist. */
export interface LinkDraft {
  id?: string
  title: string
  url: string
}

export interface TopicDraft {
  title: string
  description: string
  keyIdeas: string[]
  tldr: { refresher: string; analogy: string }
  submission: SubmissionConfig
  references: LinkDraft[]
  videos: LinkDraft[]
  /** Not template columns — kept under "More options" for PDF/doc-led topics. */
  contentType: string
  mainUrl: string
  isRequired: boolean
}

export const EMPTY_TOPIC: TopicDraft = {
  title: '',
  description: '',
  keyIdeas: [],
  tldr: { refresher: '', analogy: '' },
  submission: EMPTY_SUBMISSION_CONFIG,
  references: [],
  videos: [],
  contentType: 'markdown',
  mainUrl: '',
  isRequired: true,
}

/* ---------------- importer link rules (mirror urlExtract.ts) ---------------- */

export function resourceTypeForUrl(url: string): string {
  const lower = url.toLowerCase()
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'video'
  if (lower.includes('udemy.com')) return 'udemy_link'
  if (lower.includes('confluence')) return 'confluence_link'
  if (lower.includes('kodekloud.com')) return 'course'
  return 'doc_link'
}

export function sourceLabelForUrl(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return undefined
  }
}

export function deriveTitleFromUrl(url: string): string {
  try {
    const u = new URL(url)
    const segments = u.pathname.split('/').filter(Boolean)
    const last = segments[segments.length - 1]
    return last ? decodeURIComponent(last).replace(/[-_]/g, ' ') : u.hostname
  } catch {
    return url
  }
}

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim())
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/* ---------------- draft <-> saved item ---------------- */

/** Reads a saved topic back into the form, splitting its resources the way the template does. */
export function topicDraftFrom(item: {
  title: string
  body: string | null
  keyIdeas: unknown | null
  topicAtAGlance: unknown | null
  contentType: string
  url: string | null
  isRequired: boolean
  requiresSubmission: boolean
  allowedSubmissionTypes: string[] | null
  submissionInstructions: string | null
  resources: CreatedTopicResourceDetail[]
}): TopicDraft {
  const tl = (item.topicAtAGlance ?? {}) as Partial<TopicTldr>
  const sorted = [...item.resources].sort((a, b) => a.sortOrder - b.sortOrder)
  const toLink = (r: CreatedTopicResourceDetail): LinkDraft => ({ id: r.id, title: r.title, url: r.url })
  return {
    title: item.title,
    description: item.body ?? '',
    keyIdeas: Array.isArray(item.keyIdeas) ? item.keyIdeas.filter((k): k is string => typeof k === 'string') : [],
    tldr: {
      refresher: typeof tl.refresher === 'string' ? tl.refresher : '',
      analogy: typeof tl.analogy === 'string' ? tl.analogy : '',
    },
    submission: submissionConfigFrom(item),
    references: sorted.filter((r) => r.resourceType !== 'video').map(toLink),
    videos: sorted.filter((r) => r.resourceType === 'video').map(toLink),
    contentType: item.contentType,
    mainUrl: item.url ?? '',
    isRequired: item.isRequired,
  }
}

function cleanKeyIdeas(d: TopicDraft) {
  return d.keyIdeas.map((k) => k.trim()).filter(Boolean)
}

function cleanTldr(d: TopicDraft): TopicTldr | null {
  const refresher = d.tldr.refresher.trim()
  const analogy = d.tldr.analogy.trim()
  if (!refresher && !analogy) return null
  return { ...(refresher ? { refresher } : {}), ...(analogy ? { analogy } : {}) }
}

/** Rows with nothing in them are ignored; a row with text but no URL is an error. */
const filledLinks = (links: LinkDraft[]) => links.filter((l) => l.title.trim() || l.url.trim())

/** Why the topic can't be saved yet, or null if it's fine. */
export function topicDraftError(d: TopicDraft): string | null {
  if (!d.title.trim()) return 'Give the topic a title.'
  const sub = submissionConfigError(d.submission)
  if (sub) return sub
  for (const [label, links] of [['reference', d.references], ['video link', d.videos]] as const) {
    for (const l of filledLinks(links)) {
      if (!isHttpUrl(l.url)) return `Each ${label} needs a full http(s) URL.`
    }
  }
  const urls = [...filledLinks(d.references), ...filledLinks(d.videos)].map((l) => l.url.trim())
  if (new Set(urls).size !== urls.length) return 'The same URL is listed twice — each link needs its own URL.'
  if (d.contentType !== 'markdown' && d.mainUrl.trim() && !isHttpUrl(d.mainUrl)) {
    return 'The main content URL must be a full http(s) URL.'
  }
  return null
}

/** Fields for POST /content-items. Create rejects nulls, so empty fields are left out. */
export function topicCreatePayload(d: TopicDraft) {
  const keyIdeas = cleanKeyIdeas(d)
  const tldr = cleanTldr(d)
  return {
    title: d.title.trim(),
    contentType: d.contentType,
    body: d.description.trim() || undefined,
    url: d.contentType !== 'markdown' ? d.mainUrl.trim() || undefined : undefined,
    isRequired: d.isRequired,
    keyIdeas: keyIdeas.length ? keyIdeas : undefined,
    topicAtAGlance: tldr ?? undefined,
    ...submissionConfigCreatePayload(d.submission),
  }
}

/** Fields for PATCH /content-items/:id — empty fields are sent as null to clear them. */
export function topicUpdatePayload(d: TopicDraft) {
  const keyIdeas = cleanKeyIdeas(d)
  return {
    title: d.title.trim(),
    contentType: d.contentType,
    body: d.description.trim() || null,
    url: d.contentType !== 'markdown' ? d.mainUrl.trim() || null : null,
    isRequired: d.isRequired,
    keyIdeas: keyIdeas.length ? keyIdeas : null,
    topicAtAGlance: cleanTldr(d),
    ...submissionConfigPayload(d.submission),
  }
}

/** A resource as the importer would store it for that column. */
export interface ResourceSpec {
  id?: string
  resourceType: string
  title: string
  url: string
  sourceLabel?: string
  sortOrder: number
}

/**
 * The topic's links as resources, in the importer's order: video links first,
 * then references. Video rows are always `video` ("Video walkthrough" when untitled);
 * reference rows are typed by URL, exactly as the importer does.
 */
export function topicResourceSpecs(d: TopicDraft): ResourceSpec[] {
  const videos = filledLinks(d.videos).map((l) => ({
    id: l.id,
    resourceType: 'video',
    title: l.title.trim() || 'Video walkthrough',
    url: l.url.trim(),
  }))
  const refs = filledLinks(d.references).map((l) => ({
    id: l.id,
    resourceType: resourceTypeForUrl(l.url.trim()),
    title: l.title.trim() || deriveTitleFromUrl(l.url.trim()),
    url: l.url.trim(),
  }))
  return [...videos, ...refs].map((r, i) => ({ ...r, sourceLabel: sourceLabelForUrl(r.url), sortOrder: i }))
}

/** What has to change to turn the saved resources into `specs`. */
export function planResourceSync(saved: CreatedTopicResourceDetail[], specs: ResourceSpec[]) {
  const byId = new Map(saved.map((r) => [r.id, r]))
  const keptIds = new Set(specs.filter((s) => s.id).map((s) => s.id!))
  return {
    create: specs.filter((s) => !s.id),
    update: specs.filter((s) => {
      if (!s.id) return false
      const r = byId.get(s.id)
      return !!r && (r.title !== s.title || r.url !== s.url || r.resourceType !== s.resourceType || r.sortOrder !== s.sortOrder)
    }),
    remove: saved.filter((r) => !keptIds.has(r.id)),
  }
}

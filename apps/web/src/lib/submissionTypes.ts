// What a learner can hand in for a topic that requires a submission. Mirrors
// api/src/lib/submissionTypes.ts — keep the two in step.
//
//  - link        any http(s) URL: a GitHub/GitLab repo, a PDF, a Drive or SharePoint doc
//  - text        a written answer
//  - gitlab_url  legacy repo-link type, replaced by `link`; kept so old submissions render
//  - file_upload not wired up yet (no upload step), so orchestrators can't pick it

export type SubmissionType = 'link' | 'text' | 'gitlab_url' | 'file_upload'

export const SUBMISSION_TYPE_LABELS: Record<string, string> = {
  link: 'Link',
  text: 'Text answer',
  gitlab_url: 'GitLab URL',
  file_upload: 'File upload',
}

/** The types an orchestrator can offer on a topic. */
export const SELECTABLE_SUBMISSION_TYPES: { value: SubmissionType; label: string; hint: string }[] = [
  { value: 'link', label: 'Link', hint: 'GitHub / GitLab repo, PDF, Google Drive, SharePoint…' },
  { value: 'text', label: 'Text answer', hint: 'A written answer typed into the page' },
]

export const DEFAULT_SUBMISSION_TYPES: SubmissionType[] = ['link', 'text']

/** Submission settings as the content-item forms hold them. */
export interface SubmissionConfig {
  requiresSubmission: boolean
  allowedSubmissionTypes: string[]
  submissionInstructions: string
}

export const EMPTY_SUBMISSION_CONFIG: SubmissionConfig = {
  requiresSubmission: false,
  allowedSubmissionTypes: DEFAULT_SUBMISSION_TYPES,
  submissionInstructions: '',
}

/** The API only accepts http(s) links — other schemes (javascript:, data:) could run script when clicked. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** The link a submission points at, whichever link type it was made with. */
export function submissionLink(s: { linkUrl?: string | null; gitlabUrl?: string | null }): string | null {
  return s.linkUrl ?? s.gitlabUrl ?? null
}

/**
 * The payload fields to send to the API for a content item's submission settings.
 * Turning submissions off clears the types and instructions too.
 */
export function submissionConfigPayload(config: SubmissionConfig) {
  return {
    requiresSubmission: config.requiresSubmission,
    allowedSubmissionTypes:
      config.requiresSubmission && config.allowedSubmissionTypes.length > 0 ? config.allowedSubmissionTypes : null,
    submissionInstructions: config.requiresSubmission ? config.submissionInstructions.trim() || null : null,
  }
}

/**
 * The same fields for creating a content item. Create only accepts values, not
 * nulls, so fields that are off are left out rather than sent as null.
 */
export function submissionConfigCreatePayload(config: SubmissionConfig) {
  if (!config.requiresSubmission) return { requiresSubmission: false }
  const { allowedSubmissionTypes, submissionInstructions } = submissionConfigPayload(config)
  return {
    requiresSubmission: true,
    ...(allowedSubmissionTypes && { allowedSubmissionTypes }),
    ...(submissionInstructions && { submissionInstructions }),
  }
}

/** Why these settings can't be saved yet, or null if they're fine. */
export function submissionConfigError(config: SubmissionConfig): string | null {
  if (config.requiresSubmission && config.allowedSubmissionTypes.length === 0) {
    return 'Choose at least one way for learners to submit.'
  }
  return null
}

/** Form state from a saved content item (or defaults when it isn't loaded yet). */
export function submissionConfigFrom(
  item?: {
    requiresSubmission: boolean
    allowedSubmissionTypes: string[] | null
    submissionInstructions: string | null
  } | null,
): SubmissionConfig {
  if (!item) return EMPTY_SUBMISSION_CONFIG
  return {
    requiresSubmission: item.requiresSubmission,
    allowedSubmissionTypes: item.allowedSubmissionTypes ?? DEFAULT_SUBMISSION_TYPES,
    submissionInstructions: item.submissionInstructions ?? '',
  }
}

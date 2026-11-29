'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Loader2, Route, X } from 'lucide-react'
import { createTrack, updateTrack, type Track } from '@/lib/api'

/** Mirrors the API's rule: "lowercase words separated by hyphens". */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** "DevOps Foundations!" → "devops-foundations" */
function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const inputCls =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500'
const labelCls = 'text-sm font-medium text-slate-700 dark:text-slate-300'

/**
 * "Create a track" form (POST /api/tracks) for orchestrators, managers and
 * admins, rendered
 * as a modal so the new track appears in place. Pass `track` to edit an
 * existing one instead (PATCH /api/tracks/:id — its creator or an admin).
 */
export default function CreateTrackDialog({
  token,
  track,
  onClose,
  onCreated,
}: {
  token: string
  /** When set, the dialog edits this track instead of creating a new one. */
  track?: Track
  onClose: () => void
  onCreated: (track: Track) => void
}) {
  const isEdit = !!track
  const [title, setTitle] = useState(track?.title ?? '')
  const [slug, setSlug] = useState(track?.slug ?? '')
  // An existing track keeps its slug unless the user edits it — renaming alone
  // shouldn't silently change the track's URL.
  const [slugTouched, setSlugTouched] = useState(isEdit)
  const [description, setDescription] = useState(track?.description ?? '')
  const [isPublished, setIsPublished] = useState(track?.isPublished ?? true)
  const [sortOrder, setSortOrder] = useState(track ? String(track.sortOrder) : '')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  // Escape closes — same affordance ConfirmDialog gives.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  // The slug mirrors the title until the admin edits it themselves.
  const effectiveSlug = slugTouched ? slug : slugify(title)
  const slugValid = SLUG_PATTERN.test(effectiveSlug)
  const canSubmit = title.trim().length > 0 && slugValid && !saving

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return

    setSaving(true)
    setError(null)
    try {
      const input = {
        slug: effectiveSlug,
        title: title.trim(),
        description: description.trim() || undefined,
        isPublished,
        sortOrder: sortOrder.trim() ? Number(sortOrder) : undefined,
      }
      const saved = track ? await updateTrack(token, track.id, input) : await createTrack(token, input)
      onCreated(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : isEdit ? 'Could not save the track.' : 'Could not create the track.')
      setSaving(false)
    }
  }

  // Portaled to <body> so a backdrop-blur/transform ancestor (most cards here)
  // can't become the containing block and clip this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={() => !saving && onClose()}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm dark:bg-slate-950/70"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-track-title"
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-navy"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600">
              <Route className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2
                id="create-track-title"
                className="text-sm font-semibold text-slate-900 dark:text-white"
              >
                {isEdit ? 'Edit track' : 'Create a track'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEdit
                  ? 'Changing the slug changes the track’s URL.'
                  : 'You’ll be responsible for this track. Courses are added to it from the course itself.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <label htmlFor="track-title" className={labelCls}>
              Title
            </label>
            <input
              id="track-title"
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cloud Security Training"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="track-slug" className={labelCls}>
              Slug
            </label>
            <input
              id="track-slug"
              value={effectiveSlug}
              onChange={(e) => {
                setSlugTouched(true)
                setSlug(e.target.value)
              }}
              placeholder="cloud-security-training"
              aria-invalid={effectiveSlug.length > 0 && !slugValid}
              className={inputCls}
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {effectiveSlug.length > 0 && !slugValid ? (
                <span className="text-red-600 dark:text-red-400">
                  Lowercase letters, numbers and single hyphens only.
                </span>
              ) : (
                <>
                  The URL for this track: <span className="font-mono">/tracks/{effectiveSlug || '…'}</span>
                </>
              )}
            </p>
          </div>

          <div>
            <label htmlFor="track-description" className={labelCls}>
              Description
            </label>
            <textarea
              id="track-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Optional — shown on the track card and its page"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="track-sort" className={labelCls}>
              Sort order
            </label>
            <input
              id="track-sort"
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              placeholder="0"
              className={`${inputCls} max-w-32`}
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Lower numbers appear first. Defaults to 0.
            </p>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/15"
              />
              Published
              <span className="text-xs text-slate-400">(visible to learners)</span>
            </label>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </form>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 p-5 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? (isEdit ? 'Saving…' : 'Creating…') : isEdit ? 'Save changes' : 'Create track'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

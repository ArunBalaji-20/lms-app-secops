'use client'

import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Upload,
} from 'lucide-react'
import { publishCourse, type PublishCourseResult } from '@/lib/api'

/**
 * Publishes a course in one action: live on the portal (`isPublished`) and
 * mirrored to Confluence. Shown to course authors only.
 *
 * The two halves are reported separately on purpose — the portal publish is
 * authoritative and always succeeds, while Confluence is best-effort and can
 * be switched off server-side. Surfacing that here is what makes the
 * otherwise silent background sync visible.
 */
export default function PublishPanel({
  token,
  courseId,
  isPublished,
  canUnpublish,
  onPublished,
}: {
  token: string
  courseId: string
  isPublished: boolean
  /** Unpublishing leads to deletion, so it's the creator's or an admin's — not a contributor's. */
  canUnpublish: boolean
  onPublished: (isPublished: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PublishCourseResult | null>(null)

  async function run(next: boolean) {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = await publishCourse(token, courseId, next)
      setResult(res)
      onPublished(res.course.isPublished)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish this course.')
    } finally {
      setBusy(false)
    }
  }

  const confluence = result?.confluence

  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600">
            <Globe className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Publishing</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isPublished
                ? 'Live on the portal for enrolled learners.'
                : 'Draft — not visible to learners yet.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              isPublished
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'
            }`}
          >
            {isPublished ? 'Published' : 'Draft'}
          </span>

          {isPublished && canUnpublish && (
            <button
              type="button"
              onClick={() => run(false)}
              disabled={busy}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/5"
            >
              Unpublish
            </button>
          )}

          <button
            type="button"
            onClick={() => run(true)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {busy ? 'Publishing…' : isPublished ? 'Re-publish' : 'Publish'}
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {result && (
        <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-white/[0.03]">
          <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {result.course.isPublished
              ? 'Published on the portal.'
              : 'Unpublished from the portal.'}
          </p>

          {confluence?.status === 'ok' && (
            <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Confluence page updated.
              {confluence.url && (
                <a
                  href={confluence.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-cyan-600 hover:underline"
                >
                  View page
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </p>
          )}

          {confluence?.status === 'disabled' && (
            <p className="text-slate-500 dark:text-slate-400">
              Confluence sync is not configured on the server — portal only.
            </p>
          )}

          {confluence?.status === 'error' && (
            <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Published on the portal, but Confluence failed: {confluence.message}
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  )
}

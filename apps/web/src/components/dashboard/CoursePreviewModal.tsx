'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Layers,
  Loader2,
  X,
} from 'lucide-react'
import { enrollInCourse, getCourseBySlug, type CourseDetail, type CourseDetailModule, type CourseSummary } from '@/lib/api'
import { Markdown } from '@/components/Markdown'
import { deriveTitleLabel } from '@/lib/formatMarkdown'

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

export default function CoursePreviewModal({
  token,
  course,
  enrolled,
  onClose,
  onEnrolled,
}: {
  token: string
  course: CourseSummary
  enrolled: boolean
  onClose: () => void
  onEnrolled: (courseId: string) => void
}) {
  const [detail, setDetail] = useState<CourseDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [enrollError, setEnrollError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getCourseBySlug(token, course.slug)
      .then((d) => !cancelled && setDetail(d))
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : 'Could not load this course.'))
    return () => {
      cancelled = true
    }
  }, [token, course.slug])

  async function handleEnroll() {
    setBusy(true)
    setEnrollError(null)
    try {
      await enrollInCourse(token, course.id)
      onEnrolled(course.id)
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Could not enroll.')
    } finally {
      setBusy(false)
    }
  }

  const itemCount = detail?.modules.reduce((n, m) => n + m.contentItems.length, 0) ?? 0

  // Portaled to <body> so a backdrop-blur/transform ancestor (most cards here)
  // can't become the containing block and clip this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm dark:bg-slate-950/70"
      />
      <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-400/20 dark:border-white/10 dark:bg-[#0b1020] dark:shadow-black/50">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                  DIFFICULTY_STYLES[course.difficulty] ?? 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'
                }`}
              >
                {course.difficulty}
              </span>
              {!course.isPublished && (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-white/5 dark:text-slate-400">
                  Draft
                </span>
              )}
              {course.estimatedHours != null && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {course.estimatedHours}h
                </span>
              )}
            </div>
            <h2 className="mt-2 line-clamp-2 text-lg font-semibold text-slate-900 dark:text-white">
              {deriveTitleLabel(course.title, 80)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-white/5 dark:hover:text-slate-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {course.description && <Markdown>{course.description}</Markdown>}

          {course.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {course.tags.map((t) => (
                <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
                  {t}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5">
            {loadError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {loadError}
              </div>
            )}

            {!loadError && !detail && (
              <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading course outline…
              </p>
            )}

            {detail && (
              <>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Layers className="h-3.5 w-3.5" />
                  {detail.modules.length} module{detail.modules.length === 1 ? '' : 's'} · {itemCount} content item
                  {itemCount === 1 ? '' : 's'}
                </p>
                <div className="space-y-2.5">
                  {detail.modules.map((module, i) => (
                    <ModuleRow key={module.id} module={module} index={i} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="border-t border-slate-100 p-5 dark:border-white/10">
          {enrollError && <p className="mb-2 text-xs text-red-600 dark:text-red-400">{enrollError}</p>}
          {enrolled ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Check className="h-4 w-4" />
              You're enrolled
            </span>
          ) : (
            <button
              type="button"
              onClick={handleEnroll}
              disabled={busy || !course.isPublished}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-4 py-2 text-sm font-medium text-white shadow-[0_0_24px_-6px_rgba(99,102,241,0.5)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {course.isPublished ? 'Enroll in this course' : 'Not published yet'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function ModuleRow({ module, index }: { module: CourseDetailModule; index: number }) {
  const [open, setOpen] = useState(index === 0)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300">
          {index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
            {deriveTitleLabel(module.title, 60)}
          </span>
          <span className="block text-xs text-slate-500">
            {module.contentItems.length} item{module.contentItems.length === 1 ? '' : 's'}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform dark:text-slate-500 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && module.contentItems.length > 0 && (
        <div className="border-t border-slate-100 dark:border-white/10">
          {module.contentItems.map((item) => (
            <div key={item.id} className="flex items-center gap-2.5 border-b border-slate-100 px-3.5 py-2 last:border-b-0 dark:border-white/10">
              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
              <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">
                {deriveTitleLabel(item.title, 70)}
              </span>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-white/5 dark:text-slate-400">
                {item.contentType}
              </span>
              {item.durationMinutes != null && (
                <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">{item.durationMinutes}m</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

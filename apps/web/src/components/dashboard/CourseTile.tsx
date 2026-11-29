'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Edit2, Layers, Loader2, MinusCircle } from 'lucide-react'
import { enrollInCourse, type CourseSummary } from '@/lib/api'
import { deriveTitleLabel } from '@/lib/formatMarkdown'
import { parseCourseMeta } from '@/lib/courseMeta'
import CourseMetaChips from '@/components/courses/CourseMetaChips'
import CoursePreviewModal from './CoursePreviewModal'
import ConfirmDialog from '@/components/ConfirmDialog'

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

export default function CourseTile({
  token,
  course,
  enrolled,
  onEnrolled,
  editHref,
  onRemoveFromTrack,
}: {
  token: string
  course: CourseSummary
  enrolled: boolean
  onEnrolled: (courseId: string) => void
  editHref?: string
  /** Set on a track page for the track's owner/admin — takes this course off the track. */
  onRemoveFromTrack?: () => void
}) {
  const parsedMeta = parseCourseMeta(course.description, course.title)
  // Real owner + contributors take the place of names parsed from an imported description.
  const contributorNames = (course.contributors ?? []).map((c) => c.displayName)
  const meta =
    contributorNames.length > 0 ? { ...parsedMeta, owners: [course.creator.displayName, ...contributorNames] } : parsedMeta
  const peopleTitle =
    contributorNames.length > 0
      ? `Owner: ${course.creator.displayName} · Contributors: ${contributorNames.join(', ')}`
      : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [confirmEnroll, setConfirmEnroll] = useState(false)

  async function handleEnroll() {
    setBusy(true)
    setError(null)
    try {
      await enrollInCourse(token, course.id)
      onEnrolled(course.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enroll.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setPreviewOpen(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setPreviewOpen(true)
        }
      }}
      className="flex cursor-pointer flex-col rounded-xl border border-slate-200 bg-white/60 p-4 text-left transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/[0.03] dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-cyan-400/30 dark:hover:bg-cyan-500/[0.05]"
    >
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
        {editHref && (
          <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
            Contributing
          </span>
        )}
      </div>

      <h4 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
        {deriveTitleLabel(course.title, 80)}
      </h4>
      <CourseMetaChips meta={meta} peopleTitle={peopleTitle} />
      {meta.summary && (
        <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{meta.summary}</p>
      )}

      <div className="mt-2 flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500">
        <span className="flex items-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          {course._count.modules} module{course._count.modules === 1 ? '' : 's'}
        </span>
        <span>{course._count.enrollments} enrolled</span>
      </div>

      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {enrolled ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5" />
            Enrolled
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setConfirmEnroll(true)
            }}
            disabled={busy || !course.isPublished}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-3 py-1.5 text-xs font-medium text-white transition-all hover:from-cyan-600 hover:to-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {course.isPublished ? 'Enroll' : 'Draft'}
          </button>
        )}
        {editHref && (
          <Link
            href={editHref}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300 dark:hover:bg-teal-500/20"
          >
            <Edit2 className="h-3 w-3" />
            Edit content
          </Link>
        )}
        {onRemoveFromTrack && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onRemoveFromTrack()
            }}
            title="Take this course off the track (the course itself isn't changed)"
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400"
          >
            <MinusCircle className="h-3 w-3" />
            Remove from track
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmEnroll}
        title={`Enroll in "${course.title}"?`}
        message="You'll get immediate access to all course content and your progress will be tracked."
        confirmLabel="Enroll"
        tone="brand"
        onConfirm={() => { setConfirmEnroll(false); handleEnroll() }}
        onCancel={() => setConfirmEnroll(false)}
      />

      {previewOpen && (
        <div onClick={(e) => e.stopPropagation()}>
          <CoursePreviewModal
            token={token}
            course={course}
            enrolled={enrolled}
            onClose={() => setPreviewOpen(false)}
            onEnrolled={onEnrolled}
          />
        </div>
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, Download, Edit2, Layers, Loader2, UserRound } from 'lucide-react'
import { useAuth } from '../../lib/auth-context'
import { exportCourseMarkdown } from '../../lib/api'
import { downloadTextFile } from '../../lib/format'
import type { MyCourse } from '../../lib/myCourses'
import { deriveTitleLabel } from '../../lib/formatMarkdown'
import { parseCourseMeta } from '../../lib/courseMeta'
import CourseMetaChips from './CourseMetaChips'

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

export default function CourseCard({ course }: { course: MyCourse }) {
  const { token, user } = useAuth()
  const canExport = user ? user.role !== 'learner' : false
  const canEdit = course.isOwner || course.isContributor
  const meta = parseCourseMeta(course.description, course.title)

  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleExport() {
    if (!token) return
    setExporting(true)
    setError(null)
    try {
      const { filename, content } = await exportCourseMarkdown(token, course.slug)
      downloadTextFile(filename, content, 'text/markdown')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export this course.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm transition-colors hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-white/[0.05]">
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
        {course.isOwner && (
          <span className="inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
            Created by you
          </span>
        )}
        {course.isContributor && !course.isOwner && (
          <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
            Contributing
          </span>
        )}
        {course.isEnrolled && (
          <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300">
            Enrolled
          </span>
        )}

        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            title="Export as Markdown"
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-500 transition-colors hover:border-cyan-400/50 hover:text-cyan-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:hover:text-cyan-300"
          >
            {exporting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            Export
          </button>
        )}
      </div>

      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
        {deriveTitleLabel(course.title, 80)}
      </h3>

      <CourseMetaChips meta={meta} />

      {meta.summary && (
        <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{meta.summary}</p>
      )}

      {error && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      {course.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {course.tags.slice(0, 4).map((t) => (
            <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/5 dark:text-slate-400">
              {t}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between pt-3 text-xs text-slate-400 dark:text-slate-500">
        <span className="flex items-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          {course.moduleCount != null
            ? `${course.moduleCount} module${course.moduleCount === 1 ? '' : 's'}`
            : 'Modules unknown'}
        </span>
        {course.creator && (
          <span className="flex min-w-0 items-center gap-1">
            <UserRound className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{course.creator.displayName}</span>
          </span>
        )}
      </div>

      <div className={`mt-3 flex gap-2 ${canEdit ? 'flex-col sm:flex-row' : ''}`}>
        <Link
          href={`/courses/${course.slug}`}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-3 py-2 text-sm font-semibold text-white transition-all hover:from-cyan-600 hover:to-teal-600"
        >
          {course.isEnrolled ? 'Continue learning' : 'Open course'}
          <ArrowRight className="h-4 w-4" />
        </Link>
        {canEdit && (
          <Link
            href={`/courses/${course.slug}/edit`}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-700 transition-colors hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300 dark:hover:bg-teal-500/20"
          >
            <Edit2 className="h-3.5 w-3.5" />
            Edit content
          </Link>
        )}
      </div>
    </div>
  )
}

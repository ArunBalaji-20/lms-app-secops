import { AlertTriangle, CalendarDays, CheckCircle2 } from 'lucide-react'
import type { CourseProgress } from '../../lib/progress'

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export default function CourseProgressCard({ progress }: { progress: CourseProgress }) {
  const { enrollment, course, totalItems, completedItems, percent, detailLoaded } = progress
  const isComplete = detailLoaded && totalItems > 0 && percent >= 100

  return (
    <div className="rounded-xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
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
            {isComplete && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Completed
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate text-sm font-semibold text-slate-900 dark:text-white">{course.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
            <CalendarDays className="h-3.5 w-3.5" />
            Enrolled {formatDate(enrollment.enrolledAt)}
            {enrollment.completedAt && <> · Completed {formatDate(enrollment.completedAt)}</>}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <span className="text-lg font-semibold text-slate-900 dark:text-white">{detailLoaded ? percent : '—'}</span>
          {detailLoaded && <span className="text-xs text-slate-400 dark:text-slate-500">%</span>}
        </div>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
        <div
          className={`h-full rounded-full transition-[width] duration-700 ${
            isComplete ? 'bg-emerald-500' : 'bg-gradient-to-r from-cyan-400 to-teal-400'
          }`}
          style={{ width: `${detailLoaded ? Math.max(percent, completedItems > 0 ? 4 : 0) : 0}%` }}
        />
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {!detailLoaded ? (
          <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            Couldn&apos;t load this course&apos;s content — progress not shown.
          </span>
        ) : totalItems === 0 ? (
          'No content items in this course yet.'
        ) : (
          `${completedItems} of ${totalItems} content items completed`
        )}
      </p>
    </div>
  )
}

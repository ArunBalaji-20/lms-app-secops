import Link from 'next/link'
import { ArrowRight, BookOpen, Clock } from 'lucide-react'
import type { TrackWithCourses } from '@/lib/dashboard'
import { TRACK_ICONS, TRACK_TONES, trackThemeIndex } from './trackTheme'

/** Sum of each course's estimatedHours — courses with no estimate set are left
 *  out of the total (not counted as 0), same convention as everywhere else in
 *  the app that displays this field. */
function totalTrackHours(courses: TrackWithCourses['courses']): number | null {
  const withHours = courses.filter((c) => c.estimatedHours != null)
  if (withHours.length === 0) return null
  const total = withHours.reduce((sum, c) => sum + (c.estimatedHours ?? 0), 0)
  return Math.round(total * 10) / 10
}

/**
 * One track in a grid. Shared by the dashboard's <TracksSection> and the
 * standalone /tracks page so a track looks the same wherever it's listed.
 *
 * The whole card is the link; the "View courses" control is a styled span
 * rather than a nested <button>/<a>, which keeps the markup valid while still
 * giving the card an obvious call to action.
 */
export default function TrackCard({ track }: { track: TrackWithCourses }) {
  const themeIndex = trackThemeIndex(track.id)
  const Icon = TRACK_ICONS[themeIndex]
  const tone = TRACK_TONES[themeIndex]
  const totalHours = totalTrackHours(track.courses)

  return (
    <Link
      href={`/tracks/${encodeURIComponent(track.slug)}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-5 text-left shadow-sm shadow-slate-200/40 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-white/[0.05]"
    >
      <div
        className={`absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br ${tone} opacity-70 blur-2xl transition-opacity group-hover:opacity-100`}
      />

      <div className="relative flex items-start justify-between gap-3">
        <span
          className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${tone} ring-1 ring-black/5 dark:ring-white/10`}
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>

      <h3 className="relative mt-4 text-sm font-semibold text-slate-900 dark:text-white">
        {track.title}
      </h3>
      {track.description && (
        <p className="relative mt-1 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
          {track.description}
        </p>
      )}

      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">
            <BookOpen className="h-3.5 w-3.5" />
            {track.courses.length} course{track.courses.length === 1 ? '' : 's'}
          </span>

          {totalHours != null && (
            <span
              title="Sum of every course's estimated hours in this track"
              className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300"
            >
              <Clock className="h-3.5 w-3.5" />
              {totalHours} hr{totalHours === 1 ? '' : 's'} total
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-all group-hover:border-cyan-500 group-hover:bg-gradient-to-r group-hover:from-cyan-500 group-hover:to-teal-500 group-hover:text-white dark:border-white/15 dark:text-slate-200">
          View courses
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  )
}

import { CalendarDays } from 'lucide-react'
import type { CourseMeta } from '@/lib/courseMeta'

const MAX_AVATARS = 3

// One letter per avatar — two-letter initials don't fit the overlapped 20px stack.
const initial = (name: string) => name.trim()[0]?.toUpperCase() ?? '?'

/**
 * Duration and people for a course: the owners pulled out of an imported course
 * description, or the course's real owner + contributors when the caller passes them in.
 */
export default function CourseMetaChips({ meta, peopleTitle }: { meta: CourseMeta; peopleTitle?: string }) {
  const { days, daysBreakdown, owners } = meta
  if (days === null && owners.length === 0) return null

  const ownerList = owners.join(', ')

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {days !== null && (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20"
          title={daysBreakdown ? `${days} days in total (${daysBreakdown})` : `${days} days in total`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          {days} day{days === 1 ? '' : 's'}
          {daysBreakdown && (
            <span className="font-normal text-sky-600/70 dark:text-sky-300/60">· {daysBreakdown}</span>
          )}
        </span>
      )}

      {owners.length > 0 && (
        <span
          className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-slate-50 py-1 pl-1 pr-2 text-xs text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"
          title={peopleTitle ?? `Owner${owners.length === 1 ? '' : 's'}: ${ownerList}`}
        >
          <span className="flex shrink-0 -space-x-1">
            {owners.slice(0, MAX_AVATARS).map((name) => (
              <span
                key={name}
                className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-100 text-[10px] font-semibold text-violet-700 ring-2 ring-white dark:bg-violet-900 dark:text-violet-200 dark:ring-slate-900"
              >
                {initial(name)}
              </span>
            ))}
          </span>
          <span className="truncate">
            {owners[0]}
            {owners.length > 1 && <span className="text-slate-400"> +{owners.length - 1}</span>}
          </span>
        </span>
      )}
    </div>
  )
}

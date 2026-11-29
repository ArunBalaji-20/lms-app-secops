'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Layers, Loader2, Search } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  listContributors,
  listCourses,
  listMyEnrollments,
  type CourseSummary,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import CourseTile from '@/components/dashboard/CourseTile'

const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced'] as const
type Difficulty = (typeof DIFFICULTIES)[number]

export default function CatalogPage() {
  const { token, user } = useAuth()

  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set())
  const [contributorIds, setContributorIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState<Difficulty>('all')

  const load = useCallback(async () => {
    if (!token || !user) return
    setLoading(true)
    setError(null)
    try {
      const [catalogRes, enrollments] = await Promise.all([
        listCourses(token, { page: 1, pageSize: 100 }),
        listMyEnrollments(token),
      ])

      const newEnrolledIds = new Set(enrollments.map((e) => e.courseId))

      const detectedContributorIds = new Set<string>(
        catalogRes.data
          .filter((c) => !c.isPublished && c.createdBy !== user.id)
          .map((c) => c.id),
      )

      const toCheck = catalogRes.data
        .filter((c) => c.createdBy !== user.id && !detectedContributorIds.has(c.id))
        .map((c) => c.id)

      if (toCheck.length > 0) {
        const results = await Promise.allSettled(
          toCheck.map((id) => listContributors(token, id)),
        )
        results.forEach((result, i) => {
          if (result.status === 'fulfilled' && result.value.some((c) => c.userId === user.id)) {
            detectedContributorIds.add(toCheck[i])
          }
        })
      }

      setCourses(catalogRes.data.filter((c) => c.isPublished))
      setEnrolledIds(newEnrolledIds)
      setContributorIds(detectedContributorIds)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load courses.')
    } finally {
      setLoading(false)
    }
  }, [token, user])

  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    return courses.filter((c) => {
      if (difficulty !== 'all' && c.difficulty !== difficulty) return false
      if (q && !c.title.toLowerCase().includes(q)) return false
      return true
    })
  }, [courses, search, difficulty])

  function handleEnrolled(courseId: string) {
    setEnrolledIds((prev) => new Set([...prev, courseId]))
  }

  if (!token || !user) return null

  return (
    <AppShell size="wide">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Layers className="h-6 w-6 text-cyan-500" />
            All Courses
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Browse all available courses and enroll in anything that interests you.
          </p>
        </div>
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses…"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
          />
        </div>
        <div className="flex gap-1.5">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDifficulty(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                difficulty === d
                  ? 'bg-cyan-600 text-white dark:bg-cyan-500'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              {d === 'all' ? 'All levels' : d}
            </button>
          ))}
        </div>
      </div>

      <section className="mt-6">
        {loading && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading courses…
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/50 py-16 text-center dark:border-white/15 dark:bg-white/[0.02]">
            <Layers className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No courses found</p>
            <p className="text-sm text-slate-500">Try adjusting your search or filters.</p>
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <>
            <p className="mb-4 text-xs text-slate-400">
              {filtered.length} course{filtered.length === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((c) => (
                <CourseTile
                  key={c.id}
                  token={token}
                  course={c}
                  enrolled={enrolledIds.has(c.id)}
                  onEnrolled={handleEnrolled}
                  editHref={
                    contributorIds.has(c.id) || c.createdBy === user.id
                      ? `/courses/${c.slug}/edit`
                      : undefined
                  }
                />
              ))}
            </div>
          </>
        )}
      </section>
    </AppShell>
  )
}

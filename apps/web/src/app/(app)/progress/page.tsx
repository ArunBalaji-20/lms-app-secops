'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, BarChart3, BookOpen, Loader2 } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { loadMyCourseProgress, type CourseProgress } from '@/lib/progress'
import AppShell from '@/components/AppShell'
import CourseProgressCard from '@/components/progress/CourseProgressCard'

export default function TrackProgressPage() {
  const { token, user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [courses, setCourses] = useState<CourseProgress[]>([])

  useEffect(() => {
    if (!token) return
    let cancelled = false

    loadMyCourseProgress(token)
      .then((result) => {
        if (cancelled) return
        setCourses(result)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load your progress.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  if (!user || !token) return null

  const withContent = courses.filter((c) => c.detailLoaded && c.totalItems > 0)
  const completedCount = withContent.filter((c) => c.percent >= 100).length
  const overallPercent = withContent.length
    ? Math.round(withContent.reduce((sum, c) => sum + c.percent, 0) / withContent.length)
    : 0

  return (
    <AppShell>
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          <BarChart3 className="h-6 w-6 text-indigo-500 dark:text-indigo-400" />
          Track progress
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Courses assigned to you and how far you&apos;ve gotten in each.
        </p>
      </header>

      {!loading && !error && courses.length > 0 && (
        <section className="mt-6 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white/70 p-4 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
            <p className="text-xs text-slate-500">Assigned courses</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{courses.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/70 p-4 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
            <p className="text-xs text-slate-500">Completed</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{completedCount}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/70 p-4 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
            <p className="text-xs text-slate-500">Average progress</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{overallPercent}%</p>
          </div>
        </section>
      )}

      <section className="mt-6">
        {loading && (
          <p className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading your courses…
          </p>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && courses.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/50 py-16 text-center dark:border-white/15 dark:bg-white/[0.02]">
            <BookOpen className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No courses assigned yet</p>
            <p className="max-w-sm text-sm text-slate-500">
              Once you&apos;re enrolled in a course, it will show up here with your progress.
            </p>
          </div>
        )}

        {!loading && !error && courses.length > 0 && (
          <div className="space-y-3">
            {courses.map((c) => (
              <CourseProgressCard key={c.enrollment.id} progress={c} />
            ))}
          </div>
        )}
      </section>
    </AppShell>
  )
}

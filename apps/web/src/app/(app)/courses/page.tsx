'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, BookOpen, Edit2, Loader2, Sparkles, UserCheck, UserPlus, Users } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { loadMyCourses, type MyCourse } from '@/lib/myCourses'
import AppShell from '@/components/AppShell'
import CourseCard from '@/components/courses/CourseCard'

function SectionHeader({
  icon: Icon,
  title,
  count,
}: {
  icon: React.ElementType
  title: string
  count: number
}) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <Icon className="h-5 w-5 text-cyan-600" />
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
        {title}
        <span className="ml-2 text-sm font-normal text-slate-400">({count})</span>
      </h2>
    </div>
  )
}

function EmptySection({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 dark:border-white/10">
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  )
}

function CourseGrid({ courses }: { courses: MyCourse[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {courses.map((c) => (
        <CourseCard key={c.id} course={c} />
      ))}
    </div>
  )
}

export default function CoursesPage() {
  const { token, user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [courses, setCourses] = useState<MyCourse[]>([])

  useEffect(() => {
    if (!token || !user) return
    let cancelled = false
    loadMyCourses(token, user.id)
      .then((result) => {
        if (cancelled) return
        setCourses(result)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load your courses.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [token, user])

  if (!user || !token) return null

  const canAuthor = user.role !== 'learner'

  const enrolled = courses.filter((c) => c.isEnrolled)
  const assigned = courses.filter((c) => c.isEnrolled && !c.isOwner && !c.isContributor)
  const created = courses.filter((c) => c.isOwner)
  const contributing = courses.filter((c) => c.isContributor && !c.isOwner)

  return (
    <AppShell size="wide">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <BookOpen className="h-6 w-6 text-cyan-600" />
            My Courses
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            All courses connected to you — enrolled in, assigned, created, or contributing.
          </p>
        </div>

        {canAuthor && (
          <Link
            href="/courses/create"
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-3.5 py-2 text-sm font-semibold text-white shadow-[0_0_20px_-6px_rgba(6,182,212,0.4)] transition-opacity hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" />
            Create a course
          </Link>
        )}
      </header>

      {loading && (
        <div className="mt-10 flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your courses…
        </div>
      )}

      {!loading && error && (
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && (
        <div className="mt-8 space-y-10">
          {/* Enrolled in */}
          <section>
            <SectionHeader icon={UserCheck} title="Enrolled in" count={enrolled.length} />
            {enrolled.length === 0 ? (
              <EmptySection message="You haven't enrolled in any courses yet." />
            ) : (
              <CourseGrid courses={enrolled} />
            )}
          </section>

          {/* Assigned to me */}
          <section>
            <SectionHeader icon={Users} title="Assigned to me" count={assigned.length} />
            {assigned.length === 0 ? (
              <EmptySection message="No courses have been assigned to you yet." />
            ) : (
              <CourseGrid courses={assigned} />
            )}
          </section>

          {/* Created by me */}
          {canAuthor && (
            <section>
              <SectionHeader icon={Edit2} title="Created by me" count={created.length} />
              {created.length === 0 ? (
                <EmptySection message="You haven't created any courses yet." />
              ) : (
                <CourseGrid courses={created} />
              )}
            </section>
          )}

          {/* Contributing to */}
          {canAuthor && (
            <section>
              <SectionHeader icon={UserPlus} title="Contributing to" count={contributing.length} />
              {contributing.length === 0 ? (
                <EmptySection message="You haven't been added as a contributor to any course." />
              ) : (
                <CourseGrid courses={contributing} />
              )}
            </section>
          )}
        </div>
      )}
    </AppShell>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Edit2,
  Layers,
  Loader2,
  UserPlus,
} from 'lucide-react'
import { listContributors, listCourses, listMyEnrollments, type CourseSummary } from '@/lib/api'
import { deriveTitleLabel } from '@/lib/formatMarkdown'
import CourseTile from './CourseTile'

type Role = 'learner' | 'orchestrator' | 'manager' | 'admin'

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

interface MyCourseEntry {
  id: string
  slug: string
  title: string
  difficulty: string
  isPublished: boolean
  isEnrolled: boolean
  isOwner: boolean
  isContributor: boolean
  completedAt: string | null
  moduleCount: number
}

function MyCourseCard({ entry }: { entry: MyCourseEntry }) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white/70 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${DIFFICULTY_STYLES[entry.difficulty] ?? 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
          {entry.difficulty}
        </span>
        {!entry.isPublished && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-white/5 dark:text-slate-400">
            Draft
          </span>
        )}
        {entry.isOwner && (
          <span className="inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
            Created by you
          </span>
        )}
        {entry.isContributor && !entry.isOwner && (
          <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
            Contributing
          </span>
        )}
        {entry.isEnrolled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-600 dark:text-cyan-300">
            {entry.completedAt ? <><Check className="h-3 w-3" />Completed</> : 'Enrolled'}
          </span>
        )}
      </div>

      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
        {deriveTitleLabel(entry.title, 80)}
      </h3>

      <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
        <Layers className="h-3.5 w-3.5" />
        {entry.moduleCount} module{entry.moduleCount === 1 ? '' : 's'}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {entry.isEnrolled && (
          <Link
            href={`/courses/${entry.slug}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-700"
          >
            {entry.completedAt ? 'Review' : 'Continue learning'}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
        {(entry.isOwner || entry.isContributor) && (
          <Link
            href={`/courses/${entry.slug}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300 dark:hover:bg-teal-500/20"
          >
            <Edit2 className="h-3.5 w-3.5" />
            Edit content
          </Link>
        )}
        {!entry.isEnrolled && !entry.isOwner && !entry.isContributor && (
          <Link
            href={`/courses/${entry.slug}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-cyan-400/40 hover:text-cyan-600 dark:border-white/10 dark:text-slate-300"
          >
            Open course <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  )
}

export default function DashboardCourseSections({
  token,
  userId,
  userRole,
}: {
  token: string
  userId: string
  userRole: Role
}) {
  const [catalog, setCatalog] = useState<CourseSummary[]>([])
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set())
  const [contributorIds, setContributorIds] = useState<Set<string>>(new Set())
  const [myCourses, setMyCourses] = useState<MyCourseEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const canSeeUnpublished = userRole !== 'learner'

  const load = useCallback(async () => {
    try {
      const [catalogRes, enrollments] = await Promise.all([
        listCourses(token, { page: 1, pageSize: 100 }),
        listMyEnrollments(token),
      ])

      const enrolledMap = new Map(
        enrollments.filter((e) => e.course).map((e) => [e.courseId, e.completedAt])
      )
      const newEnrolledIds = new Set(enrolledMap.keys())

      // Signal 1: unpublished courses the user didn't create are definitively contributor courses
      const detectedContributorIds = new Set<string>(
        canSeeUnpublished
          ? catalogRes.data.filter((c) => !c.isPublished && c.createdBy !== userId).map((c) => c.id)
          : []
      )

      // Signal 2: check ALL non-owned catalog courses not yet identified as contributor.
      // This covers published courses where the user is a contributor but not enrolled
      // (indistinguishable from the catalog alone — 403 from listContributors = just browsing).
      const toCheck = catalogRes.data
        .filter((c) => c.createdBy !== userId && !detectedContributorIds.has(c.id))
        .map((c) => c.id)

      if (toCheck.length > 0) {
        const results = await Promise.allSettled(
          toCheck.map((id) => listContributors(token, id))
        )
        results.forEach((result, i) => {
          if (result.status === 'fulfilled' && result.value.some((c) => c.userId === userId)) {
            detectedContributorIds.add(toCheck[i])
          }
        })
      }

      setCatalog(catalogRes.data)
      setEnrolledIds(newEnrolledIds)
      setContributorIds(detectedContributorIds)

      // Build "My courses" list: enrolled + owned + contributor
      const byId = new Map<string, MyCourseEntry>()

      for (const c of catalogRes.data) {
        const isOwner = c.createdBy === userId
        const isContributor = detectedContributorIds.has(c.id)
        const isEnrolled = newEnrolledIds.has(c.id)
        if (isOwner || isContributor || isEnrolled) {
          byId.set(c.id, {
            id: c.id, slug: c.slug, title: c.title,
            difficulty: c.difficulty, isPublished: c.isPublished,
            isEnrolled, isOwner, isContributor,
            completedAt: enrolledMap.get(c.id) ?? null,
            moduleCount: c._count.modules,
          })
        }
      }

      // Enrolled courses not in the catalog page
      for (const e of enrollments) {
        if (!e.course || byId.has(e.courseId)) continue
        byId.set(e.courseId, {
          id: e.courseId, slug: e.course.slug, title: e.course.title,
          difficulty: e.course.difficulty, isPublished: e.course.isPublished,
          isEnrolled: true, isOwner: false,
          isContributor: detectedContributorIds.has(e.courseId),
          completedAt: e.completedAt,
          moduleCount: 0,
        })
      }

      setMyCourses(Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load courses.')
    } finally {
      setLoading(false)
    }
  }, [token, userId, canSeeUnpublished])

  useEffect(() => { load() }, [load])

  function handleEnrolled(courseId: string) {
    setEnrolledIds((prev) => new Set([...prev, courseId]))
    setMyCourses((prev) => {
      const existing = prev.find((c) => c.id === courseId)
      if (existing) return prev.map((c) => c.id === courseId ? { ...c, isEnrolled: true } : c)
      const course = catalog.find((c) => c.id === courseId)
      if (!course) return prev
      return [...prev, {
        id: course.id, slug: course.slug, title: course.title,
        difficulty: course.difficulty, isPublished: course.isPublished,
        isEnrolled: true, isOwner: course.createdBy === userId,
        isContributor: contributorIds.has(course.id),
        completedAt: null, moduleCount: course._count.modules,
      }].sort((a, b) => a.title.localeCompare(b.title))
    })
  }

  const publishedCatalog = catalog.filter((c) => c.isPublished)

  if (loading) {
    return (
      <div className="mt-8 flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading courses…
      </div>
    )
  }

  if (error) {
    return (
      <div className="mt-8 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {error}
      </div>
    )
  }

  const contributorCourses = myCourses.filter((c) => c.isContributor && !c.isOwner)

  return (
    <div className="mt-8 space-y-10">
      {/* My Courses — enrolled + owned + contributor */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-cyan-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              My courses
              <span className="ml-2 text-sm font-normal text-slate-400">({myCourses.length})</span>
            </h2>
          </div>
          <Link href="/courses" className="text-xs font-medium text-cyan-600 transition-colors hover:text-cyan-700">
            View all
          </Link>
        </div>

        {myCourses.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-white/10">
            <BookOpen className="h-7 w-7 text-slate-300" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">No courses yet</p>
            <p className="text-xs text-slate-400">Courses you enroll in, create, or contribute to appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {myCourses.map((c) => <MyCourseCard key={c.id} entry={c} />)}
          </div>
        )}
      </section>

      {/* Contributing to — separate spotlight section */}
      {contributorCourses.length > 0 && (
        <section>
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-teal-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Contributing to
              <span className="ml-2 text-sm font-normal text-slate-400">({contributorCourses.length})</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {contributorCourses.map((c) => <MyCourseCard key={c.id} entry={c} />)}
          </div>
        </section>
      )}

      {/* All Published Courses — full catalog with enroll + edit */}
      <section>
        <div className="mb-4 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            All courses
            <span className="ml-2 text-sm font-normal text-slate-400">({publishedCatalog.length})</span>
          </h2>
        </div>

        {publishedCatalog.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-white/10">
            <BookOpen className="h-7 w-7 text-slate-300" />
            <p className="text-sm text-slate-400">No published courses available yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {publishedCatalog.map((c) => (
              <CourseTile
                key={c.id}
                token={token}
                course={c}
                enrolled={enrolledIds.has(c.id)}
                onEnrolled={handleEnrolled}
                editHref={contributorIds.has(c.id) || c.createdBy === userId ? `/courses/${c.slug}/edit` : undefined}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Package,
  Users,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { listAllSubmissions, type DashboardSubmission } from '@/lib/api'
import AppShell from '@/components/AppShell'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface LearnerStat {
  userId: string
  displayName: string
  email: string
  pending: number
  approved: number
  rejected: number
  total: number
}

interface CourseProgress {
  courseId: string
  courseTitle: string
  courseSlug: string
  learnerCount: number
  pending: number
  approved: number
  rejected: number
  total: number
  learners: LearnerStat[]
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildCourseProgress(submissions: DashboardSubmission[]): CourseProgress[] {
  const courseMap = new Map<string, CourseProgress>()

  for (const s of submissions) {
    const course = s.contentItem?.module?.course
    if (!course) continue
    const userId = s.userId
    const userName = s.user?.displayName ?? s.user?.email ?? userId
    const userEmail = s.user?.email ?? ''

    let cp = courseMap.get(course.id)
    if (!cp) {
      cp = {
        courseId: course.id,
        courseTitle: course.title,
        courseSlug: course.slug,
        learnerCount: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        total: 0,
        learners: [],
      }
      courseMap.set(course.id, cp)
    }

    let learner = cp.learners.find((l) => l.userId === userId)
    if (!learner) {
      learner = { userId, displayName: userName, email: userEmail, pending: 0, approved: 0, rejected: 0, total: 0 }
      cp.learners.push(learner)
      cp.learnerCount++
    }

    learner.total++
    cp.total++
    if (s.status === 'submitted') { learner.pending++; cp.pending++ }
    else if (s.status === 'approved') { learner.approved++; cp.approved++ }
    else if (s.status === 'rejected') { learner.rejected++; cp.rejected++ }
  }

  return Array.from(courseMap.values()).sort((a, b) => b.pending - a.pending)
}

// ---------------------------------------------------------------------------
// Mini progress bar
// ---------------------------------------------------------------------------

function MiniBar({ approved, pending, rejected }: { approved: number; pending: number; rejected: number }) {
  const total = approved + pending + rejected
  if (total === 0) return <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-white/10" />
  const approvedPct = (approved / total) * 100
  const pendingPct = (pending / total) * 100
  const rejectedPct = (rejected / total) * 100
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
      <div style={{ width: `${approvedPct}%` }} className="bg-emerald-400" />
      <div style={{ width: `${pendingPct}%` }} className="bg-amber-400" />
      <div style={{ width: `${rejectedPct}%` }} className="bg-red-400" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stat badge
// ---------------------------------------------------------------------------

function StatBadge({ count, tone }: { count: number; tone: 'pending' | 'approved' | 'rejected' }) {
  if (count === 0) return null
  const cls =
    tone === 'pending'
      ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
      : tone === 'approved'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
      : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {tone === 'pending' && <Clock className="h-3 w-3" />}
      {tone === 'approved' && <Check className="h-3 w-3" />}
      {tone === 'rejected' && <XCircle className="h-3 w-3" />}
      {count}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Course progress card
// ---------------------------------------------------------------------------

function CourseCard({ cp }: { cp: CourseProgress }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        {expanded
          ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
        <BookOpen className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-200">
          {cp.courseTitle}
        </span>
        <span className="flex items-center gap-1 text-xs text-slate-400">
          <Users className="h-3.5 w-3.5" />
          {cp.learnerCount}
        </span>
        <div className="flex items-center gap-1.5">
          <StatBadge count={cp.pending} tone="pending" />
          <StatBadge count={cp.approved} tone="approved" />
          <StatBadge count={cp.rejected} tone="rejected" />
        </div>
        <Link
          href={`/courses/${cp.courseSlug}/progress`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-600 hover:bg-cyan-500/10"
        >
          Details
          <ArrowRight className="h-3 w-3" />
        </Link>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-4 py-3 space-y-3 dark:border-white/5">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Submission approval rate</span>
              <span>{cp.total > 0 ? Math.round((cp.approved / cp.total) * 100) : 0}%</span>
            </div>
            <MiniBar approved={cp.approved} pending={cp.pending} rejected={cp.rejected} />
            <div className="flex gap-3 text-[11px] text-slate-400">
              <span className="text-emerald-600 dark:text-emerald-400">{cp.approved} approved</span>
              <span className="text-amber-600 dark:text-amber-400">{cp.pending} pending</span>
              <span className="text-red-600 dark:text-red-400">{cp.rejected} rejected</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Learners</p>
            {cp.learners.map((l) => (
              <div key={l.userId} className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 dark:border-white/5 dark:bg-white/[0.02]">
                <div className="h-6 w-6 shrink-0 rounded-full bg-cyan-100 flex items-center justify-center dark:bg-cyan-500/20">
                  <span className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-300">
                    {l.displayName.charAt(0).toUpperCase()}
                  </span>
                </div>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">{l.displayName}</span>
                <div className="flex items-center gap-1">
                  <StatBadge count={l.pending} tone="pending" />
                  <StatBadge count={l.approved} tone="approved" />
                  <StatBadge count={l.rejected} tone="rejected" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// By-Course tab
// ---------------------------------------------------------------------------

function ByCourseTab({ submissions }: { submissions: DashboardSubmission[] }) {
  const courses = buildCourseProgress(submissions)

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <BarChart2 className="h-10 w-10 text-slate-200 dark:text-white/10" />
        <p className="text-sm text-slate-400">No submission data available yet.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {courses.map((cp) => (
        <CourseCard key={cp.courseId} cp={cp} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// By-Batch tab
// ---------------------------------------------------------------------------

function ByBatchTab({ submissions }: { submissions: DashboardSubmission[] }) {
  const courses = buildCourseProgress(submissions)

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <Package className="h-10 w-10 text-slate-200 dark:text-white/10" />
        <p className="text-sm text-slate-400">No submission data available yet.</p>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-white/5">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">All courses</p>
        <p className="text-xs text-slate-400 mt-0.5">
          Batch-level breakdown is available from the{' '}
          <Link href="/batches" className="text-cyan-600 hover:underline">Batches</Link> page.
        </p>
      </div>
      <div className="p-3 space-y-2">
        {courses.map((cp) => (
          <div key={cp.courseId} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-4 py-3 dark:border-white/5 dark:bg-white/[0.02]">
            <BookOpen className="h-4 w-4 shrink-0 text-slate-300" />
            <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-200">{cp.courseTitle}</span>
            <span className="flex items-center gap-1 text-xs text-slate-400">
              <Users className="h-3.5 w-3.5" />{cp.learnerCount}
            </span>
            <div className="flex items-center gap-1.5">
              <StatBadge count={cp.pending} tone="pending" />
              <StatBadge count={cp.approved} tone="approved" />
            </div>
            <Link
              href={`/courses/${cp.courseSlug}/progress`}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-600 hover:bg-cyan-500/10"
            >
              Details <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function LearnerProgressPage() {
  const { token, user } = useAuth()
  const [submissions, setSubmissions] = useState<DashboardSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'course' | 'batch'>('course')

  useEffect(() => {
    if (!token) return
    setLoading(true)
    setError(null)
    listAllSubmissions(token)
      .then(setSubmissions)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load data.'))
      .finally(() => setLoading(false))
  }, [token])

  const canAccess = user?.role !== undefined && user.role !== 'learner'

  if (!canAccess) {
    return (
      <AppShell>
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          You don't have access to this page.
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Learner Progress</h1>
        <p className="mt-1 text-sm text-slate-500">Track submission progress across your courses.</p>
      </div>

      {/* Tab switcher */}
      <div className="mb-5 flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-white/10 dark:bg-white/5 w-fit">
        {(['course', 'batch'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
              tab === t
                ? 'bg-white text-slate-900 shadow-sm dark:bg-white/10 dark:text-white'
                : 'text-slate-500 hover:text-slate-700 dark:text-white/50 dark:hover:text-white/80'
            }`}
          >
            By {t === 'course' ? 'Course' : 'Batch'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : error ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : tab === 'course' ? (
        <ByCourseTab submissions={submissions} />
      ) : (
        <ByBatchTab submissions={submissions} />
      )}
    </AppShell>
  )
}

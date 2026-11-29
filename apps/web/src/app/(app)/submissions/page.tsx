'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  Package,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { listAllSubmissions, type DashboardSubmission } from '@/lib/api'
import AppShell from '@/components/AppShell'
import RoleBadge from '@/components/RoleBadge'
import { SUBMISSION_TYPE_LABELS, submissionLink } from '@/lib/submissionTypes'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CourseGroup {
  courseId: string
  courseTitle: string
  courseSlug: string
  pending: number
  approved: number
  rejected: number
  total: number
  /** Distinct people who submitted to this course. */
  learnerCount: number
  /** Newest first, with anything still awaiting review on top. */
  submissions: DashboardSubmission[]
}

interface BatchGroup {
  batchId: string | null
  batchName: string
  courseGroups: CourseGroup[]
  pending: number
  approved: number
  rejected: number
  total: number
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function groupByCourse(submissions: DashboardSubmission[]): CourseGroup[] {
  const map = new Map<string, CourseGroup>()
  for (const s of submissions) {
    const course = s.contentItem?.module?.course
    if (!course) continue
    let group = map.get(course.id)
    if (!group) {
      group = {
        courseId: course.id,
        courseTitle: course.title,
        courseSlug: course.slug,
        pending: 0,
        approved: 0,
        rejected: 0,
        total: 0,
        learnerCount: 0,
        submissions: [],
      }
      map.set(course.id, group)
    }
    group.total++
    if (s.status === 'submitted') group.pending++
    else if (s.status === 'approved') group.approved++
    else if (s.status === 'rejected') group.rejected++
    group.submissions.push(s)
  }
  for (const group of map.values()) {
    group.learnerCount = new Set(group.submissions.map((s) => s.userId)).size
    group.submissions.sort(
      (a, b) =>
        Number(b.status === 'submitted') - Number(a.status === 'submitted') ||
        new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    )
  }
  return Array.from(map.values()).sort((a, b) => b.pending - a.pending)
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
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
// Submission row — who submitted what, for which topic
// ---------------------------------------------------------------------------

function StatusPill({ status }: { status: string }) {
  if (status === 'approved') return <StatBadgeLabel tone="approved" label="Approved" />
  if (status === 'rejected') return <StatBadgeLabel tone="rejected" label="Rejected" />
  return <StatBadgeLabel tone="pending" label="Pending review" />
}

function StatBadgeLabel({ tone, label }: { tone: 'pending' | 'approved' | 'rejected'; label: string }) {
  const cls =
    tone === 'pending'
      ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
      : tone === 'approved'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
      : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{label}</span>
}

function SubmissionRow({ submission }: { submission: DashboardSubmission }) {
  const learner = submission.user
  const link = submissionLink(submission)
  const topic = submission.contentItem
  const moduleTitle = topic?.module?.title

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      {/* Who */}
      <div className="flex min-w-0 items-start gap-3 sm:w-72 sm:shrink-0">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300">
          {(learner?.displayName ?? '?').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
              {learner?.displayName ?? 'Unknown user'}
            </span>
            {learner?.role && <RoleBadge role={learner.role} />}
          </div>
          {learner?.email && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{learner.email}</p>}
        </div>
      </div>

      {/* What */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-slate-700 dark:text-slate-300">
          {moduleTitle && <span className="text-slate-400">{moduleTitle} › </span>}
          {topic?.title ?? 'Unknown topic'}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          <span>{SUBMISSION_TYPE_LABELS[submission.submissionType] ?? submission.submissionType}</span>
          <span aria-hidden>·</span>
          <span>{new Date(submission.submittedAt).toLocaleString()}</span>
          {link && (
            <>
              <span aria-hidden>·</span>
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                title={link}
                className="inline-flex items-center gap-1 text-cyan-600 hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                {hostnameOf(link)}
              </a>
            </>
          )}
        </div>
        {submission.submissionType === 'text' && submission.textContent && (
          <p className="mt-1 flex items-start gap-1 text-xs text-slate-500 dark:text-slate-400">
            <FileText className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="line-clamp-2 whitespace-pre-wrap break-words">{submission.textContent}</span>
          </p>
        )}
      </div>

      <StatusPill status={submission.status} />
    </li>
  )
}

// ---------------------------------------------------------------------------
// Course card — the course a submission came from, then its submissions
// ---------------------------------------------------------------------------

function CourseRow({ group }: { group: CourseGroup }) {
  const [expanded, setExpanded] = useState(true)

  return (
    <div className="overflow-hidden rounded-xl border border-slate-100 bg-white dark:border-white/5 dark:bg-white/[0.02]">
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          {expanded
            ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
          <BookOpen className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-200">
              {group.courseTitle}
            </span>
            <span className="block text-xs text-slate-400">
              {group.total} submission{group.total !== 1 ? 's' : ''} from {group.learnerCount}{' '}
              {group.learnerCount !== 1 ? 'people' : 'person'}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-1.5">
          <StatBadge count={group.pending} tone="pending" />
          <StatBadge count={group.approved} tone="approved" />
          <StatBadge count={group.rejected} tone="rejected" />
        </div>
        <Link
          href={`/courses/${group.courseSlug}/submissions`}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-600 hover:bg-cyan-500/10"
        >
          Review
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {expanded && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-white/5 dark:border-white/5">
          {group.submissions.map((s) => (
            <SubmissionRow key={s.id} submission={s} />
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// By-Course tab
// ---------------------------------------------------------------------------

function ByCourseTab({ submissions }: { submissions: DashboardSubmission[] }) {
  const groups = groupByCourse(submissions)

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <Inbox className="h-10 w-10 text-slate-200 dark:text-white/10" />
        <p className="text-sm text-slate-400">No submissions yet.</p>
      </div>
    )
  }

  const totalPending = groups.reduce((n, g) => n + g.pending, 0)

  return (
    <div className="space-y-3">
      {totalPending > 0 && (
        <p className="text-sm text-amber-600 dark:text-amber-400">
          {totalPending} submission{totalPending !== 1 ? 's' : ''} awaiting review
        </p>
      )}
      {groups.map((g) => (
        <CourseRow key={g.courseId} group={g} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// By-Batch tab — groups course groups by batch
// ---------------------------------------------------------------------------

function groupByBatch(submissions: DashboardSubmission[]): BatchGroup[] {
  // We don't have batch data from the submissions API — show course groups with
  // a note that batch breakdown requires the Batches module.
  const courses = groupByCourse(submissions)
  return [
    {
      batchId: null,
      batchName: 'All courses (batch breakdown not available)',
      courseGroups: courses,
      pending: courses.reduce((n, c) => n + c.pending, 0),
      approved: courses.reduce((n, c) => n + c.approved, 0),
      rejected: courses.reduce((n, c) => n + c.rejected, 0),
      total: courses.reduce((n, c) => n + c.total, 0),
    },
  ]
}

function ByBatchTab({ submissions }: { submissions: DashboardSubmission[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const batches = groupByBatch(submissions)

  if (batches.length === 0 || batches[0].courseGroups.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <Package className="h-10 w-10 text-slate-200 dark:text-white/10" />
        <p className="text-sm text-slate-400">No submissions yet.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {batches.map((batch) => {
        const key = batch.batchId ?? '__all__'
        const isExpanded = expanded.has(key)
        return (
          <div key={key} className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setExpanded((prev) => {
                const next = new Set(prev)
                if (next.has(key)) next.delete(key)
                else next.add(key)
                return next
              })}
              className="flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              {isExpanded
                ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
              <span className="min-w-0 flex-1 text-sm font-semibold text-slate-800 dark:text-slate-200">
                {batch.batchName}
              </span>
              <div className="flex items-center gap-1.5">
                <StatBadge count={batch.pending} tone="pending" />
                <StatBadge count={batch.approved} tone="approved" />
                <StatBadge count={batch.rejected} tone="rejected" />
              </div>
            </button>
            {isExpanded && (
              <div className="border-t border-slate-100 p-3 space-y-2 dark:border-white/5">
                {batch.courseGroups.map((g) => (
                  <CourseRow key={g.courseId} group={g} />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function SubmissionsPage() {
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
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load submissions.'))
      .finally(() => setLoading(false))
  }, [token])

  // Course authors, plus learners who contribute to a course or own a track (the API scopes the list).
  const canAccess = user?.role !== undefined && (user.role !== 'learner' || !!user.canReviewSubmissions)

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
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Submissions</h1>
        <p className="mt-1 text-sm text-slate-500">Review learner submissions across your courses.</p>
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

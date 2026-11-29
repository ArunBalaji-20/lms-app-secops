'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  getCourseBySlug,
  listAllSubmissions,
  listCourseEnrollments,
  listCourseProgress,
  type AdminEnrollment,
  type CourseDetail,
  type CourseProgressRecord,
  type CourseDetailContentItem,
  type DashboardSubmission,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import { deriveTitleLabel } from '@/lib/formatMarkdown'

type ViewMode = 'learners' | 'topics'

interface LearnerSummary {
  userId: string
  displayName: string
  email: string
  avatarUrl: string | null
  /** Distinct topics in this course the learner has marked complete. */
  completedTopics: number
  submitted: number
  approved: number
  rejected: number
  pending: number
  submissions: DashboardSubmission[]
}

interface TopicSummary {
  contentItemId: string
  title: string
  moduleTitle: string
  submitted: number
  approved: number
  rejected: number
  pending: number
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === 'approved'
      ? 'bg-emerald-500'
      : status === 'rejected'
        ? 'bg-red-500'
        : 'bg-amber-400'
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} />
}

function MiniBar({
  approved,
  pending,
  rejected,
  total,
}: {
  approved: number
  pending: number
  rejected: number
  total: number
}) {
  if (total === 0) return <span className="text-xs text-slate-400">No submissions</span>
  const approvedPct = (approved / total) * 100
  const pendingPct = (pending / total) * 100
  const rejectedPct = (rejected / total) * 100
  return (
    <div className="flex w-full items-center gap-2">
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
        <div
          className="absolute left-0 top-0 h-full bg-emerald-500"
          style={{ width: `${approvedPct}%` }}
        />
        <div
          className="absolute top-0 h-full bg-amber-400"
          style={{ left: `${approvedPct}%`, width: `${pendingPct}%` }}
        />
        <div
          className="absolute top-0 h-full bg-red-400"
          style={{ left: `${approvedPct + pendingPct}%`, width: `${rejectedPct}%` }}
        />
      </div>
      <span className="shrink-0 text-[11px] text-slate-500">
        {approved}/{total}
      </span>
    </div>
  )
}

function LearnerCard({ learner, totalTopics }: { learner: LearnerSummary; totalTopics: number }) {
  const [expanded, setExpanded] = useState(false)
  const total = learner.submitted
  const completionPct = totalTopics > 0 ? Math.round((learner.completedTopics / totalTopics) * 100) : 0

  return (
    <div className="rounded-xl border border-slate-200 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div
        className="flex cursor-pointer items-center gap-4 px-4 py-3"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300">
          {learner.displayName.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {learner.displayName}
          </p>
          <p className="text-xs text-slate-400">{learner.email}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {learner.completedTopics}/{totalTopics} topics completed · {completionPct}%
          </p>
        </div>
        <div className="hidden w-48 sm:block">
          <MiniBar
            approved={learner.approved}
            pending={learner.pending}
            rejected={learner.rejected}
            total={total}
          />
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs">
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <Check className="h-3 w-3" />
            {learner.approved}
          </span>
          <span className="text-amber-600 dark:text-amber-400">{learner.pending} pending</span>
          {learner.rejected > 0 && (
            <span className="flex items-center gap-1 text-red-600 dark:text-red-400">
              <X className="h-3 w-3" />
              {learner.rejected}
            </span>
          )}
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-100 px-4 py-3 dark:border-white/5">
          {learner.submissions.length === 0 && (
            <p className="text-xs text-slate-400">No submissions yet.</p>
          )}
          <div className="space-y-2">
            {learner.submissions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 truncate text-slate-600 dark:text-slate-300">
                  <StatusDot status={s.status} />
                  {deriveTitleLabel(s.contentItem?.title ?? 'Unknown', 60)}
                </span>
                <div className="flex shrink-0 items-center gap-2 text-slate-400">
                  <span className="capitalize">{s.status}</span>
                  <span>·</span>
                  <span>{new Date(s.submittedAt).toLocaleDateString()}</span>
                  <Link
                    href={`/courses/${s.contentItem?.module?.course.slug}/submissions`}
                    className="text-cyan-600 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function TopicRow({ topic }: { topic: TopicSummary }) {
  const total = topic.submitted
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white/70 px-4 py-3 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          {deriveTitleLabel(topic.title, 70)}
        </p>
        <p className="text-xs text-slate-400">{topic.moduleTitle}</p>
      </div>
      <div className="hidden w-48 sm:block">
        <MiniBar
          approved={topic.approved}
          pending={topic.pending}
          rejected={topic.rejected}
          total={total}
        />
      </div>
      <div className="flex shrink-0 items-center gap-3 text-xs">
        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Check className="h-3 w-3" />
          {topic.approved}
        </span>
        <span className="text-amber-600 dark:text-amber-400">{topic.pending} pending</span>
        {topic.rejected > 0 && (
          <span className="text-red-600 dark:text-red-400">{topic.rejected} rejected</span>
        )}
      </div>
    </div>
  )
}

function CourseProgressContent({ slug }: { slug: string }) {
  const { token } = useAuth()

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [allSubmissions, setAllSubmissions] = useState<DashboardSubmission[]>([])
  const [enrollments, setEnrollments] = useState<AdminEnrollment[]>([])
  const [progress, setProgress] = useState<CourseProgressRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('learners')

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const courseData = await getCourseBySlug(token, slug)
      // All three are scoped to this course by the API and fetched across every page.
      const [submissions, enrollments, progress] = await Promise.all([
        listAllSubmissions(token, { courseId: courseData.id }),
        listCourseEnrollments(token, courseData.id),
        listCourseProgress(token, courseData.id),
      ])
      setCourse(courseData)
      setAllSubmissions(submissions)
      setEnrollments(enrollments)
      setProgress(progress)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load progress data.')
    } finally {
      setLoading(false)
    }
  }, [token, slug])

  useEffect(() => { load() }, [load])

  // Build learner summaries — everyone enrolled, plus anyone who completed a topic
  // or submitted work (e.g. unenrolled since), so no learner activity is hidden.
  const learnerMap = new Map<string, LearnerSummary>()
  const learnerEntry = (
    userId: string,
    u: { displayName: string; email: string; avatarUrl?: string | null },
  ): LearnerSummary => {
    let entry = learnerMap.get(userId)
    if (!entry) {
      entry = {
        userId,
        displayName: u.displayName,
        email: u.email,
        avatarUrl: u.avatarUrl ?? null,
        completedTopics: 0,
        submitted: 0,
        approved: 0,
        rejected: 0,
        pending: 0,
        submissions: [],
      }
      learnerMap.set(userId, entry)
    }
    return entry
  }
  for (const e of enrollments) {
    if (e.user) learnerEntry(e.userId, e.user)
  }
  const liveTopicIds = new Set(course?.modules.flatMap((m) => m.contentItems.map((ci) => ci.id)) ?? [])
  for (const p of progress) {
    // progress on a since-deleted topic doesn't count toward the course
    if (p.user && liveTopicIds.has(p.contentItemId)) learnerEntry(p.userId, p.user).completedTopics++
  }
  for (const s of allSubmissions) {
    if (!s.user) continue
    const entry = learnerEntry(s.userId, s.user)
    entry.submitted++
    if (s.status === 'approved') entry.approved++
    else if (s.status === 'rejected') entry.rejected++
    else entry.pending++
    entry.submissions.push(s)
  }
  const learners = Array.from(learnerMap.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  )

  // Build topic summaries from course modules + submission counts
  const topicSubMap = new Map<string, { approved: number; pending: number; rejected: number; submitted: number }>()
  for (const s of allSubmissions) {
    if (!s.contentItem) continue
    const id = s.contentItem.id
    let entry = topicSubMap.get(id)
    if (!entry) {
      entry = { approved: 0, pending: 0, rejected: 0, submitted: 0 }
      topicSubMap.set(id, entry)
    }
    entry.submitted++
    if (s.status === 'approved') entry.approved++
    else if (s.status === 'rejected') entry.rejected++
    else entry.pending++
  }

  // Flatten course modules to get all submission-required content items
  const requiredTopics: TopicSummary[] = []
  if (course) {
    for (const mod of course.modules) {
      for (const ci of mod.contentItems as CourseDetailContentItem[]) {
        const counts = topicSubMap.get(ci.id)
        if (!counts) continue
        requiredTopics.push({
          contentItemId: ci.id,
          title: ci.title,
          moduleTitle: mod.title,
          ...counts,
        })
      }
    }
  }

  const totalTopics = liveTopicIds.size
  const totalLearners = learners.length
  const totalSubmissions = allSubmissions.length
  const approvedCount = allSubmissions.filter((s) => s.status === 'approved').length
  const pendingCount = allSubmissions.filter((s) => s.status === 'submitted').length

  if (!token) return null

  return (
    <AppShell>
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={`/courses/${slug}`}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          {course && (
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              {deriveTitleLabel(course.title, 60)}
            </p>
          )}
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Learner Progress
          </h1>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!loading && (
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs text-slate-400">Learners</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{totalLearners}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs text-slate-400">Total submissions</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{totalSubmissions}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
            <p className="text-xs text-emerald-600 dark:text-emerald-400">Approved</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{approvedCount}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-3 dark:border-amber-500/20 dark:bg-amber-500/[0.06]">
            <p className="text-xs text-amber-600 dark:text-amber-400">Pending review</p>
            <p className="mt-1 text-2xl font-semibold text-amber-700 dark:text-amber-300">{pendingCount}</p>
          </div>
        </div>
      )}

      {/* View mode toggle */}
      <div className="mb-5 flex items-center gap-1 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setViewMode('learners')}
          className={`-mb-px flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors ${
            viewMode === 'learners'
              ? 'border-b-2 border-cyan-500 text-cyan-600'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          By learner
        </button>
        <button
          type="button"
          onClick={() => setViewMode('topics')}
          className={`-mb-px flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors ${
            viewMode === 'topics'
              ? 'border-b-2 border-cyan-500 text-cyan-600'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          By topic
        </button>
        <Link
          href={`/courses/${slug}/submissions`}
          className="ml-auto text-xs font-medium text-cyan-600 transition-colors hover:text-cyan-700"
        >
          Review submissions →
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : viewMode === 'learners' ? (
        learners.length === 0 ? (
          <EmptyState message="No learners are enrolled in this course yet." />
        ) : (
          <div className="space-y-3">
            {learners.map((l) => (
              <LearnerCard key={l.userId} learner={l} totalTopics={totalTopics} />
            ))}
          </div>
        )
      ) : (
        requiredTopics.length === 0 ? (
          <EmptyState message="No submissions found for any topic in this course." />
        ) : (
          <div className="space-y-3">
            {requiredTopics.map((t) => (
              <TopicRow key={t.contentItemId} topic={t} />
            ))}
          </div>
        )
      )}
    </AppShell>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 py-16 text-center dark:border-white/10">
      <Users className="h-8 w-8 text-slate-300" />
      <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{message}</p>
      <p className="text-xs text-slate-400">
        Enrolled learners, their completed topics and their submissions appear here.
      </p>
    </div>
  )
}

export default function CourseProgressPage() {
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug
  return <CourseProgressContent slug={slug} />
}

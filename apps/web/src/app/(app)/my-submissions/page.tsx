'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  MessageSquare,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { listAllSubmissions, type DashboardSubmission } from '@/lib/api'
import AppShell from '@/components/AppShell'
import { SubmissionPanel } from '@/components/courses/CourseReader'
import { SUBMISSION_TYPE_LABELS, submissionLink } from '@/lib/submissionTypes'

type StatusFilter = 'all' | 'submitted' | 'rejected' | 'approved'

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'rejected', label: 'Needs changes' },
  { value: 'submitted', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
]

// Sent-back work first (it needs the learner), then pending, then approved; newest first within each.
const STATUS_ORDER: Record<string, number> = { rejected: 0, submitted: 1, approved: 2 }

function StatusPill({ status }: { status: string }) {
  const [cls, Icon, label] =
    status === 'approved'
      ? ['bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300', Check, 'Approved']
      : status === 'rejected'
      ? ['bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300', XCircle, 'Needs changes']
      : ['bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300', Clock, 'Pending review']
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  )
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

function MySubmissionCard({
  token,
  submission,
  onSaved,
}: {
  token: string
  submission: DashboardSubmission
  onSaved: (updated: DashboardSubmission) => void
}) {
  const [resubmitting, setResubmitting] = useState(false)
  const topic = submission.contentItem
  const course = topic?.module?.course
  const link = submissionLink(submission)
  const canResubmit = submission.status !== 'approved' && !!topic
  const topicHref = course ? `/courses/${course.slug}?topic=${topic!.id}` : null

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {course?.title ?? 'Unknown course'}
            {topic?.module?.title && <span className="text-slate-400"> › {topic.module.title}</span>}
          </p>
          <h2 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{topic?.title ?? 'Unknown topic'}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{SUBMISSION_TYPE_LABELS[submission.submissionType] ?? submission.submissionType}</span>
            <span aria-hidden>·</span>
            <span>Submitted {new Date(submission.submittedAt).toLocaleDateString()}</span>
            {submission.reviewedAt && (
              <>
                <span aria-hidden>·</span>
                <span>
                  Reviewed {new Date(submission.reviewedAt).toLocaleDateString()}
                  {submission.reviewer && ` by ${submission.reviewer.displayName}`}
                </span>
              </>
            )}
            {link && (
              <>
                <span aria-hidden>·</span>
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link}
                  className="inline-flex items-center gap-1 text-cyan-600 hover:underline dark:text-cyan-300"
                >
                  <ExternalLink className="h-3 w-3" />
                  {hostnameOf(link)}
                </a>
              </>
            )}
          </div>
          {submission.submissionType === 'text' && submission.textContent && (
            <p className="mt-2 flex items-start gap-1 text-xs text-slate-500 dark:text-slate-400">
              <FileText className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="line-clamp-2 whitespace-pre-wrap break-words">{submission.textContent}</span>
            </p>
          )}
        </div>
        <StatusPill status={submission.status} />
      </div>

      {submission.reviewerNotes && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300">
          <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <span className="whitespace-pre-wrap break-words">{submission.reviewerNotes}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canResubmit && !resubmitting && (
          <button
            type="button"
            onClick={() => setResubmitting(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Resubmit
          </button>
        )}
        {topicHref && (
          <Link
            href={topicHref}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-cyan-300 hover:text-cyan-700 dark:border-white/10 dark:text-slate-300 dark:hover:border-cyan-500/40 dark:hover:text-cyan-300"
          >
            Open topic
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {resubmitting && topic && (
        <SubmissionPanel
          token={token}
          contentItemId={topic.id}
          allowedTypes={topic.allowedSubmissionTypes?.length ? topic.allowedSubmissionTypes : ['link', 'text']}
          instructions={topic.submissionInstructions}
          startEditing
          onSaved={(updated) => {
            setResubmitting(false)
            onSaved(updated)
          }}
        />
      )}
    </li>
  )
}

export default function MySubmissionsPage() {
  const { token, user } = useAuth()
  const [submissions, setSubmissions] = useState<DashboardSubmission[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<StatusFilter>('all')

  useEffect(() => {
    if (!token || !user?.id) return
    let cancelled = false
    // ?userId=<self> is always "my own submissions", whatever the caller's role.
    listAllSubmissions(token, { userId: user.id })
      .then((list) => { if (!cancelled) setSubmissions(list) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load your submissions.') })
    return () => { cancelled = true }
  }, [token, user?.id])

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: 0, submitted: 0, rejected: 0, approved: 0 }
    for (const s of submissions ?? []) {
      c.all++
      if (s.status in c) c[s.status as StatusFilter]++
    }
    return c
  }, [submissions])

  const visible = useMemo(
    () =>
      (submissions ?? [])
        .filter((s) => filter === 'all' || s.status === filter)
        .sort(
          (a, b) =>
            (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
            new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
        ),
    [submissions, filter],
  )

  function handleSaved(updated: DashboardSubmission) {
    setSubmissions((prev) => prev?.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)) ?? prev)
  }

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">My Submissions</h1>
        <p className="mt-1 text-sm text-slate-500">
          Everything you&apos;ve handed in, with reviewer feedback. Resubmit anything that isn&apos;t approved yet.
        </p>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : submissions === null ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your submissions…
        </div>
      ) : submissions.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 py-12 text-center dark:border-white/15">
          <Inbox className="h-6 w-6 text-slate-400" />
          <p className="text-sm text-slate-500">You haven&apos;t submitted any work yet.</p>
          <Link href="/courses" className="text-sm font-medium text-cyan-600 hover:underline dark:text-cyan-300">
            Go to My Courses
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const active = filter === f.value
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilter(f.value)}
                  aria-pressed={active}
                  className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-700 ring-cyan-500/40 dark:text-cyan-200'
                      : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-100 dark:bg-white/[0.02] dark:text-slate-400 dark:ring-white/10 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {f.label}
                  <span className="ml-1 opacity-70">{counts[f.value]}</span>
                </button>
              )
            })}
          </div>

          {visible.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">Nothing here.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {visible.map((s) => (
                <MySubmissionCard key={s.id} token={token!} submission={s} onSaved={handleSaved} />
              ))}
            </ul>
          )}
        </>
      )}
    </AppShell>
  )
}

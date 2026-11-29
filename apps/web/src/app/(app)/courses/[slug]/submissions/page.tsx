'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  getCourseBySlug,
  listAllSubmissions,
  reviewSubmission,
  type CourseDetail,
  type DashboardSubmission,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import { SUBMISSION_TYPE_LABELS, submissionLink } from '@/lib/submissionTypes'
import { deriveTitleLabel } from '@/lib/formatMarkdown'

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'submitted', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
] as const

const STATUS_STYLES: Record<string, string> = {
  submitted: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  approved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  rejected: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[status] ?? 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
      {status}
    </span>
  )
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function SubmissionTypeLabel({ type, link, fileName }: { type: string; link: string | null; fileName: string | null }) {
  if (link) {
    // Show where the link goes (github.com, drive.google.com…) so reviewers can tell at a glance.
    return (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={link}
        className="flex items-center gap-1 text-xs text-cyan-600 hover:underline"
      >
        <ExternalLink className="h-3 w-3 shrink-0" />
        {hostnameOf(link)}
      </a>
    )
  }
  if (type === 'file_upload') {
    return (
      <span className="flex items-center gap-1 text-xs text-slate-500">
        <FileText className="h-3 w-3 shrink-0" />
        {fileName ?? 'File upload'}
      </span>
    )
  }
  return <span className="text-xs text-slate-500">{SUBMISSION_TYPE_LABELS[type] ?? type}</span>
}

function ReviewPanel({
  submission,
  onReviewed,
  onClose,
}: {
  submission: DashboardSubmission
  onReviewed: (updated: DashboardSubmission) => void
  onClose: () => void
}) {
  const { token } = useAuth()
  const [notes, setNotes] = useState(submission.reviewerNotes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(status: 'approved' | 'rejected') {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      const updated = await reviewSubmission(token, submission.id, {
        status,
        reviewerNotes: notes.trim() || undefined,
      })
      onReviewed(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save review.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <MessageSquare className="h-3.5 w-3.5" />
          Review submission
        </p>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {submissionLink(submission) && (
        <a
          href={submissionLink(submission)!}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-1.5 text-xs text-cyan-600 hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span className="break-all">{submissionLink(submission)}</span>
        </a>
      )}
      {submission.submissionType === 'file_upload' && submission.fileName && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
          <FileText className="h-3.5 w-3.5" />
          {submission.fileName}
          {submission.fileSizeBytes && (
            <span className="text-slate-400">({(submission.fileSizeBytes / 1024).toFixed(1)} KB)</span>
          )}
        </p>
      )}
      {submission.submissionType === 'text' && (
        submission.textContent ? (
          <p className="mt-2 whitespace-pre-wrap break-words rounded-md bg-white p-2 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-300">
            {submission.textContent}
          </p>
        ) : (
          <p className="mt-2 text-xs italic text-slate-500">Text submission — no answer was saved.</p>
        )
      )}

      {submission.contentItem?.submissionInstructions && (
        <div className="mt-2 rounded-lg border border-cyan-100 bg-cyan-50 p-2.5 text-xs text-cyan-700 dark:border-indigo-500/20 dark:bg-cyan-500/10 dark:text-cyan-300">
          <span className="font-semibold">Instructions: </span>
          {submission.contentItem.submissionInstructions}
        </div>
      )}

      <div className="mt-3">
        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Reviewer notes (optional)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="Feedback for the learner…"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
        />
      </div>

      {error && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => submit('approved')}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Approve
        </button>
        <button
          type="button"
          onClick={() => submit('rejected')}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
          Reject
        </button>
      </div>
    </div>
  )
}

function SubmissionRow({
  submission,
  onReviewed,
}: {
  submission: DashboardSubmission
  onReviewed: (updated: DashboardSubmission) => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="rounded-xl border border-slate-200 bg-white/70 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
      <div
        className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {submission.user?.displayName ?? submission.userId}
            </span>
            {submission.user?.email && (
              <span className="text-xs text-slate-400">{submission.user.email}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="truncate font-medium text-slate-700 dark:text-slate-300">
              {deriveTitleLabel(submission.contentItem?.title ?? 'Unknown topic', 60)}
            </span>
            {submission.contentItem?.module && (
              <>
                <span className="text-slate-300">·</span>
                <span className="truncate">{submission.contentItem.module.title}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <SubmissionTypeLabel
            type={submission.submissionType}
            link={submissionLink(submission)}
            fileName={submission.fileName}
          />
          <StatusBadge status={submission.status} />
          <span className="text-xs text-slate-400">
            {new Date(submission.submittedAt).toLocaleDateString()}
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-100 px-4 py-3 dark:border-white/5">
          {submission.reviewer && submission.status !== 'submitted' && (
            <p className="mb-2 text-xs text-slate-500">
              Reviewed by <span className="font-medium">{submission.reviewer.displayName}</span>
              {submission.reviewedAt && ` on ${new Date(submission.reviewedAt).toLocaleDateString()}`}
              {submission.reviewerNotes && (
                <span className="ml-1 text-slate-700 dark:text-slate-300">
                  — &ldquo;{submission.reviewerNotes}&rdquo;
                </span>
              )}
            </p>
          )}

          {submission.status !== 'approved' && (
            <ReviewPanel
              submission={submission}
              onReviewed={onReviewed}
              onClose={() => setExpanded(false)}
            />
          )}

          {submission.status === 'approved' && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              This submission has been approved.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

const CLIENT_PAGE_SIZE = 20

function CourseSubmissionsContent({ slug }: { slug: string }) {
  const { token } = useAuth()

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [allSubmissions, setAllSubmissions] = useState<DashboardSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeStatus, setActiveStatus] = useState<string>('')
  const [page, setPage] = useState(1)

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const courseData = course ?? (await getCourseBySlug(token, slug))
      // Every submission for this course, across all pages — the API filters by course.
      const submissions = await listAllSubmissions(token, { courseId: courseData.id })
      setCourse(courseData)
      setAllSubmissions(submissions)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load submissions.')
    } finally {
      setLoading(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, slug])

  useEffect(() => { load() }, [load])

  function handleReviewed(updated: DashboardSubmission) {
    setAllSubmissions((prev) => prev.map((s) => s.id === updated.id ? updated : s))
  }

  function handleTabChange(status: string) {
    setActiveStatus(status)
    setPage(1)
  }

  const filtered = activeStatus
    ? allSubmissions.filter((s) => s.status === activeStatus)
    : allSubmissions
  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / CLIENT_PAGE_SIZE))
  const submissions = filtered.slice((page - 1) * CLIENT_PAGE_SIZE, page * CLIENT_PAGE_SIZE)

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
            Submissions
          </h1>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Status tabs */}
      <div className="mb-5 flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-white/10">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => handleTabChange(tab.value)}
            className={`-mb-px shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
              activeStatus === tab.value
                ? 'border-b-2 border-cyan-500 text-cyan-600'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
        {!loading && (
          <span className="ml-auto shrink-0 whitespace-nowrap pl-2 text-xs text-slate-400">
            {total} submission{total !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : submissions.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 py-16 text-center dark:border-white/10">
          <FileText className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">No submissions yet</p>
          <p className="text-xs text-slate-400">
            {activeStatus
              ? `No ${activeStatus} submissions found.`
              : 'Submissions from learners will appear here once they submit their work.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {submissions.map((s) => (
            <SubmissionRow key={s.id} submission={s} onReviewed={handleReviewed} />
          ))}
        </div>
      )}

      {totalPages > 1 && !loading && (
        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Next
          </button>
        </div>
      )}
    </AppShell>
  )
}

export default function CourseSubmissionsPage() {
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug
  return <CourseSubmissionsContent slug={slug} />
}

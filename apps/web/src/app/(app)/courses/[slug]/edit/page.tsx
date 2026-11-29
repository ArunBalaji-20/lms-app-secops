'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Route,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  addContributor,
  createContentItem,
  createModule,
  createTopicResource,
  deleteContentItem,
  deleteModule,
  deleteTopicResource,
  getCourseBySlug,
  getContentItem,
  listContributors,
  listSubmissions,
  removeContributor,
  reviewSubmission,
  reorderModules,
  searchUsers,
  updateContentItem,
  updateModule,
  type ContentItemDetail,
  type ContentItemResource,
  type Contributor,
  type CourseDetail,
  type CreatedContentItemDetail,
  type CreatedModuleSummary,
  type DashboardSubmission,
  type UserSearchResult,
} from '@/lib/api'
import PublishPanel from '@/components/courses/PublishPanel'
import EditCoursePanel from '@/components/courses/EditCoursePanel'
import DeleteCourseButton from '@/components/courses/DeleteCourseButton'
import TransferOwnershipPanel from '@/components/courses/TransferOwnershipPanel'
import AppShell from '@/components/AppShell'
import ConfirmDialog from '@/components/ConfirmDialog'
import SubmissionSettings from '@/components/courses/SubmissionSettings'
import {
  EMPTY_SUBMISSION_CONFIG,
  SUBMISSION_TYPE_LABELS,
  submissionConfigError,
  submissionConfigFrom,
  submissionConfigCreatePayload,
  submissionConfigPayload,
  submissionLink,
  type SubmissionConfig,
} from '@/lib/submissionTypes'

// ---------------------------------------------------------------------------
// Local state types
// ---------------------------------------------------------------------------
interface EditorModule {
  id: string
  courseId: string
  title: string
  description: string | null
  sortOrder: number
  isExpanded: boolean
  contentItems: EditorItem[]
}

interface EditorItem {
  id: string
  moduleId: string
  title: string
  contentType: string
  url: string | null
  durationMinutes: number | null
  sortOrder: number
  isRequired: boolean
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const CONTENT_TYPES: { value: string; label: string }[] = [
  { value: 'markdown', label: 'Markdown / Text' },
  { value: 'doc_link', label: 'Document Link' },
  { value: 'youtube_embed', label: 'YouTube Video' },
  { value: 'udemy_link', label: 'Udemy Course' },
  { value: 'confluence_link', label: 'Confluence Page' },
  { value: 'pdf', label: 'PDF' },
]

const RESOURCE_TYPES: { value: string; label: string }[] = [
  { value: 'article', label: 'Article' },
  { value: 'video', label: 'Video' },
  { value: 'documentation', label: 'Documentation' },
  { value: 'course', label: 'Course' },
  { value: 'doc_link', label: 'Document Link' },
  { value: 'confluence_link', label: 'Confluence Page' },
  { value: 'udemy_link', label: 'Udemy Course' },
]

function urlLabel(contentType: string): string {
  if (contentType === 'youtube_embed') return 'YouTube URL'
  if (contentType === 'udemy_link') return 'Udemy URL'
  if (contentType === 'confluence_link') return 'Confluence URL'
  if (contentType === 'pdf') return 'PDF URL'
  return 'Document URL'
}

// ---------------------------------------------------------------------------
// Shared input class
// ---------------------------------------------------------------------------
const inputCls =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100'

const textareaCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100'

const labelCls = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400'

// ---------------------------------------------------------------------------
// Add Module Form (bottom of left panel)
// ---------------------------------------------------------------------------
function AddModuleForm({
  onAdd,
  onCancel,
}: {
  onAdd: (title: string, description: string) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(title.trim(), description.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add module.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded-xl border border-cyan-500/20 bg-white p-3 shadow-sm dark:border-cyan-500/30 dark:bg-slate-900">
      <div>
        <label className={labelCls}>Module title *</label>
        <input
          type="text"
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Introduction"
          className={inputCls}
        />
      </div>
      <div>
        <label className={labelCls}>Description</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional"
          className={inputCls}
        />
      </div>
      {error && (
        <p className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          Add module
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Inline Module Edit Form
// ---------------------------------------------------------------------------
function ModuleEditForm({
  module,
  onSave,
  onCancel,
}: {
  module: EditorModule
  onSave: (title: string, description: string) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(module.title)
  const [description, setDescription] = useState(module.description ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    setError(null)
    try {
      await onSave(title.trim(), description.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-cyan-500/20 bg-white p-2.5 dark:border-cyan-500/30 dark:bg-slate-900">
      <input
        type="text"
        required
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className={inputCls}
      />
      <input
        type="text"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Description (optional)"
        className={inputCls}
      />
      {error && (
        <p className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          <Check className="h-3 w-3" />
          Save
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Add Content Item Form (inline within a module)
// ---------------------------------------------------------------------------
function AddContentItemForm({
  onAdd,
  onCancel,
}: {
  onAdd: (title: string, contentType: string, submissionConfig: SubmissionConfig) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState('')
  const [contentType, setContentType] = useState('markdown')
  const [submission, setSubmission] = useState<SubmissionConfig>(EMPTY_SUBMISSION_CONFIG)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || submissionConfigError(submission)) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(title.trim(), contentType, submission)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add content item.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="ml-4 mt-1 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/5">
      <input
        type="text"
        required
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Content item title"
        className={inputCls}
      />
      <select
        value={contentType}
        onChange={(e) => setContentType(e.target.value)}
        className={inputCls}
      >
        {CONTENT_TYPES.map((ct) => (
          <option key={ct.value} value={ct.value}>{ct.label}</option>
        ))}
      </select>

      <div className="pt-1">
        <SubmissionSettings value={submission} onChange={setSubmission} disabled={saving} />
      </div>

      {error && (
        <p className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim() || !!submissionConfigError(submission)}
          className="flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          Add
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Resource row (in the right panel)
// ---------------------------------------------------------------------------
function ResourceRow({
  resource,
  onDelete,
}: {
  resource: ContentItemResource
  /** Omitted for contributors — only the course creator or an admin can delete. */
  onDelete?: (id: string) => void
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 dark:border-white/5 dark:bg-white/[0.02]">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{resource.title}</p>
        <a
          href={resource.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 truncate text-xs text-cyan-600 hover:underline"
        >
          <ExternalLink className="h-3 w-3 shrink-0" />
          {resource.url}
        </a>
      </div>
      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] capitalize text-slate-500 dark:bg-white/10">
        {resource.resourceType}
      </span>
      {onDelete && (
        <button
          type="button"
          onClick={() => onDelete(resource.id)}
          className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Add Resource Form
// ---------------------------------------------------------------------------
function AddResourceForm({
  onAdd,
  onCancel,
}: {
  onAdd: (resourceType: string, title: string, url: string) => Promise<void>
  onCancel: () => void
}) {
  const [resourceType, setResourceType] = useState('article')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !url.trim()) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(resourceType, title.trim(), url.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add resource.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>Type</label>
          <select
            value={resourceType}
            onChange={(e) => setResourceType(e.target.value)}
            className={inputCls}
          >
            {RESOURCE_TYPES.map((rt) => (
              <option key={rt.value} value={rt.value}>{rt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Title *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Resource title"
            className={inputCls}
          />
        </div>
      </div>
      <div>
        <label className={labelCls}>URL *</label>
        <input
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          className={inputCls}
        />
      </div>
      {error && (
        <p className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim() || !url.trim()}
          className="flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          Add resource
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Contributors panel (left column, below module list — creator/admin only)
// ---------------------------------------------------------------------------
function ContributorsPanel({ token, courseId }: { token: string; courseId: string }) {
  const [contributors, setContributors] = useState<Contributor[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<UserSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  useEffect(() => {
    listContributors(token, courseId)
      .then(setContributors)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [token, courseId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const users = await searchUsers(token, query.trim(), 10)
        const contributorIds = new Set(contributors.map((c) => c.userId))
        setResults(users.filter((u) => !contributorIds.has(u.id)))
      } catch {
        setResults([])
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query, contributors]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAdd(userId: string) {
    setAddingId(userId)
    try {
      const c = await addContributor(token, courseId, userId)
      setContributors((prev) => [...prev, c])
      setResults((prev) => prev.filter((u) => u.id !== userId))
      setQuery('')
    } catch {
      // silently ignore
    } finally {
      setAddingId(null)
    }
  }

  async function handleRemove(userId: string) {
    setRemovingId(userId)
    try {
      await removeContributor(token, courseId, userId)
      setContributors((prev) => prev.filter((c) => c.userId !== userId))
    } catch {
      // silently ignore
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-white/5">
        <Users className="h-4 w-4 text-slate-400" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Contributors</h3>
      </div>

      <div className="p-3 space-y-2">
        {loading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
          </div>
        ) : (
          <>
            {contributors.length === 0 && (
              <p className="py-2 text-center text-xs text-slate-400">No contributors yet.</p>
            )}
            {contributors.map((c) => (
              <div key={c.userId} className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-2.5 py-2 dark:border-white/5 dark:bg-white/[0.02]">
                <div className="h-5 w-5 shrink-0 rounded-full bg-cyan-100 flex items-center justify-center dark:bg-cyan-500/20">
                  <span className="text-[9px] font-bold text-cyan-600 dark:text-cyan-300">
                    {c.user.displayName.charAt(0).toUpperCase()}
                  </span>
                </div>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">{c.user.displayName}</span>
                <span className="shrink-0 text-[10px] capitalize text-slate-400">{c.user.role}</span>
                {removingId === c.userId ? (
                  <Loader2 className="h-3 w-3 animate-spin text-slate-300" />
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRemove(c.userId)}
                    className="shrink-0 rounded p-0.5 text-slate-300 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}

            {/* Search */}
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Add contributor…"
                className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
              />
              {searching && (
                <Loader2 className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin text-slate-400" />
              )}
            </div>

            {results.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900 overflow-hidden">
                {results.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    disabled={addingId === u.id}
                    onClick={() => handleAdd(u.id)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50"
                  >
                    {addingId === u.id ? (
                      <Loader2 className="h-3 w-3 animate-spin text-slate-400" />
                    ) : (
                      <UserPlus className="h-3 w-3 text-slate-400" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">{u.displayName}</span>
                    <span className="shrink-0 text-[10px] capitalize text-slate-400">{u.role}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Submissions section (inside content item editor — when requiresSubmission)
// ---------------------------------------------------------------------------
function SubmissionsSection({ token, contentItemId }: { token: string; contentItemId: string }) {
  const [submissions, setSubmissions] = useState<DashboardSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')
  const [reviewing, setReviewing] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    listSubmissions(token, { contentItemId, pageSize: 100 })
      .then((res) => { if (!cancelled) setSubmissions(res.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [contentItemId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleReview(id: string, status: 'approved' | 'rejected') {
    setReviewing(true)
    try {
      const updated = await reviewSubmission(token, id, { status, reviewerNotes: reviewNotes.trim() || undefined })
      setSubmissions((prev) => prev.map((s) => (s.id === id ? updated : s)))
      setReviewingId(null)
      setReviewNotes('')
    } catch {
      // silently ignore
    } finally {
      setReviewing(false)
    }
  }

  function statusBadge(status: string) {
    if (status === 'submitted') return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
        <Clock className="h-2.5 w-2.5" />Pending
      </span>
    )
    if (status === 'approved') return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
        <Check className="h-2.5 w-2.5" />Approved
      </span>
    )
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300">
        <XCircle className="h-2.5 w-2.5" />Rejected
      </span>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-white/5">
        <Inbox className="h-4 w-4 text-slate-400" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Submissions
          {!loading && <span className="ml-1.5 font-normal text-slate-300">({submissions.length})</span>}
        </h3>
      </div>

      <div className="p-4 space-y-2">
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
          </div>
        ) : error ? (
          <p className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5" />{error}
          </p>
        ) : submissions.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400">No submissions yet.</p>
        ) : (
          submissions.map((s) => (
            <div key={s.id} className="rounded-xl border border-slate-100 bg-white dark:border-white/5 dark:bg-white/[0.02]">
              <div className="flex items-center gap-2 px-3 py-2.5">
                <div className="h-6 w-6 shrink-0 rounded-full bg-cyan-100 flex items-center justify-center dark:bg-cyan-500/20">
                  <span className="text-[9px] font-bold text-cyan-600 dark:text-cyan-300">
                    {(s.user?.displayName ?? '?').charAt(0).toUpperCase()}
                  </span>
                </div>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                  {s.user?.displayName ?? s.user?.email ?? 'Unknown'}
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">{SUBMISSION_TYPE_LABELS[s.submissionType] ?? s.submissionType}</span>
                {statusBadge(s.status)}
                {s.status !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => { setReviewingId(s.id); setReviewNotes(s.reviewerNotes ?? '') }}
                    className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                  >
                    Review
                  </button>
                )}
              </div>

              {submissionLink(s) && (
                <div className="border-t border-slate-50 px-3 py-1.5 dark:border-white/5">
                  <a
                    href={submissionLink(s)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[10px] text-cyan-600 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span className="break-all">{submissionLink(s)}</span>
                  </a>
                </div>
              )}

              {s.submissionType === 'text' && s.textContent && (
                <div className="border-t border-slate-50 px-3 py-1.5 dark:border-white/5">
                  <p className="whitespace-pre-wrap break-words text-[11px] text-slate-600 dark:text-slate-300">
                    {s.textContent}
                  </p>
                </div>
              )}

              {reviewingId === s.id && (
                <div className="border-t border-slate-100 p-3 space-y-2 dark:border-white/5">
                  <textarea
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Reviewer notes (optional)"
                    rows={2}
                    className={textareaCls}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => handleReview(s.id, 'approved')}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {reviewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => handleReview(s.id, 'rejected')}
                      className="flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {reviewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3" />}
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => { setReviewingId(null); setReviewNotes('') }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Right panel — Content item editor
// ---------------------------------------------------------------------------
function ContentItemEditor({
  token,
  item,
  detailCache,
  onDetailLoaded,
  onItemUpdated,
  canDelete,
  locked,
}: {
  token: string
  item: EditorItem
  detailCache: Record<string, ContentItemDetail>
  onDetailLoaded: (detail: ContentItemDetail) => void
  onItemUpdated: (updated: Partial<EditorItem>) => void
  canDelete: boolean
  /** The course is published — content is read-only (the API rejects edits with 409). */
  locked: boolean
}) {
  const cached = detailCache[item.id] ?? null
  const [loading, setLoading] = useState(!cached)
  const [loadError, setLoadError] = useState<string | null>(null)

  // form state — initialised from item, updated when item changes
  const [title, setTitle] = useState(item.title)
  const [contentType, setContentType] = useState(item.contentType)
  const [url, setUrl] = useState(item.url ?? '')
  const [body, setBody] = useState(cached?.body ?? '')
  const [durationMinutes, setDurationMinutes] = useState(
    item.durationMinutes != null ? String(item.durationMinutes) : '',
  )
  const [isRequired, setIsRequired] = useState(item.isRequired)
  const [submission, setSubmission] = useState<SubmissionConfig>(() => submissionConfigFrom(cached))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // resources state derived from cache
  const [resources, setResources] = useState<ContentItemResource[]>(cached?.resources ?? [])
  const [showAddResource, setShowAddResource] = useState(false)
  const [confirmDeleteResource, setConfirmDeleteResource] = useState<ContentItemResource | null>(null)
  const [deletingResourceId, setDeletingResourceId] = useState<string | null>(null)

  // load detail if not cached
  useEffect(() => {
    if (cached) {
      setBody(cached.body ?? '')
      setResources(cached.resources)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    getContentItem(token, item.id)
      .then((detail) => {
        if (cancelled) return
        onDetailLoaded(detail)
        setBody(detail.body ?? '')
        setResources(detail.resources)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Could not load item.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [item.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // sync form when item changes (e.g. selecting a different item)
  useEffect(() => {
    setTitle(item.title)
    setContentType(item.contentType)
    setUrl(item.url ?? '')
    setDurationMinutes(item.durationMinutes != null ? String(item.durationMinutes) : '')
    setIsRequired(item.isRequired)
    setSaveError(null)
    setSaved(false)
  }, [item.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // sync submission fields when detail loads
  useEffect(() => {
    if (!cached) return
    setSubmission(submissionConfigFrom(cached))
  }, [item.id, cached?.requiresSubmission, cached?.allowedSubmissionTypes, cached?.submissionInstructions]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || submissionConfigError(submission)) return
    setSaving(true)
    setSaveError(null)
    setSaved(false)
    try {
      const updated = await updateContentItem(token, item.id, {
        title: title.trim(),
        contentType,
        url: contentType !== 'markdown' ? (url.trim() || null) : null,
        body: contentType === 'markdown' ? (body.trim() || null) : null,
        durationMinutes: durationMinutes ? Number(durationMinutes) : null,
        isRequired,
        ...submissionConfigPayload(submission),
      })
      onItemUpdated({
        title: updated.title,
        contentType: updated.contentType,
        url: updated.url,
        durationMinutes: updated.durationMinutes,
        isRequired: updated.isRequired,
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save changes.')
    } finally {
      setSaving(false)
    }
  }

  async function handleAddResource(resourceType: string, resTitle: string, resUrl: string) {
    const resource = await createTopicResource(token, item.id, { resourceType, title: resTitle, url: resUrl })
    const newResource: ContentItemResource = {
      id: resource.id,
      resourceType: resource.resourceType,
      title: resource.title,
      url: resource.url,
      author: resource.author,
      sourceLabel: resource.sourceLabel,
      durationMinutes: resource.durationMinutes,
      sortOrder: resource.sortOrder,
    }
    setResources((prev) => [...prev, newResource])
    setShowAddResource(false)
  }

  async function handleDeleteResource() {
    if (!confirmDeleteResource) return
    const id = confirmDeleteResource.id
    setConfirmDeleteResource(null)
    setDeletingResourceId(id)
    try {
      await deleteTopicResource(token, id)
      setResources((prev) => prev.filter((r) => r.id !== id))
    } catch {
      // silently keep
    } finally {
      setDeletingResourceId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading…
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {loadError}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={!!confirmDeleteResource}
        title="Remove resource?"
        message="This link will be removed from the topic."
        confirmLabel="Remove"
        tone="danger"
        onConfirm={handleDeleteResource}
        onCancel={() => setConfirmDeleteResource(null)}
      />

      {/* Item edit form */}
      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
        <h3 className="mb-4 text-sm font-semibold text-slate-800 dark:text-slate-200">
          {locked ? 'Content item (read-only while published)' : 'Edit content item'}
        </h3>
        <fieldset disabled={locked} className="space-y-4 disabled:opacity-70">
          <div>
            <label className={labelCls}>Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Content type</label>
              <select
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
                className={inputCls}
              >
                {CONTENT_TYPES.map((ct) => (
                  <option key={ct.value} value={ct.value}>{ct.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Duration (minutes)</label>
              <input
                type="number"
                min={0}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="Optional"
                className={inputCls}
              />
            </div>
          </div>

          {contentType !== 'markdown' && (
            <div>
              <label className={labelCls}>{urlLabel(contentType)}</label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                className={inputCls}
              />
            </div>
          )}

          {contentType === 'markdown' && (
            <div>
              <label className={labelCls}>Body (Markdown)</label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write markdown content here…"
                rows={10}
                className={textareaCls}
              />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(e) => setIsRequired(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/15"
            />
            Required for course completion
          </label>

          {/* Submission settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.02]">
            <SubmissionSettings value={submission} onChange={setSubmission} disabled={saving || locked} />
          </div>
        </fieldset>

        {saveError && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {saveError}
          </p>
        )}

        <div className={`mt-4 flex items-center gap-3 ${locked ? 'hidden' : ''}`}>
          <button
            type="submit"
            disabled={saving || locked || !title.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save changes
          </button>
          {saved && (
            <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              Saved
            </span>
          )}
        </div>
      </form>

      {/* Resources */}
      <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-white/5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Resources
            <span className="ml-1.5 font-normal text-slate-300">({resources.length})</span>
          </h3>
          {!locked && (
          <button
            type="button"
            onClick={() => setShowAddResource((v) => !v)}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              showAddResource
                ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                : 'bg-cyan-600 text-white hover:bg-cyan-700'
            }`}
          >
            <Plus className="h-3 w-3" />
            {showAddResource ? 'Cancel' : 'Add resource'}
          </button>
          )}
        </div>

        <div className="p-4 space-y-2">
          {showAddResource && !locked && (
            <AddResourceForm
              onAdd={handleAddResource}
              onCancel={() => setShowAddResource(false)}
            />
          )}

          {resources.length === 0 && !showAddResource && (
            <p className="py-4 text-center text-sm text-slate-400">No resources yet.</p>
          )}

          {resources.map((r) => (
            <div key={r.id} className="relative">
              {deletingResourceId === r.id ? (
                <div className="flex items-center justify-center gap-2 py-3 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Removing…
                </div>
              ) : (
                <ResourceRow
                  resource={r}
                  onDelete={
                    canDelete && !locked
                      ? (id) => {
                          const found = resources.find((res) => res.id === id)
                          if (found) setConfirmDeleteResource(found)
                        }
                      : undefined
                  }
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Submissions — only shown when this content item requires a submission */}
      {cached?.requiresSubmission && (
        <SubmissionsSection token={token} contentItemId={item.id} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main editor page
// ---------------------------------------------------------------------------
function CourseEditorContent({ slug }: { slug: string }) {
  const { token } = useAuth()

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [modules, setModules] = useState<EditorModule[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [addingItemToModuleId, setAddingItemToModuleId] = useState<string | null>(null)
  const [showAddModule, setShowAddModule] = useState(false)

  const [confirmDeleteModule, setConfirmDeleteModule] = useState<EditorModule | null>(null)
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<{ item: EditorItem; moduleId: string } | null>(null)
  const [deletingModuleId, setDeletingModuleId] = useState<string | null>(null)
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [detailCache, setDetailCache] = useState<Record<string, ContentItemDetail>>({})

  const load = useCallback(async () => {
    if (!token) return
    try {
      const c = await getCourseBySlug(token, slug)
      setCourse(c)
      setModules(
        c.modules.map((m) => ({
          id: m.id,
          courseId: c.id,
          title: m.title,
          description: m.description,
          sortOrder: m.sortOrder,
          isExpanded: true,
          contentItems: m.contentItems.map((ci) => ({
            id: ci.id,
            moduleId: m.id,
            title: ci.title,
            contentType: ci.contentType,
            url: ci.url,
            durationMinutes: ci.durationMinutes,
            sortOrder: ci.sortOrder,
            isRequired: ci.isRequired,
          })),
        })),
      )
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load course.')
    } finally {
      setLoading(false)
    }
  }, [token, slug])

  useEffect(() => { load() }, [load])

  // ---- Module actions ----

  function toggleExpand(moduleId: string) {
    setModules((prev) =>
      prev.map((m) => (m.id === moduleId ? { ...m, isExpanded: !m.isExpanded } : m)),
    )
  }

  async function handleAddModule(title: string, description: string) {
    if (!token || !course) return
    const created: CreatedModuleSummary = await createModule(token, course.id, { title, description: description || undefined })
    const newModule: EditorModule = {
      id: created.id,
      courseId: course.id,
      title: created.title,
      description: created.description,
      sortOrder: created.sortOrder,
      isExpanded: true,
      contentItems: [],
    }
    setModules((prev) => [...prev, newModule])
    setShowAddModule(false)
  }

  async function handleUpdateModule(moduleId: string, title: string, description: string) {
    if (!token) return
    const updated = await updateModule(token, moduleId, { title, description: description || undefined })
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId ? { ...m, title: updated.title, description: updated.description } : m,
      ),
    )
    setEditingModuleId(null)
  }

  async function handleDeleteModule() {
    if (!token || !confirmDeleteModule) return
    const moduleId = confirmDeleteModule.id
    setConfirmDeleteModule(null)
    setDeletingModuleId(moduleId)
    try {
      await deleteModule(token, moduleId)
      setModules((prev) => prev.filter((m) => m.id !== moduleId))
      if (selectedItemId) {
        const stillExists = modules.some((m) => m.id !== moduleId && m.contentItems.some((ci) => ci.id === selectedItemId))
        if (!stillExists) setSelectedItemId(null)
      }
    } catch {
      // silently keep
    } finally {
      setDeletingModuleId(null)
    }
  }

  async function handleMoveModule(index: number, direction: 'up' | 'down') {
    if (!token || !course) return
    const newModules = [...modules]
    const swapWith = direction === 'up' ? index - 1 : index + 1
    ;[newModules[index], newModules[swapWith]] = [newModules[swapWith], newModules[index]]
    setModules(newModules)
    reorderModules(token, course.id, newModules.map((m) => m.id)).catch(() => {
      // revert on failure
      setModules(modules)
    })
  }

  // ---- Content item actions ----

  async function handleAddContentItem(
    moduleId: string,
    title: string,
    contentType: string,
    submissionConfig: SubmissionConfig,
  ) {
    if (!token) return
    const created: CreatedContentItemDetail = await createContentItem(token, moduleId, {
      title,
      contentType,
      ...submissionConfigCreatePayload(submissionConfig),
    })
    const newItem: EditorItem = {
      id: created.id,
      moduleId,
      title: created.title,
      contentType: created.contentType,
      url: created.url,
      durationMinutes: created.durationMinutes,
      sortOrder: created.sortOrder,
      isRequired: created.isRequired,
    }
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId ? { ...m, contentItems: [...m.contentItems, newItem] } : m,
      ),
    )
    setAddingItemToModuleId(null)
    setSelectedItemId(newItem.id)
  }

  async function handleDeleteItem() {
    if (!token || !confirmDeleteItem) return
    const { item, moduleId } = confirmDeleteItem
    setConfirmDeleteItem(null)
    setDeletingItemId(item.id)
    try {
      await deleteContentItem(token, item.id)
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId
            ? { ...m, contentItems: m.contentItems.filter((ci) => ci.id !== item.id) }
            : m,
        ),
      )
      if (selectedItemId === item.id) setSelectedItemId(null)
    } catch {
      // silently keep
    } finally {
      setDeletingItemId(null)
    }
  }

  function handleItemUpdated(itemId: string, moduleId: string, updated: Partial<EditorItem>) {
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId
          ? {
              ...m,
              contentItems: m.contentItems.map((ci) =>
                ci.id === itemId ? { ...ci, ...updated } : ci,
              ),
            }
          : m,
      ),
    )
  }

  const selectedModule = modules.find((m) => m.contentItems.some((ci) => ci.id === selectedItemId))
  const selectedItem = selectedModule?.contentItems.find((ci) => ci.id === selectedItemId) ?? null

  // ---- Render ----

  if (loading) {
    return (
      <AppShell size="wide">
        <div className="flex items-center justify-center gap-2 py-32 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading course…
        </div>
      </AppShell>
    )
  }

  if (loadError || !course) {
    return (
      <AppShell size="wide">
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {loadError ?? 'Course not found.'}
        </div>
      </AppShell>
    )
  }

  // Editors are the creator, contributors (any role) and admins; only the
  // creator or an admin may delete modules, content items or resources.
  const canDelete = !!course.viewerAccess?.canDelete
  // A published course is read-only: unpublish → edit → re-publish (the API enforces it too).
  const locked = course.isPublished

  if (!course.viewerAccess?.canEdit) {
    return (
      <AppShell size="wide">
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Only the course creator, its contributors or an admin can edit this course.{' '}
            <Link href={`/courses/${slug}`} className="font-medium underline">
              Back to the course
            </Link>
          </span>
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell size="wide">
      {/* Confirm dialogs */}
      <ConfirmDialog
        open={!!confirmDeleteModule}
        title="Delete module?"
        message={`This will delete "${confirmDeleteModule?.title}" and all ${confirmDeleteModule?.contentItems.length ?? 0} content item${(confirmDeleteModule?.contentItems.length ?? 0) !== 1 ? 's' : ''} inside it.`}
        confirmLabel="Delete module"
        tone="danger"
        onConfirm={handleDeleteModule}
        onCancel={() => setConfirmDeleteModule(null)}
      />
      <ConfirmDialog
        open={!!confirmDeleteItem}
        title="Delete content item?"
        message={`This will permanently remove "${confirmDeleteItem?.item.title}" from the module.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={handleDeleteItem}
        onCancel={() => setConfirmDeleteItem(null)}
      />

      {/* Header */}
      <div className="mb-6">
        <Link
          href={`/courses/${slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          View course as learners see it
        </Link>
        <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">Manage course</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {course.title}
        </h1>
      </div>

      {/* Course-level settings — the one place to publish, edit details, change track or delete */}
      <div className="mb-8 max-w-3xl">
        {!course.trackId && (
          // e.g. a track owner took it off their track — its editors pick a new one.
          <p className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
            <Route className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            This course isn&apos;t in a track, so it&apos;s hidden from the catalogue — only you, its contributors,
            admins and learners already enrolled can see it. Choose a track under Edit details.
          </p>
        )}
        <PublishPanel
          token={token!}
          courseId={course.id}
          isPublished={course.isPublished}
          canUnpublish={canDelete}
          onPublished={(isPublished) => setCourse((prev) => (prev ? { ...prev, isPublished } : prev))}
        />
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <EditCoursePanel
              token={token!}
              course={course}
              onUpdated={(patch) => setCourse((prev) => (prev ? { ...prev, ...patch } : prev))}
            />
          </div>
          {canDelete && <DeleteCourseButton token={token!} courseId={course.id} isPublished={course.isPublished} />}
        </div>
      </div>

      {locked ? (
        <p className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          This course is live, so its modules and content are read-only. Unpublish it above to make changes, then
          publish again.
        </p>
      ) : (
        <p className="mb-3 text-sm text-slate-500">
          Modules &amp; content — select a content item on the left to edit it, or add and reorder modules.
        </p>
      )}

      {/* Two-column layout */}
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Left: module tree (stacks above the editor below lg) */}
        <aside className="w-full shrink-0 space-y-2 lg:w-72">
          {modules.map((mod, idx) => (
            <div
              key={mod.id}
              className={`rounded-2xl border bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:bg-white/[0.03] dark:shadow-none ${
                deletingModuleId === mod.id
                  ? 'border-red-200 opacity-50 dark:border-red-500/20'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              {editingModuleId === mod.id ? (
                <div className="p-3">
                  <ModuleEditForm
                    module={mod}
                    onSave={(title, desc) => handleUpdateModule(mod.id, title, desc)}
                    onCancel={() => setEditingModuleId(null)}
                  />
                </div>
              ) : (
                <div className="flex items-center gap-1 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleExpand(mod.id)}
                    className="shrink-0 text-slate-400 hover:text-slate-600"
                  >
                    {mod.isExpanded
                      ? <ChevronDown className="h-3.5 w-3.5" />
                      : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {mod.title}
                  </span>
                  {!locked && (
                  <>
                  <button
                    type="button"
                    onClick={() => setEditingModuleId(mod.id)}
                    title="Edit module"
                    className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveModule(idx, 'up')}
                    disabled={idx === 0}
                    title="Move up"
                    className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-white/10"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveModule(idx, 'down')}
                    disabled={idx === modules.length - 1}
                    title="Move down"
                    className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-white/10"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  </>
                  )}
                  {canDelete && !locked && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteModule(mod)}
                      title="Delete module"
                      className="shrink-0 rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}

              {mod.isExpanded && (
                <div className="border-t border-slate-100 dark:border-white/5">
                  {mod.contentItems.length === 0 && addingItemToModuleId !== mod.id && (
                    <p className="px-4 py-3 text-xs text-slate-400">No content items yet.</p>
                  )}
                  {mod.contentItems.map((ci) => (
                    <div
                      key={ci.id}
                      className={`flex items-center gap-2 px-3 py-2 ${
                        selectedItemId === ci.id
                          ? 'bg-cyan-500/5 dark:bg-cyan-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      <span
                        className={`min-w-0 flex-1 cursor-pointer truncate text-xs ${
                          selectedItemId === ci.id
                            ? 'font-semibold text-cyan-600'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                        onClick={() => setSelectedItemId(ci.id)}
                      >
                        {ci.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedItemId(ci.id)}
                        title={locked ? 'View' : 'Edit'}
                        className="shrink-0 rounded p-1 text-xs text-cyan-600 hover:bg-cyan-500/10"
                      >
                        {locked ? <Eye className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                      </button>
                      {deletingItemId === ci.id ? (
                        <Loader2 className="h-3 w-3 animate-spin text-slate-300" />
                      ) : (
                        canDelete && !locked && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItem({ item: ci, moduleId: mod.id })}
                            title="Delete"
                            className="shrink-0 rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )
                      )}
                    </div>
                  ))}

                  {locked ? null : addingItemToModuleId === mod.id ? (
                    <div className="px-2 pb-2">
                      <AddContentItemForm
                        onAdd={(title, ct, submissionConfig) => handleAddContentItem(mod.id, title, ct, submissionConfig)}
                        onCancel={() => setAddingItemToModuleId(null)}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingItemToModuleId(mod.id)}
                      className="flex w-full items-center gap-1.5 px-4 py-2 text-xs text-slate-400 hover:bg-slate-50 hover:text-cyan-600 dark:hover:bg-white/5"
                    >
                      <Plus className="h-3 w-3" />
                      Add content item
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Add module */}
          {locked ? null : showAddModule ? (
            <AddModuleForm
              onAdd={handleAddModule}
              onCancel={() => setShowAddModule(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setShowAddModule(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 py-3 text-sm font-medium text-slate-500 transition-colors hover:border-cyan-500 hover:text-cyan-600 dark:border-white/10 dark:hover:border-cyan-500/50"
            >
              <Plus className="h-4 w-4" />
              Add module
            </button>
          )}

          {/* Contributors — only creator/admin can manage */}
          {canDelete && (
            <TransferOwnershipPanel
              token={token!}
              course={course}
              // Refetch: the viewer's own rights (viewerAccess) and the contributor list both change.
              onTransferred={() => load()}
            />
          )}
          {canDelete && (
            // Keyed on the owner so the list refetches after a transfer reshuffles it.
            <ContributorsPanel key={course.creator.id} token={token!} courseId={course.id} />
          )}
        </aside>

        {/* Right: content item editor */}
        <div className="min-w-0 flex-1">
          {!selectedItem ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 py-24 text-center dark:border-white/10">
              <Layers className="h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">Select a content item to edit</p>
              <p className="text-xs text-slate-400">Click any item in the module tree on the left.</p>
            </div>
          ) : (
            <ContentItemEditor
              key={selectedItem.id}
              token={token!}
              item={selectedItem}
              detailCache={detailCache}
              onDetailLoaded={(detail) =>
                setDetailCache((prev) => ({ ...prev, [detail.id]: detail }))
              }
              onItemUpdated={(updated) =>
                handleItemUpdated(selectedItem.id, selectedModule!.id, updated)
              }
              canDelete={canDelete}
              locked={locked}
            />
          )}
        </div>
      </div>
    </AppShell>
  )
}

export default function CourseEditPage() {
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug
  return <CourseEditorContent slug={slug} />
}

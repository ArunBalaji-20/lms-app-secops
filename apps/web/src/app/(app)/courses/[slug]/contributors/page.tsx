'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Loader2,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  addContributor,
  getCourseBySlug,
  listContributors,
  removeContributor,
  searchUsers,
  type Contributor,
  type CourseDetail,
  type UserSearchResult,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import RoleBadge from '@/components/RoleBadge'
import ConfirmDialog from '@/components/ConfirmDialog'

function initials(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

// ---------------------------------------------------------------------------
// Add contributor panel
// ---------------------------------------------------------------------------
function AddContributorPanel({
  token,
  courseId,
  creatorId,
  existingUserIds,
  onAdded,
  onClose,
}: {
  token: string
  courseId: string
  creatorId: string
  existingUserIds: Set<string>
  onAdded: (contributor: Contributor) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Results are tagged with the query that produced them, so "loading" is just
  // "what's shown is for a different query than the one typed".
  const [results, setResults] = useState<{ q: string; users?: UserSearchResult[]; error?: string } | null>(null)
  const query = search.trim()
  const loading = results?.q !== query

  // Server-side search (debounced) — orchestrators can't read the full user list,
  // and this keeps the picker fast however many users there are.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      searchUsers(token, query)
        .then((users) => { if (!cancelled) setResults({ q: query, users }) })
        .catch((err) => {
          if (!cancelled) setResults({ q: query, error: err instanceof Error ? err.message : 'Could not load users.' })
        })
    }, query ? 250 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [token, query])

  const available = (results?.users ?? []).filter((u) => u.id !== creatorId && !existingUserIds.has(u.id))

  async function handleAdd(user: UserSearchResult) {
    setSaving(user.id)
    setError(null)
    try {
      const contributor = await addContributor(token, courseId, user.id)
      onAdded(contributor)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add contributor.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="rounded-2xl border border-cyan-500/20 bg-white/90 shadow-sm backdrop-blur-sm dark:border-cyan-500/30 dark:bg-slate-900/90">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-cyan-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add contributor</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-5">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus
            type="text"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
          />
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading users…
          </div>
        )}

        {!loading && results?.error && (
          <p className="flex items-center justify-center gap-1.5 py-6 text-center text-sm text-red-600 dark:text-red-400">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {results.error}
          </p>
        )}

        {!loading && !results?.error && available.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">
            {query ? 'No users match your search.' : 'No one else to add — search by name or email.'}
          </p>
        )}

        {!loading && !results?.error && available.length > 0 && (
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {available.map((u) => (
              <div
                key={u.id}
                className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
                  {initials(u.displayName)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{u.displayName}</p>
                  <p className="truncate text-xs text-slate-400">{u.email}</p>
                </div>
                <RoleBadge role={u.role} />
                <button
                  type="button"
                  onClick={() => handleAdd(u)}
                  disabled={saving === u.id}
                  className="ml-1 flex shrink-0 items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving === u.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                  Add
                </button>
              </div>
            ))}
          </div>
        )}

        {error && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
function ContributorsContent({ slug }: { slug: string }) {
  const { token, user: me } = useAuth()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [contributors, setContributors] = useState<Contributor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showAdd, setShowAdd] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState<Contributor | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const isAdmin = me?.role === 'admin'
  const isCreator = !!course && !!me && course.createdBy === me.id
  const canManage = isCreator || isAdmin

  const load = useCallback(async () => {
    if (!token) return
    try {
      const c = await getCourseBySlug(token, slug)
      setCourse(c)
      const list = await listContributors(token, c.id)
      setContributors(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load course.')
    } finally {
      setLoading(false)
    }
  }, [token, slug])

  useEffect(() => { load() }, [load])

  async function handleRemove() {
    if (!token || !confirmRemove || !course) return
    const userId = confirmRemove.userId
    setConfirmRemove(null)
    setRemovingId(userId)
    try {
      await removeContributor(token, course.id, userId)
      setContributors((prev) => prev.filter((c) => c.userId !== userId))
    } catch {
      // stay in list on failure
    } finally {
      setRemovingId(null)
    }
  }

  function handleAdded(contributor: Contributor) {
    setContributors((prev) => [...prev, contributor])
  }

  const existingUserIds = new Set(contributors.map((c) => c.userId))

  if (loading) {
    return (
      <AppShell size="wide">
        <div className="flex items-center justify-center gap-2 py-32 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading…
        </div>
      </AppShell>
    )
  }

  if (error || !course) {
    return (
      <AppShell size="wide">
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error ?? 'Course not found.'}
        </div>
      </AppShell>
    )
  }

  if (!canManage) {
    return (
      <AppShell size="wide">
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          Only the course creator or an admin can manage contributors.
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell size="wide">
      <ConfirmDialog
        open={!!confirmRemove}
        title="Remove contributor?"
        message={`Remove ${confirmRemove?.user.displayName} as a contributor? They will lose edit access to this course.`}
        confirmLabel="Remove"
        tone="danger"
        onConfirm={handleRemove}
        onCancel={() => setConfirmRemove(null)}
      />

      {/* Header */}
      <div className="flex flex-wrap items-start gap-4">
        <Link
          href={`/courses/${slug}`}
          className="mt-1 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-[12rem] flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            {course.title}
          </p>
          <h1 className="mt-0.5 flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Users className="h-6 w-6 text-cyan-600" />
            Contributors
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Contributors can edit this course's modules and content — they cannot delete the course or manage other contributors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
            showAdd
              ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
              : 'bg-cyan-600 text-white hover:bg-cyan-700'
          }`}
        >
          <UserPlus className="h-4 w-4" />
          {showAdd ? 'Cancel' : 'Add contributor'}
        </button>
      </div>

      <div className="mt-6 max-w-2xl space-y-4">
        {/* Add panel */}
        {showAdd && (
          <AddContributorPanel
            token={token!}
            courseId={course.id}
            creatorId={course.createdBy}
            existingUserIds={existingUserIds}
            onAdded={(c) => { handleAdded(c); setShowAdd(false) }}
            onClose={() => setShowAdd(false)}
          />
        )}

        {/* Creator card (always shown, non-removable) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <div className="border-b border-slate-100 px-5 py-3 dark:border-white/5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Creator</h2>
          </div>
          <div className="flex items-center gap-3 px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-sm font-semibold text-cyan-600 dark:bg-cyan-500/15">
              {initials(course.creator.displayName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{course.creator.displayName}</p>
              <p className="text-xs text-slate-400">{course.creator.email}</p>
            </div>
            <span className="rounded-full bg-cyan-500/10 px-2.5 py-0.5 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
              Creator
            </span>
          </div>
        </div>

        {/* Contributors list */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-white/5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Contributors
              <span className="ml-1.5 font-normal text-slate-300">({contributors.length})</span>
            </h2>
          </div>

          {contributors.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <Users className="h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">No contributors yet</p>
              <p className="text-xs text-slate-400">Add orchestrators who can edit this course's content.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {contributors.map((c) => (
                <li key={c.userId} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {initials(c.user.displayName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{c.user.displayName}</p>
                    <p className="truncate text-xs text-slate-400">{c.user.email}</p>
                  </div>
                  <RoleBadge role={c.user.role} />
                  <button
                    type="button"
                    disabled={removingId === c.userId}
                    onClick={() => setConfirmRemove(c)}
                    className="ml-1 shrink-0 rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed dark:hover:bg-red-500/10"
                    title="Remove contributor"
                  >
                    {removingId === c.userId
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </AppShell>
  )
}

export default function ContributorsPage() {
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug
  return <ContributorsContent slug={slug} />
}

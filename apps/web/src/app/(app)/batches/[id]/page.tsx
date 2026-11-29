'use client'

import { useEffect, useState, useCallback } from 'react'
import { use } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Package,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  getBatch,
  getBatchMembers,
  getBatchCourses,
  addBatchMembers,
  addBatchCourses,
  removeBatchMember,
  removeBatchCourse,
  searchUsers,
  listCourses,
  type BatchSummary,
  type BatchMemberItem,
  type BatchCourseItem,
  type UserSearchResult,
  type CourseSummary,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import ProtectedRoute from '@/components/ProtectedRoute'
import ConfirmDialog from '@/components/ConfirmDialog'

function fmtDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function initials(name: string) {
  return name.split(' ').slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}

const DIFFICULTY_COLOR: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

// ---------------------------------------------------------------------------
// Add-members panel
// ---------------------------------------------------------------------------
function AddMembersPanel({
  token,
  batchId,
  existingUserIds,
  onAdded,
  onClose,
}: {
  token: string
  batchId: string
  existingUserIds: Set<string>
  onAdded: (members: BatchMemberItem[]) => void
  onClose: () => void
}) {
  const [allUsers, setAllUsers] = useState<UserSearchResult[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  // GET /api/users is manager+; /api/users/search is open to orchestrators too,
  // so the picker searches server-side (debounced) rather than loading everyone.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      // Inside the debounce, so typing doesn't flash the spinner on every key.
      setLoading(true)
      searchUsers(token, search, 50)
        .then((u) => {
          if (!cancelled) setAllUsers(u)
        })
        .catch(() => {
          if (!cancelled) setError('Could not load users.')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [token, search])

  // The server already applied `search`; only strip out existing members.
  const available = allUsers.filter((u) => !existingUserIds.has(u.id))

  /**
   * Names of everyone currently selected, remembered as they're picked.
   * `allUsers` only holds the current search results now, so a selection made
   * under an earlier query would otherwise lose its name when the query changes.
   */
  const [selectedNameById, setSelectedNameById] = useState<Record<string, string>>({})

  function remember(users: UserSearchResult[]) {
    setSelectedNameById((prev) => {
      const next = { ...prev }
      for (const u of users) next[u.id] = u.displayName
      return next
    })
  }

  function toggle(id: string) {
    const user = allUsers.find((u) => u.id === id)
    if (user) remember([user])
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function toggleAll() {
    // "All" means everyone matching the current search, not every user alive.
    const allShown = available.every((u) => selected.has(u.id))
    if (allShown) {
      setSelected((prev) => {
        const next = new Set(prev)
        for (const u of available) next.delete(u.id)
        return next
      })
      return
    }
    remember(available)
    setSelected((prev) => new Set([...prev, ...available.map((u) => u.id)]))
  }

  async function handleAdd() {
    if (selected.size === 0) return
    setSaving(true)
    setError(null)
    try {
      const members = await addBatchMembers(token, batchId, Array.from(selected))
      onAdded(members)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add members.')
    } finally {
      setSaving(false)
    }
  }

  const selectedNames = Array.from(selected).map((id) => selectedNameById[id] ?? 'Unknown user')

  return (
    <>
      <ConfirmDialog
        open={confirm}
        title={`Add ${selected.size} member${selected.size !== 1 ? 's' : ''}?`}
        message={`${selectedNames.slice(0, 3).join(', ')}${selectedNames.length > 3 ? ` and ${selectedNames.length - 3} more` : ''} will be added and auto-enrolled in all batch courses.`}
        confirmLabel={`Add ${selected.size} member${selected.size !== 1 ? 's' : ''}`}
        tone="brand"
        onConfirm={() => { setConfirm(false); handleAdd() }}
        onCancel={() => setConfirm(false)}
      />
    <div className="rounded-2xl border border-cyan-500/20 bg-white/90 shadow-sm backdrop-blur-sm dark:border-cyan-500/30 dark:bg-slate-900/90">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-cyan-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add members</h3>
          {selected.size > 0 && (
            <span className="rounded-full bg-cyan-600 px-2 py-0.5 text-xs font-semibold text-white">
              {selected.size} selected
            </span>
          )}
        </div>
        <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">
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

        {!loading && available.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">
            {search ? 'No users match your search.' : 'All users are already in this batch.'}
          </p>
        )}

        {!loading && available.length > 0 && (
          <>
            {/* Select all toggle */}
            <button
              type="button"
              onClick={toggleAll}
              className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-cyan-600"
            >
              <span className={`flex h-4 w-4 items-center justify-center rounded border ${selected.size === available.length ? 'border-cyan-500 bg-cyan-600 text-white' : 'border-slate-300 dark:border-white/15'}`}>
                {selected.size === available.length && <Check className="h-2.5 w-2.5" />}
              </span>
              {selected.size === available.length ? 'Deselect all' : `Select all (${available.length})`}
            </button>

            <div className="max-h-56 space-y-1 overflow-y-auto">
              {available.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggle(u.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected.has(u.id) ? 'border-cyan-500 bg-cyan-600 text-white' : 'border-slate-300 dark:border-white/15'}`}>
                    {selected.has(u.id) && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600">
                    {initials(u.displayName)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{u.displayName}</span>
                    <span className="block truncate text-xs text-slate-400">{u.email}</span>
                  </span>
                  <span className="ml-auto shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-500 dark:bg-white/10">
                    {u.role}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {error && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-white/10">
          <p className="text-xs text-slate-500">
            Users will be auto-enrolled in all batch courses.
          </p>
          <button
            type="button"
            onClick={() => setConfirm(true)}
            disabled={selected.size === 0 || saving}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Add {selected.size > 0 ? `${selected.size} member${selected.size !== 1 ? 's' : ''}` : 'members'}
          </button>
        </div>
      </div>
    </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Add-courses panel
// ---------------------------------------------------------------------------
function AddCoursesPanel({
  token,
  batchId,
  existingCourseIds,
  onAdded,
  onClose,
}: {
  token: string
  batchId: string
  existingCourseIds: Set<string>
  onAdded: (courses: BatchCourseItem[]) => void
  onClose: () => void
}) {
  const [allCourses, setAllCourses] = useState<CourseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    listCourses(token, { pageSize: 100, page: 1 })
      .then((r) => setAllCourses(r.data))
      .catch(() => setError('Could not load courses.'))
      .finally(() => setLoading(false))
  }, [token])

  const available = allCourses.filter(
    (c) =>
      !existingCourseIds.has(c.id) &&
      (search === '' || c.title.toLowerCase().includes(search.toLowerCase())),
  )

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function toggleAll() {
    if (selected.size === available.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(available.map((c) => c.id)))
    }
  }

  async function handleAdd() {
    if (selected.size === 0) return
    setSaving(true)
    setError(null)
    try {
      const courses = await addBatchCourses(token, batchId, Array.from(selected))
      onAdded(courses)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign courses.')
    } finally {
      setSaving(false)
    }
  }

  const selectedTitles = allCourses
    .filter((c) => selected.has(c.id))
    .map((c) => c.title)

  return (
    <>
      <ConfirmDialog
        open={confirm}
        title={`Assign ${selected.size} course${selected.size !== 1 ? 's' : ''}?`}
        message={`${selectedTitles.slice(0, 3).join(', ')}${selectedTitles.length > 3 ? ` and ${selectedTitles.length - 3} more` : ''} will be assigned and all current batch members will be auto-enrolled.`}
        confirmLabel={`Assign ${selected.size} course${selected.size !== 1 ? 's' : ''}`}
        tone="brand"
        onConfirm={() => { setConfirm(false); handleAdd() }}
        onCancel={() => setConfirm(false)}
      />
    <div className="rounded-2xl border border-cyan-500/20 bg-white/90 shadow-sm backdrop-blur-sm dark:border-cyan-500/30 dark:bg-slate-900/90">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-cyan-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Assign courses</h3>
          {selected.size > 0 && (
            <span className="rounded-full bg-cyan-600 px-2 py-0.5 text-xs font-semibold text-white">
              {selected.size} selected
            </span>
          )}
        </div>
        <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-5">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus
            type="text"
            placeholder="Search courses…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
          />
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading courses…
          </div>
        )}

        {!loading && available.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">
            {search ? 'No courses match your search.' : 'All courses are already assigned.'}
          </p>
        )}

        {!loading && available.length > 0 && (
          <>
            <button
              type="button"
              onClick={toggleAll}
              className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-cyan-600"
            >
              <span className={`flex h-4 w-4 items-center justify-center rounded border ${selected.size === available.length ? 'border-cyan-500 bg-cyan-600 text-white' : 'border-slate-300 dark:border-white/15'}`}>
                {selected.size === available.length && <Check className="h-2.5 w-2.5" />}
              </span>
              {selected.size === available.length ? 'Deselect all' : `Select all (${available.length})`}
            </button>

            <div className="max-h-56 space-y-1 overflow-y-auto">
              {available.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggle(c.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected.has(c.id) ? 'border-cyan-500 bg-cyan-600 text-white' : 'border-slate-300 dark:border-white/15'}`}>
                    {selected.has(c.id) && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{c.title}</span>
                    <span className="block text-xs text-slate-400 capitalize">{c.difficulty}</span>
                  </span>
                  {!c.isPublished && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-white/10">
                      Draft
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}

        {error && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-white/10">
          <p className="text-xs text-slate-500">
            All current batch members will be auto-enrolled.
          </p>
          <button
            type="button"
            onClick={() => setConfirm(true)}
            disabled={selected.size === 0 || saving}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Assign {selected.size > 0 ? `${selected.size} course${selected.size !== 1 ? 's' : ''}` : 'courses'}
          </button>
        </div>
      </div>
    </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
function BatchDetailContent({ batchId }: { batchId: string }) {
  const { token } = useAuth()
  const [batch, setBatch] = useState<BatchSummary | null>(null)
  const [members, setMembers] = useState<BatchMemberItem[]>([])
  const [courses, setCourses] = useState<BatchCourseItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showAddMembers, setShowAddMembers] = useState(false)
  const [showAddCourses, setShowAddCourses] = useState(false)

  // Remove confirmations
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null)
  const [removingCourseId, setRemovingCourseId] = useState<string | null>(null)
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<BatchMemberItem | null>(null)
  const [confirmRemoveCourse, setConfirmRemoveCourse] = useState<BatchCourseItem | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    try {
      const [b, m, c] = await Promise.all([
        getBatch(token, batchId),
        getBatchMembers(token, batchId),
        getBatchCourses(token, batchId),
      ])
      setBatch(b)
      setMembers(m)
      setCourses(c)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load batch.')
    } finally {
      setLoading(false)
    }
  }, [token, batchId])

  useEffect(() => { load() }, [load])

  function handleMembersAdded(fullList: BatchMemberItem[]) {
    setMembers(fullList)
    setShowAddMembers(false)
  }

  function handleCoursesAdded(fullList: BatchCourseItem[]) {
    setCourses(fullList)
    setShowAddCourses(false)
  }

  async function handleRemoveMember() {
    if (!token || !confirmRemoveMember) return
    const userId = confirmRemoveMember.user.id
    setConfirmRemoveMember(null)
    setRemovingMemberId(userId)
    try {
      await removeBatchMember(token, batchId, userId)
      setMembers((prev) => prev.filter((m) => m.user.id !== userId))
    } catch {
      // silently restore — user stays in list
    } finally {
      setRemovingMemberId(null)
    }
  }

  async function handleRemoveCourse() {
    if (!token || !confirmRemoveCourse) return
    const courseId = confirmRemoveCourse.course.id
    setConfirmRemoveCourse(null)
    setRemovingCourseId(courseId)
    try {
      await removeBatchCourse(token, batchId, courseId)
      setCourses((prev) => prev.filter((c) => c.course.id !== courseId))
    } catch {
      // silently restore
    } finally {
      setRemovingCourseId(null)
    }
  }

  if (loading) {
    return (
      <AppShell size="wide">
        <div className="flex items-center justify-center gap-2 py-32 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading batch…
        </div>
      </AppShell>
    )
  }

  if (error || !batch) {
    return (
      <AppShell size="wide">
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error ?? 'Batch not found.'}
        </div>
      </AppShell>
    )
  }

  const isOverdue = !!batch.endDate && new Date(batch.endDate).getTime() < Date.now()
  const memberIds = new Set(members.map((m) => m.user.id))
  const courseIds = new Set(courses.map((c) => c.course.id))

  return (
    <AppShell size="wide">
      {/* Confirm dialogs */}
      <ConfirmDialog
        open={!!confirmRemoveMember}
        title="Remove member?"
        message={`Remove ${confirmRemoveMember?.user.displayName} from this batch? Their course enrollments will not be revoked.`}
        confirmLabel="Remove"
        tone="danger"
        onConfirm={handleRemoveMember}
        onCancel={() => setConfirmRemoveMember(null)}
      />
      <ConfirmDialog
        open={!!confirmRemoveCourse}
        title="Remove course?"
        message={`Remove "${confirmRemoveCourse?.course.title}" from this batch? Existing enrollments will not be revoked.`}
        confirmLabel="Remove"
        tone="danger"
        onConfirm={handleRemoveCourse}
        onCancel={() => setConfirmRemoveCourse(null)}
      />

      {/* Header */}
      <div className="flex items-start gap-4">
        <Link
          href="/batches"
          className="mt-1 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{batch.name}</h1>
            {isOverdue && (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-400/20 dark:text-red-300">
                Overdue
              </span>
            )}
          </div>
          {batch.description && (
            <p className="mt-1 text-sm text-slate-500">{batch.description}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {fmtDate(batch.startDate)} → {fmtDate(batch.endDate)}
            </span>
            <span className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              {members.length} member{members.length !== 1 ? 's' : ''}
            </span>
            <span className="flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5" />
              {courses.length} course{courses.length !== 1 ? 's' : ''}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Members section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Members
              <span className="ml-2 font-normal text-slate-400">({members.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => { setShowAddMembers((v) => !v); setShowAddCourses(false) }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                showAddMembers
                  ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                  : 'bg-cyan-600 text-white hover:bg-cyan-700'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              {showAddMembers ? 'Cancel' : 'Add members'}
              {showAddMembers ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {showAddMembers && token && (
            <AddMembersPanel
              token={token}
              batchId={batchId}
              existingUserIds={memberIds}
              onAdded={handleMembersAdded}
              onClose={() => setShowAddMembers(false)}
            />
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
            {members.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <Users className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">No members yet</p>
                <p className="text-xs text-slate-400">Add members to auto-enroll them in batch courses.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/5">
                {members.map((m) => (
                  <li key={m.user.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
                      {initials(m.user.displayName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{m.user.displayName}</p>
                      <p className="truncate text-xs text-slate-400">{m.user.email}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-500 dark:bg-white/10 dark:text-slate-400">
                      {m.user.role}
                    </span>
                    <button
                      type="button"
                      disabled={removingMemberId === m.user.id}
                      onClick={() => setConfirmRemoveMember(m)}
                      className="ml-1 shrink-0 rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed dark:hover:bg-red-500/10"
                    >
                      {removingMemberId === m.user.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Courses section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Courses
              <span className="ml-2 font-normal text-slate-400">({courses.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => { setShowAddCourses((v) => !v); setShowAddMembers(false) }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                showAddCourses
                  ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                  : 'bg-cyan-600 text-white hover:bg-cyan-700'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {showAddCourses ? 'Cancel' : 'Assign courses'}
              {showAddCourses ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {showAddCourses && token && (
            <AddCoursesPanel
              token={token}
              batchId={batchId}
              existingCourseIds={courseIds}
              onAdded={handleCoursesAdded}
              onClose={() => setShowAddCourses(false)}
            />
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
            {courses.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <BookOpen className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">No courses assigned</p>
                <p className="text-xs text-slate-400">Assigning a course auto-enrolls all current members.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/5">
                {courses.map((c) => (
                  <li key={c.course.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{c.course.title}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium capitalize ${DIFFICULTY_COLOR[c.course.difficulty] ?? 'bg-slate-100 text-slate-500 dark:bg-white/5'}`}>
                          {c.course.difficulty}
                        </span>
                        {!c.course.isPublished && (
                          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10">
                            Draft
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={removingCourseId === c.course.id}
                      onClick={() => setConfirmRemoveCourse(c)}
                      className="ml-1 shrink-0 rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed dark:hover:bg-red-500/10"
                    >
                      {removingCourseId === c.course.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}

export default function BatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <ProtectedRoute roles={['admin', 'manager', 'orchestrator']}>
      <BatchDetailContent batchId={id} />
    </ProtectedRoute>
  )
}

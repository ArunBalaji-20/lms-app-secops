'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, Crown, Loader2, Search, X } from 'lucide-react'
import {
  searchUsers,
  transferCourseOwnership,
  type TransferOwnershipResult,
  type UserSearchResult,
} from '@/lib/api'
import ConfirmDialog from '@/components/ConfirmDialog'

/** Same roles the API accepts as a course owner — the roles that can create one. */
const OWNER_ROLES = new Set(['orchestrator', 'manager', 'admin'])

/**
 * Hands the course to a new owner (POST /api/courses/:id/transfer-ownership).
 * Shown to the course creator and admins — admins use it when the owner has left.
 * The previous owner stays on as a contributor unless unticked.
 */
export default function TransferOwnershipPanel({
  token,
  course,
  onTransferred,
}: {
  token: string
  course: { id: string; title: string; creator: { id: string; displayName: string } }
  onTransferred: (result: TransferOwnershipResult) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<UserSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<UserSearchResult | null>(null)
  const [keepPrevious, setKeepPrevious] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Debounced server search; only orchestrators/managers/admins other than the current owner can take over.
  useEffect(() => {
    const q = query.trim()
    if (!open || !q) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const users = await searchUsers(token, q, 10)
        if (!cancelled) setResults(users.filter((u) => OWNER_ROLES.has(u.role) && u.id !== course.creator.id))
      } catch {
        if (!cancelled) setResults([])
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [token, query, open, course.creator.id])

  function reset() {
    setOpen(false)
    setQuery('')
    setResults([])
    setSelected(null)
    setKeepPrevious(true)
    setError(null)
  }

  async function handleTransfer() {
    if (!selected) return
    setConfirming(false)
    setSaving(true)
    setError(null)
    try {
      const result = await transferCourseOwnership(token, course.id, selected.id, keepPrevious)
      reset()
      onTransferred(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not transfer ownership.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-white/5">
        <Crown className="h-4 w-4 text-slate-400" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Owner</h3>
      </div>

      <div className="space-y-2 p-3">
        <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-2.5 py-2 dark:border-white/5 dark:bg-white/[0.02]">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[9px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            {course.creator.displayName.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">{course.creator.displayName}</span>
        </div>

        {!open ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            <ArrowRightLeft className="h-3 w-3" />
            Transfer ownership
          </button>
        ) : (
          <div className="space-y-2 rounded-lg border border-cyan-500/20 bg-cyan-500/[0.03] p-2.5 dark:border-cyan-500/30 dark:bg-cyan-500/10">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">New owner</p>
              <button
                type="button"
                onClick={reset}
                aria-label="Cancel transfer"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {selected ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-white/5">
                <span className="min-w-0 flex-1 truncate text-xs text-slate-800 dark:text-slate-100">{selected.displayName}</span>
                <span className="shrink-0 text-[10px] capitalize text-slate-400">{selected.role}</span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Choose someone else"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                  <input
                    autoFocus
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search orchestrators, managers or admins…"
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
                  />
                  {searching && (
                    <Loader2 className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin text-slate-400" />
                  )}
                </div>
                {query.trim() && !searching && results.length === 0 && (
                  <p className="px-1 text-[11px] text-slate-400">No orchestrator, manager or admin matches.</p>
                )}
                {query.trim() && results.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
                    {results.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelected(u)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">{u.displayName}</span>
                        <span className="shrink-0 text-[10px] capitalize text-slate-400">{u.role}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={keepPrevious}
                onChange={(e) => setKeepPrevious(e.target.checked)}
                className="mt-0.5 h-3 w-3 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/15"
              />
              Keep {course.creator.displayName} as a contributor (can still edit)
            </label>

            {error && (
              <p className="flex items-start gap-1.5 text-[11px] text-red-600 dark:text-red-400">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={!selected || saving}
              onClick={() => setConfirming(true)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3 w-3 animate-spin" />}
              Transfer
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="Transfer ownership"
        message={`Make ${selected?.displayName ?? ''} the owner of "${course.title}"? They'll be able to delete it, unpublish it and manage contributors${
          keepPrevious ? `; ${course.creator.displayName} stays on as a contributor` : `; ${course.creator.displayName} won't be kept as a contributor`
        }.`}
        confirmLabel="Transfer"
        tone="brand"
        onConfirm={handleTransfer}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}

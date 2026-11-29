'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { listDevAccounts, type DevAccount, type Role } from '@/lib/api'

const FILTERS: { value: Role | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'admin', label: 'Admins' },
  { value: 'manager', label: 'Managers' },
  { value: 'orchestrator', label: 'Orchestrators' },
  { value: 'learner', label: 'Learners' },
]

const ROLE_BADGE: Record<Role, string> = {
  admin: 'bg-rose-500/10 text-rose-600 ring-rose-500/20 dark:text-rose-300',
  manager: 'bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-300',
  orchestrator: 'bg-cyan-500/10 text-cyan-700 ring-cyan-500/20 dark:text-cyan-300',
  learner: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300',
}

/**
 * One-click sign-in as any active user (dev only — backed by GET /api/auth/dev-accounts,
 * which is disabled in production), filterable by role and searchable by name or email.
 */
export default function DemoAccountsPanel({
  disabled,
  onPick,
}: {
  disabled: boolean
  onPick: (email: string) => void
}) {
  const [accounts, setAccounts] = useState<DevAccount[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Role | 'all'>('all')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    listDevAccounts()
      .then((list) => { if (!cancelled) setAccounts(list) })
      .catch((err) => {
        if (cancelled) return
        setAccounts([])
        setLoadError(err instanceof Error ? err.message : 'Could not load accounts')
      })
    return () => { cancelled = true }
  }, [])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: accounts?.length ?? 0 }
    for (const a of accounts ?? []) c[a.role] = (c[a.role] ?? 0) + 1
    return c
  }, [accounts])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (accounts ?? []).filter(
      (a) =>
        (filter === 'all' || a.role === filter) &&
        (!q || a.displayName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)),
    )
  }, [accounts, filter, query])

  return (
    <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Demo accounts</p>
      <p className="mt-0.5 text-xs text-slate-500">
        Pick an account to sign in as that user.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = filter === f.value
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={active}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${
                active
                  ? 'bg-cyan-500/15 text-cyan-700 ring-cyan-500/40 dark:text-cyan-200'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-100 dark:bg-white/[0.02] dark:text-slate-400 dark:ring-white/10 dark:hover:bg-white/[0.06]'
              }`}
            >
              {f.label}
              <span className="ml-1 text-[11px] opacity-70">{counts[f.value] ?? 0}</span>
            </button>
          )
        })}
      </div>

      <label className="relative mt-3 block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or email"
          aria-label="Search demo accounts"
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
        />
      </label>

      <div className="mt-3 flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
        {accounts === null && (
          <p className="px-1 py-2 text-xs text-slate-400">Loading accounts…</p>
        )}
        {loadError && (
          <p className="px-1 py-2 text-xs text-red-500 dark:text-red-300">Couldn&apos;t load accounts: {loadError}</p>
        )}
        {!loadError && accounts?.length === 0 && (
          <p className="px-1 py-2 text-xs text-slate-400">No users yet. Seed the database (npm run db:seed).</p>
        )}
        {accounts !== null && accounts.length > 0 && visible.length === 0 && (
          <p className="px-1 py-2 text-xs text-slate-400">No accounts match.</p>
        )}
        {visible.map((account) => (
          <button
            key={account.email}
            type="button"
            disabled={disabled}
            onClick={() => onPick(account.email)}
            className="group flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/[0.04] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-cyan-400/40 dark:hover:bg-cyan-500/[0.06]"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{account.displayName}</span>
                <span className={`shrink-0 rounded-full px-1.5 py-px text-[10px] font-medium capitalize ring-1 ring-inset ${ROLE_BADGE[account.role]}`}>
                  {account.role}
                </span>
              </span>
              <span className="block truncate text-xs text-slate-500">{account.email}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-500 dark:text-slate-500 dark:group-hover:text-cyan-300" />
          </button>
        ))}
      </div>
    </div>
  )
}

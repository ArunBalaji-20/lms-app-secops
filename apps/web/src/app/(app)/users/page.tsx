'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, Search, Users } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  listUsers,
  updateUserRole,
  type DashboardUser,
  type Role,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import RoleBadge from '@/components/RoleBadge'
import ProtectedRoute from '@/components/ProtectedRoute'
import ConfirmDialog from '@/components/ConfirmDialog'

const ROLES: Role[] = ['learner', 'orchestrator', 'manager', 'admin']

const ROLE_LABEL: Record<Role, string> = {
  learner: 'Learner',
  orchestrator: 'Orchestrator',
  manager: 'Manager',
  admin: 'Admin',
}

function initials(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

function fmtDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function UsersPageContent() {
  const { token, user: me } = useAuth()
  const [users, setUsers] = useState<DashboardUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all')

  const isAdmin = me?.role === 'admin'

  useEffect(() => {
    if (!token) return
    let cancelled = false
    listUsers(token)
      .then((data) => { if (!cancelled) setUsers(data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load users.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token])

  async function handleRoleChange(userId: string, role: Role) {
    if (!token) return
    const updated = await updateUserRole(token, userId, role)
    setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, role: updated.role } : u))
  }

  const filtered = users.filter((u) => {
    const matchesSearch =
      search === '' ||
      u.displayName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
    const matchesRole = roleFilter === 'all' || u.role === roleFilter
    return matchesSearch && matchesRole
  })

  return (
    <AppShell size="wide">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Users className="h-6 w-6 text-cyan-600" />
            Users
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {loading ? 'Loading…' : `${users.length} user${users.length !== 1 ? 's' : ''} in the platform`}
          </p>
        </div>
      </header>

      {/* Filters */}
      <div className="mt-6 flex flex-wrap gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
          />
        </div>
        <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5">
          {(['all', ...ROLES] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                roleFilter === r
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              {r === 'all' ? 'All' : ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
        {loading && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading users…
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 p-5 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No users found</p>
            <p className="text-xs text-slate-400">Try adjusting your search or filter</p>
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 dark:border-white/5">
                <tr className="text-left text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">User</th>
                  <th className="px-0 py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3">Last login</th>
                </tr>
              </thead>
              <tbody className="px-5">
                {filtered.map((u) => (
                  <tr
                    key={u.id}
                    className="border-b border-slate-100 last:border-0 dark:border-white/5"
                  >
                    <td className="px-5 py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
                          {initials(u.displayName)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{u.displayName}</p>
                          <p className="truncate text-xs text-slate-400">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      {isAdmin ? (
                        <RoleSelect user={u} onRoleChange={handleRoleChange} />
                      ) : (
                        <RoleBadge role={u.role} />
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  )
}

function RoleSelect({
  user,
  onRoleChange,
}: {
  user: DashboardUser
  onRoleChange: (id: string, role: Role) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [rowError, setRowError] = useState<string | null>(null)
  const [pendingRole, setPendingRole] = useState<Role | null>(null)

  function handle(e: React.ChangeEvent<HTMLSelectElement>) {
    setPendingRole(e.target.value as Role)
  }

  async function confirmChange() {
    if (!pendingRole) return
    setSaving(true)
    setRowError(null)
    try {
      await onRoleChange(user.id, pendingRole)
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Failed')
    } finally {
      setSaving(false)
      setPendingRole(null)
    }
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <select
          value={user.role}
          onChange={handle}
          disabled={saving}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm outline-none transition-colors focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABEL[r]}</option>
          ))}
        </select>
        {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
        {rowError && <span className="text-xs text-red-600 dark:text-red-400">{rowError}</span>}
      </div>

      <ConfirmDialog
        open={!!pendingRole}
        title="Change user role"
        message={`Change ${user.displayName}'s role from ${ROLE_LABEL[user.role]} to ${pendingRole ? ROLE_LABEL[pendingRole] : ''}?`}
        confirmLabel="Change role"
        tone="brand"
        onConfirm={confirmChange}
        onCancel={() => setPendingRole(null)}
      />
    </>
  )
}

export default function UsersPage() {
  return (
    <ProtectedRoute roles={['admin', 'manager']}>
      <UsersPageContent />
    </ProtectedRoute>
  )
}

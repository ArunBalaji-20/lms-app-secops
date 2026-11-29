'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Loader2,
  Package,
  Plus,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  listBatches,
  createBatch,
  type BatchSummary,
  type CreateBatchInput,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import ProtectedRoute from '@/components/ProtectedRoute'

function fmtDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function isOverdue(batch: BatchSummary) {
  return !!batch.endDate && new Date(batch.endDate).getTime() < Date.now() && batch._count.members > 0
}

function isActive(batch: BatchSummary) {
  const now = Date.now()
  const start = batch.startDate ? new Date(batch.startDate).getTime() : null
  const end = batch.endDate ? new Date(batch.endDate).getTime() : null
  if (end && end < now) return false
  if (start && start > now) return false
  return true
}

function BatchCard({ batch }: { batch: BatchSummary }) {
  const overdue = isOverdue(batch)
  const active = isActive(batch)

  return (
    <Link
      href={`/batches/${batch.id}`}
      className="group block rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm transition-shadow hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20 dark:shadow-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{batch.name}</h3>
            {overdue && (
              <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-400/20 dark:text-red-300">
                Overdue
              </span>
            )}
            {!overdue && active && (
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                Active
              </span>
            )}
            {!overdue && !active && batch.startDate && new Date(batch.startDate).getTime() > Date.now() && (
              <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                Upcoming
              </span>
            )}
          </div>
          {batch.description && (
            <p className="mt-1 line-clamp-2 text-xs text-slate-500">{batch.description}</p>
          )}
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-500 dark:text-white/20" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 shrink-0" />
          {batch._count.members} member{batch._count.members !== 1 ? 's' : ''}
        </div>
        <div className="flex items-center gap-1.5">
          <Package className="h-3.5 w-3.5 shrink-0" />
          {batch._count.courses} course{batch._count.courses !== 1 ? 's' : ''}
        </div>
        <div className="flex items-center gap-1.5 col-span-2">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          {batch.startDate ? fmtDate(batch.startDate) : 'No start'} → {batch.endDate ? fmtDate(batch.endDate) : 'No end'}
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-400 dark:border-white/5">
        Created by {batch.creator.displayName}
      </div>
    </Link>
  )
}

function CreateBatchForm({
  token,
  onCreated,
  onCancel,
}: {
  token: string
  onCreated: (batch: BatchSummary) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState<CreateBatchInput>({ name: '', description: '', startDate: '', endDate: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function set(field: keyof CreateBatchInput, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const input: CreateBatchInput = {
        name: form.name.trim(),
        ...(form.description?.trim() && { description: form.description.trim() }),
        ...(form.startDate && { startDate: new Date(form.startDate).toISOString() }),
        ...(form.endDate && { endDate: new Date(form.endDate).toISOString() }),
      }
      const batch = await createBatch(token, input)
      onCreated(batch)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create batch.')
    } finally {
      setSaving(false)
    }
  }

  const inputCls =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100'

  return (
    <div className="rounded-2xl border border-cyan-500/20 bg-white/80 p-5 shadow-sm backdrop-blur-sm dark:border-cyan-500/30 dark:bg-white/[0.04]">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">New batch</h3>
        <button type="button" onClick={onCancel} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="e.g. Q3 Security Training"
            className={inputCls}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Description</label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Optional description"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Start date</label>
            <input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">End date</label>
            <input type="date" value={form.endDate} onChange={(e) => set('endDate', e.target.value)} className={inputCls} />
          </div>
        </div>

        {error && (
          <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !form.name.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Create batch
          </button>
        </div>
      </form>
    </div>
  )
}

function BatchesPageContent() {
  const { token } = useAuth()
  const [batches, setBatches] = useState<BatchSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    listBatches(token, { pageSize: 100 })
      .then((res) => { if (!cancelled) setBatches(res.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load batches.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token])

  function handleCreated(batch: BatchSummary) {
    setBatches((prev) => [batch, ...prev])
    setShowCreate(false)
  }

  const activeCount = batches.filter(isActive).length
  const overdueCount = batches.filter(isOverdue).length

  return (
    <AppShell size="wide">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Package className="h-6 w-6 text-cyan-600" />
            Batches
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Time-bound training cohorts. Adding users auto-enrolls them in all batch courses.
          </p>
        </div>
        {!showCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
          >
            <Plus className="h-4 w-4" />
            New batch
          </button>
        )}
      </header>

      {/* Summary stats */}
      {!loading && !error && batches.length > 0 && (
        <div className="mt-6 grid grid-cols-3 gap-4">
          {[
            { label: 'Total batches', value: batches.length, color: 'text-slate-900 dark:text-white' },
            { label: 'Active', value: activeCount, color: 'text-emerald-600 dark:text-emerald-400' },
            { label: 'Overdue', value: overdueCount, color: overdueCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white' },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-slate-200 bg-white/70 p-4 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
              <p className="text-xs text-slate-500">{s.label}</p>
              <p className={`mt-1 text-2xl font-semibold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Create form */}
      {showCreate && token && (
        <div className="mt-6">
          <CreateBatchForm token={token} onCreated={handleCreated} onCancel={() => setShowCreate(false)} />
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="mt-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading batches…
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-400/20 dark:bg-red-500/5 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Empty */}
      {!loading && !error && batches.length === 0 && (
        <div className="mt-10 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center dark:border-white/10 dark:bg-white/[0.02]">
          <Package className="h-9 w-9 text-slate-300" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No batches yet</p>
          <p className="max-w-xs text-xs text-slate-400">Create a batch to group learners into a time-bound training cohort.</p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="mt-2 flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-cyan-700"
          >
            <Plus className="h-4 w-4" />
            New batch
          </button>
        </div>
      )}

      {/* Batch grid */}
      {!loading && !error && batches.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {batches.map((b) => (
            <BatchCard key={b.id} batch={b} />
          ))}
        </div>
      )}
    </AppShell>
  )
}

export default function BatchesPage() {
  return (
    <ProtectedRoute roles={['admin', 'manager', 'orchestrator']}>
      <BatchesPageContent />
    </ProtectedRoute>
  )
}

'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { getAuditSummary, listAuditLogs, type AuditSummary } from '@/lib/api'
import { SECTION_TONE_CLASSES, findSection, parseRange, rangeStart, type AuditRange } from '@/lib/auditLog'
import AppShell from '@/components/AppShell'
import ProtectedRoute from '@/components/ProtectedRoute'
import AuditEntryTable from '@/components/audit/AuditEntryTable'
import RangeTabs from '@/components/audit/RangeTabs'
import { useKeyedLoad } from '@/components/audit/useKeyedLoad'

const PAGE_SIZE = 25

function AuditSectionView() {
  const { token } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { section: slug } = useParams<{ section: string }>()
  const section = findSection(slug)

  const range = parseRange(searchParams.get('range'))
  const actionParam = searchParams.get('action')
  const action = section && actionParam && actionParam in section.actions ? actionParam : null
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const sectionActions = section ? Object.keys(section.actions) : []

  const summary = useKeyedLoad<AuditSummary>(token && section ? `summary:${range}` : null, () =>
    getAuditSummary(token!, { from: rangeStart(range) }),
  )
  const entries = useKeyedLoad(token && section ? `list:${slug}:${range}:${action}:${page}` : null, () =>
    listAuditLogs(token!, {
      page,
      pageSize: PAGE_SIZE,
      from: rangeStart(range),
      ...(action ? { action } : { actions: sectionActions }),
    }),
  )

  // All view state lives in the URL, so a filtered view can be linked or bookmarked.
  function navigate(next: { range?: AuditRange; action?: string | null; page?: number }) {
    const params = new URLSearchParams()
    params.set('range', next.range ?? range)
    const nextAction = next.action === undefined ? action : next.action
    if (nextAction) params.set('action', nextAction)
    if (next.page && next.page > 1) params.set('page', String(next.page))
    router.replace(`${pathname}?${params}`, { scroll: false })
  }

  if (!section) {
    return (
      <AppShell size="wide">
        <p className="text-sm text-slate-500">Unknown audit section.</p>
        <Link href="/audit-logs" className="mt-3 inline-block text-sm font-medium text-cyan-600 hover:underline">
          ← Back to audit log
        </Link>
      </AppShell>
    )
  }

  const Icon = section.icon
  const byAction = summary.data?.byAction ?? {}
  const sectionTotal = sectionActions.reduce((n, a) => n + (byAction[a] ?? 0), 0)
  const pagination = entries.data?.pagination

  const tabs = [
    { value: null, label: 'All', count: sectionTotal },
    ...Object.entries(section.actions).map(([value, info]) => ({ value, label: info.label, count: byAction[value] ?? 0 })),
  ]

  return (
    <AppShell size="wide">
      <Link
        href={`/audit-logs?range=${range}`}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800 dark:hover:text-slate-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All areas
      </Link>

      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-black/5 dark:ring-white/10 ${SECTION_TONE_CLASSES[section.tone]}`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{section.title}</h1>
            <p className="text-sm text-slate-500">{section.description}</p>
          </div>
        </div>
        <RangeTabs value={range} onChange={(r) => navigate({ range: r, page: 1 })} />
      </header>

      {/* Sub-heading tabs */}
      <nav className="mt-6 flex flex-wrap gap-2" aria-label={`${section.title} activity types`}>
        {tabs.map((tab) => {
          const active = tab.value === action
          return (
            <button
              key={tab.value ?? 'all'}
              type="button"
              onClick={() => navigate({ action: tab.value, page: 1 })}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-cyan-500 bg-cyan-600 text-white shadow-sm'
                  : tab.count === 0
                    ? 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-500 dark:hover:bg-white/5'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                {summary.data ? tab.count : '…'}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
        {entries.loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : entries.error ? (
          <div className="flex items-start gap-2 p-5 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {entries.error}
          </div>
        ) : entries.data && entries.data.data.length > 0 ? (
          <AuditEntryTable entries={entries.data.data} />
        ) : (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Icon className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Nothing recorded</p>
            <p className="text-xs text-slate-400">Try a longer time range</p>
          </div>
        )}
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
          <span>
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} entries
          </span>
          <div className="flex gap-2">
            <PageButton disabled={entries.loading || page <= 1} onClick={() => navigate({ page: page - 1 })}>
              <ChevronLeft className="h-4 w-4" />
              Previous
            </PageButton>
            <PageButton
              disabled={entries.loading || page >= pagination.totalPages}
              onClick={() => navigate({ page: page + 1 })}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </PageButton>
          </div>
        </div>
      )}
    </AppShell>
  )
}

function PageButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/5"
    >
      {children}
    </button>
  )
}

export default function AuditSectionPage() {
  return (
    <ProtectedRoute roles={['admin']}>
      <Suspense>
        <AuditSectionView />
      </Suspense>
    </ProtectedRoute>
  )
}

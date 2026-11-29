'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Activity, AlertTriangle, ArrowRight, Loader2, ShieldCheck, Trash2, UserCog, UserCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { getAuditSummary, listAuditLogs, type AuditLogEntry, type AuditSummary } from '@/lib/api'
import {
  AUDIT_SECTIONS,
  SECTION_TONE_CLASSES,
  describeAuditAction,
  parseRange,
  rangeStart,
  type AuditRange,
  type AuditSection,
} from '@/lib/auditLog'
import AppShell from '@/components/AppShell'
import ProtectedRoute from '@/components/ProtectedRoute'
import StatCard from '@/components/dashboard/StatCard'
import AuditEntryTable from '@/components/audit/AuditEntryTable'
import RangeTabs from '@/components/audit/RangeTabs'
import { useKeyedLoad } from '@/components/audit/useKeyedLoad'

const SUBHEADINGS_SHOWN = 4

function fmtShort(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const sumActions = (byAction: Record<string, number>, match: (action: string) => boolean) =>
  Object.entries(byAction).reduce((n, [action, count]) => (match(action) ? n + count : n), 0)

function AuditDashboard() {
  const { token } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const range = parseRange(searchParams.get('range'))

  const summary = useKeyedLoad<AuditSummary>(token ? `summary:${range}` : null, () =>
    getAuditSummary(token!, { from: rangeStart(range) }),
  )
  const recent = useKeyedLoad(token ? `recent:${range}` : null, () =>
    listAuditLogs(token!, { pageSize: 10, from: rangeStart(range) }),
  )

  function setRange(next: AuditRange) {
    router.replace(`${pathname}?range=${next}`, { scroll: false })
  }

  const byAction = summary.data?.byAction ?? {}

  return (
    <AppShell size="wide">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <ShieldCheck className="h-6 w-6 text-cyan-600" />
            Audit log
          </h1>
          <p className="mt-1 text-sm text-slate-500">Who changed what across the platform. Pick an area to dig in.</p>
        </div>
        <RangeTabs value={range} onChange={setRange} />
      </header>

      {summary.error && (
        <div className="mt-6 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {summary.error}
        </div>
      )}

      {summary.loading && !summary.data ? (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading audit dashboard…
        </div>
      ) : (
        summary.data && (
          <div className={summary.loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            {/* Headline numbers */}
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard icon={Activity} label="Actions recorded" value={summary.data.total} tone="brand" />
              <StatCard
                icon={UserCheck}
                label="Enrollment changes"
                value={sumActions(byAction, (a) => a.startsWith('enrollment.') || a.startsWith('plan_enrollment.'))}
                tone="emerald"
              />
              <StatCard icon={UserCog} label="Role changes" value={byAction['user.role_change'] ?? 0} tone="amber" />
              <StatCard
                icon={Trash2}
                label="Deletions"
                value={sumActions(byAction, (a) => a.endsWith('.delete') || a.endsWith('_remove'))}
                tone="rose"
                subtext="Anything deleted or removed"
              />
            </div>

            {/* One card per area */}
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {AUDIT_SECTIONS.map((section) => (
                <SectionCard
                  key={section.slug}
                  section={section}
                  range={range}
                  byAction={byAction}
                  latest={summary.data!.latest}
                />
              ))}
            </div>
          </div>
        )
      )}

      {/* Latest activity across every area */}
      <section className="mt-8">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Latest activity</h2>
        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          {recent.loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </div>
          ) : recent.error ? (
            <div className="flex items-start gap-2 p-5 text-sm text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {recent.error}
            </div>
          ) : recent.data && recent.data.data.length > 0 ? (
            <AuditEntryTable entries={recent.data.data} />
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">Nothing recorded in this period</p>
          )}
        </div>
      </section>
    </AppShell>
  )
}

function SectionCard({
  section,
  range,
  byAction,
  latest,
}: {
  section: AuditSection
  range: AuditRange
  byAction: Record<string, number>
  latest: AuditLogEntry[]
}) {
  const Icon = section.icon
  const href = (action?: string) =>
    `/audit-logs/${section.slug}?range=${range}${action ? `&action=${encodeURIComponent(action)}` : ''}`

  const subheadings = Object.entries(section.actions)
    .map(([action, info]) => ({ action, label: info.label, count: byAction[action] ?? 0 }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count)
  const total = subheadings.reduce((n, s) => n + s.count, 0)
  const hidden = subheadings.length - SUBHEADINGS_SHOWN

  // `latest` holds the newest entry per action; the section's newest is the first of its own.
  const newest = latest.find((e) => e.action in section.actions)

  return (
    <div className="group flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:hover:border-white/20">
      <Link href={href()} className="flex items-start gap-3">
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-black/5 dark:ring-white/10 ${SECTION_TONE_CLASSES[section.tone]}`}
        >
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">{section.title}</span>
          <span className="block text-xs text-slate-500">{section.description}</span>
        </span>
        <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{total}</span>
      </Link>

      <ul className="mt-4 flex-1 space-y-1">
        {subheadings.length === 0 && <li className="py-1 text-xs text-slate-400">No activity in this period</li>}
        {subheadings.slice(0, SUBHEADINGS_SHOWN).map((s) => (
          <li key={s.action}>
            <Link
              href={href(s.action)}
              className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"
            >
              {s.label}
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                {s.count}
              </span>
            </Link>
          </li>
        ))}
        {hidden > 0 && (
          <li className="px-2 py-1 text-xs text-slate-400">
            +{hidden} more type{hidden === 1 ? '' : 's'}
          </li>
        )}
      </ul>

      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-white/5">
        {newest ? (
          <p className="truncate text-xs text-slate-500" title={`${newest.actor?.displayName ?? 'Unknown user'} ${describeAuditAction(newest)}`}>
            <span className="font-medium text-slate-700 dark:text-slate-300">{newest.actor?.displayName ?? 'Unknown user'}</span>{' '}
            {describeAuditAction(newest)} · {fmtShort(newest.createdAt)}
          </p>
        ) : (
          <p className="text-xs text-slate-400">—</p>
        )}
        <Link
          href={href()}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:underline"
        >
          Open {section.title.toLowerCase()} <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  )
}

export default function AuditLogsPage() {
  return (
    <ProtectedRoute roles={['admin']}>
      <Suspense>
        <AuditDashboard />
      </Suspense>
    </ProtectedRoute>
  )
}

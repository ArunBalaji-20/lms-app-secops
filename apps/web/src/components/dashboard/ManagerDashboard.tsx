'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Loader2,
  Medal,
  ShieldCheck,
  Target,
  UserCheck,
  Users,
} from 'lucide-react'
import { loadManagerDashboard, type ManagerDashboardData } from '@/lib/dashboard'
import { describeAuditAction } from '@/lib/auditLog'
import { ChartLegend, DonutChart } from './DonutChart'
import ChartCard from './ChartCard'
import StatCard from './StatCard'

const ROLE_COLORS: Record<string, string> = {
  learner: '#6366f1',
  orchestrator: '#8b5cf6',
  manager: '#f59e0b',
  admin: '#f43f5e',
}

const ROLE_LABELS: Record<string, string> = {
  learner: 'Learners',
  orchestrator: 'Orchestrators',
  manager: 'Managers',
  admin: 'Admins',
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ManagerDashboard({ token, isAdmin }: { token: string; isAdmin: boolean }) {
  const [data, setData] = useState<ManagerDashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadManagerDashboard(token, isAdmin)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load organization stats.'))
    return () => { cancelled = true }
  }, [token, isAdmin])

  if (error) {
    return (
      <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {error}
      </div>
    )
  }

  if (!data) {
    return (
      <p className="mt-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading organization stats…
      </p>
    )
  }

  const roleData = Object.entries(data.roleCounts).map(([role, count]) => ({
    name: ROLE_LABELS[role] ?? role,
    value: count,
    color: ROLE_COLORS[role] ?? '#94a3b8',
  }))

  const courseData = [
    { name: 'Published', value: data.publishedCourses, color: '#10b981' },
    { name: 'Draft', value: data.draftCourses, color: '#94a3b8' },
  ]

  return (
    <div className="mt-6 space-y-6">
      {/* Alert strip — only shown when there's something to act on */}
      {(data.pendingSubmissions > 0 || data.overdueBatches.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {data.pendingSubmissions > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              {data.pendingSubmissions} submission{data.pendingSubmissions !== 1 ? 's' : ''} pending review
            </span>
          )}
          {data.overdueBatches.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {data.overdueBatches.length} overdue batch{data.overdueBatches.length !== 1 ? 'es' : ''}
            </span>
          )}
        </div>
      )}

      {/* Row 1 — primary stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Total users" value={data.totalUsers} tone="brand" />
        <StatCard icon={BookOpen} label="Total courses" value={data.totalCourses} tone="violet" />
        <StatCard icon={Activity} label="Total enrollments" value={data.totalEnrollments} tone="sky" />
        <StatCard
          icon={Target}
          label="Completion rate"
          value={data.completionRate}
          suffix="%"
          tone={data.completionRate >= 50 ? 'emerald' : 'amber'}
        />
      </div>

      {/* Row 2 — secondary stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard
          icon={UserCheck}
          label="Orchestrators"
          value={data.orchestratorCount}
          subtext="Contributors &amp; course authors"
          tone="violet"
        />
        <StatCard
          icon={ClipboardCheck}
          label="Pending reviews"
          value={data.pendingSubmissions}
          subtext={data.pendingSubmissions > 0 ? 'Needs orchestrator attention' : 'All caught up'}
          tone={data.pendingSubmissions > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          icon={AlertTriangle}
          label="Overdue batches"
          value={data.overdueBatches.length}
          subtext={data.overdueBatches.length > 0 ? 'End date has passed' : 'All on schedule'}
          tone={data.overdueBatches.length > 0 ? 'rose' : 'emerald'}
        />
      </div>

      {/* Row 3 — role + catalog donuts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Users by role">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <DonutChart data={roleData} centerLabel="users" />
            <ChartLegend data={roleData} />
          </div>
        </ChartCard>

        <ChartCard title="Course catalog" subtitle="Published vs. draft">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <DonutChart data={courseData} centerLabel="courses" />
            <ChartLegend data={courseData} />
          </div>
        </ChartCard>
      </div>

      {/* Row 4 — top performers + recent enrollments */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Top performers" subtitle="By courses completed">
          {data.topPerformers.length === 0 ? (
            <div className="flex h-36 flex-col items-center justify-center gap-2">
              <Medal className="h-6 w-6 text-slate-300" />
              <p className="text-sm text-slate-400">No completions yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.topPerformers.map((p, i) => (
                <div key={p.userId} className="flex items-center gap-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      i === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300'
                      : i === 1 ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      : i === 2 ? 'bg-orange-50 text-orange-600 dark:bg-orange-400/10 dark:text-orange-300'
                      : 'bg-slate-50 text-slate-400 dark:bg-white/5 dark:text-slate-500'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{p.displayName}</p>
                    <p className="truncate text-xs text-slate-400">{p.email}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {p.completedCount}
                      <span className="ml-1 text-xs font-normal text-slate-400">/ {p.totalEnrolled}</span>
                    </p>
                    <div className="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-cyan-600"
                        style={{ width: `${Math.round((p.completedCount / p.totalEnrolled) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ChartCard>

        <ChartCard title="Recent enrollments">
          {data.recentEnrollments.length === 0 ? (
            <div className="flex h-36 flex-col items-center justify-center gap-2">
              <BookOpen className="h-6 w-6 text-slate-300" />
              <p className="text-sm text-slate-400">No enrollments yet</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {data.recentEnrollments.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                      {e.user?.displayName ?? '—'}
                    </p>
                    <p className="truncate text-xs text-slate-400">{e.course?.title ?? 'Unknown course'}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {e.completedAt ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Done
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-600">
                        <Clock className="h-3 w-3" />
                        Active
                      </span>
                    )}
                    <span className="text-xs text-slate-400">{fmtDate(e.enrolledAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>

      {/* Overdue batches detail — only shown when there are overdues */}
      {data.overdueBatches.length > 0 && (
        <ChartCard title="Overdue batches" subtitle="End date has passed — members may still have incomplete work">
          <div className="space-y-2">
            {data.overdueBatches.map((b) => {
              const daysOverdue = b.endDate
                ? Math.floor((Date.now() - new Date(b.endDate).getTime()) / 86_400_000)
                : 0
              return (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-red-100 bg-red-50/60 px-4 py-3 dark:border-red-400/10 dark:bg-red-500/5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{b.name}</p>
                    <p className="text-xs text-slate-500">
                      {b._count.members} member{b._count.members !== 1 ? 's' : ''} ·{' '}
                      {b._count.courses} course{b._count.courses !== 1 ? 's' : ''} ·{' '}
                      ended {fmtDate(b.endDate!)}
                    </p>
                  </div>
                  <span className="ml-4 shrink-0 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-400/20 dark:text-red-300">
                    {daysOverdue}d overdue
                  </span>
                </div>
              )
            })}
          </div>
        </ChartCard>
      )}

      {/* Recent activity — admin only */}
      {isAdmin && (
        <ChartCard title="Recent activity" subtitle="Latest actions across the platform">
          {data.recentAuditLogs.length > 0 ? (
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {data.recentAuditLogs.map((log) => (
                <li key={log.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                        {log.actor?.displayName ?? 'Unknown user'}{' '}
                        <span className="font-normal text-slate-500">
                          {describeAuditAction(log)}
                        </span>
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">{timeAgo(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-center">
              <Activity className="h-6 w-6 text-slate-300" />
              <p className="text-sm text-slate-500">No recent activity</p>
            </div>
          )}
          <Link
            href="/audit-logs"
            className="mt-4 inline-block text-xs font-medium text-cyan-600 hover:underline"
          >
            View full audit log →
          </Link>
        </ChartCard>
      )}
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { loadLearnerDashboard, type LearnerDashboardData } from '@/lib/dashboard'
import { ChartLegend, DonutChart } from './DonutChart'
import ChartCard from './ChartCard'
import StatCard from './StatCard'
import { toStatusPieData } from './submissionStatus'

function formatHours(sec: number): string {
  const hours = sec / 3600
  return hours >= 10 ? hours.toFixed(0) : hours.toFixed(1)
}

export default function LearnerDashboard({ token }: { token: string }) {
  const [data, setData] = useState<LearnerDashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadLearnerDashboard(token)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load your stats.'))
    return () => {
      cancelled = true
    }
  }, [token])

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
        Loading your learning stats…
      </p>
    )
  }

  const progressData = [
    { name: 'Completed', value: data.completedCount, color: '#10b981' },
    { name: 'In progress', value: data.inProgressCount, color: '#6366f1' },
  ]
  const statusData = toStatusPieData(data.submissionStatusCounts)

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={BookOpen} label="Enrolled courses" value={data.enrolledCount} tone="brand" />
        <StatCard icon={CheckCircle2} label="Courses completed" value={data.completedCount} tone="emerald" />
        <StatCard icon={ListChecks} label="Content items done" value={data.contentItemsCompleted} tone="violet" />
        <StatCard
          icon={Clock}
          label="Hours learned"
          value={Number(formatHours(data.totalTimeSpentSec))}
          decimals={data.totalTimeSpentSec < 36000 ? 1 : 0}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Course progress" subtitle="Completed vs. still in progress">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <DonutChart data={progressData} centerLabel="courses" />
            <ChartLegend data={progressData} />
          </div>
        </ChartCard>

        <ChartCard title="Submission status" subtitle="Across every content item you've submitted work for">
          {statusData.length > 0 ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <DonutChart data={statusData} centerLabel="submissions" />
              <ChartLegend data={statusData} />
            </div>
          ) : (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-center">
              <Sparkles className="h-6 w-6 text-slate-300" />
              <p className="text-sm text-slate-400">No submissions yet</p>
            </div>
          )}
        </ChartCard>
      </div>

      {data.recentEnrollments.length > 0 && (
        <ChartCard title="Recently enrolled">
          <ul className="divide-y divide-slate-100 dark:divide-white/10">
            {data.recentEnrollments.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="min-w-0 truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                  {e.course?.title ?? 'Unknown course'}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {e.completedAt ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      Completed
                    </span>
                  ) : (
                    <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-600">
                      In progress
                    </span>
                  )}
                  {e.course && (
                    <Link
                      href={`/courses`}
                      className="text-xs font-medium text-slate-400 transition-colors hover:text-cyan-600"
                    >
                      View
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </ChartCard>
      )}
    </div>
  )
}

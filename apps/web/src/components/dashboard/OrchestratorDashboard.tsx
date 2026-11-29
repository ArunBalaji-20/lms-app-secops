'use client'

import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Loader2,
  Sparkles,
  Users,
} from 'lucide-react'
import { loadOrchestratorDashboard, type OrchestratorDashboardData } from '@/lib/dashboard'
import { ChartLegend, DonutChart } from './DonutChart'
import ChartCard from './ChartCard'
import StatCard from './StatCard'
import TopCoursesBarChart from './TopCoursesBarChart'
import { toStatusPieData } from './submissionStatus'

export default function OrchestratorDashboard({ token, userId }: { token: string; userId: string }) {
  const [data, setData] = useState<OrchestratorDashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadOrchestratorDashboard(token, userId)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load your stats.'))
    return () => {
      cancelled = true
    }
  }, [token, userId])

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
        Loading your teaching stats…
      </p>
    )
  }

  const publishData = [
    { name: 'Published', value: data.publishedCount, color: '#10b981' },
    { name: 'Draft', value: data.draftCount, color: '#94a3b8' },
  ]
  const statusData = toStatusPieData(data.submissionStatusCounts)
  const barData = data.topCourses.map((c) => ({ title: c.title, enrollments: c._count.enrollments }))

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={BookOpen} label="Courses created" value={data.coursesCreated} tone="brand" />
        <StatCard icon={Users} label="Total enrollments" value={data.totalEnrollments} tone="violet" />
        <StatCard
          icon={ClipboardCheck}
          label="Pending reviews"
          value={data.pendingReviews}
          tone={data.pendingReviews > 0 ? 'amber' : 'emerald'}
          subtext={data.pendingReviews > 0 ? 'Needs your attention' : 'All caught up'}
        />
        <StatCard icon={Sparkles} label="Published courses" value={data.publishedCount} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Top courses by enrollment">
          <TopCoursesBarChart data={barData} />
        </ChartCard>

        <ChartCard title="Published vs. draft">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <DonutChart data={publishData} centerLabel="courses" />
            <ChartLegend data={publishData} />
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Submission review queue" subtitle="Work submitted for courses you own or contribute to">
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
  )
}

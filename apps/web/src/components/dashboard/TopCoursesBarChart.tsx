'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTheme } from '@/lib/theme-context'

export interface CourseBarDatum {
  title: string
  enrollments: number
}

/** Horizontal bar chart — "top courses by enrollment", orchestrator dashboard. */
export default function TopCoursesBarChart({ data }: { data: CourseBarDatum[] }) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  if (data.length === 0) {
    return (
      <div className="flex h-56 w-full items-center justify-center text-sm text-slate-500">
        No courses yet
      </div>
    )
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 4 }}>
          <defs>
            <linearGradient id="barGradient" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <CartesianGrid horizontal={false} stroke={isDark ? 'rgba(255,255,255,0.06)' : '#e2e8f0'} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 11, fill: isDark ? '#64748b' : '#94a3b8' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="title"
            width={130}
            tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#475569' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
              background: isDark ? '#0b1020' : '#ffffff',
              fontSize: 12,
              color: isDark ? '#e2e8f0' : '#1e293b',
            }}
            itemStyle={{ color: isDark ? '#e2e8f0' : '#1e293b' }}
            labelStyle={{ color: isDark ? '#e2e8f0' : '#1e293b' }}
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc' }}
          />
          <Bar dataKey="enrollments" fill="url(#barGradient)" radius={[0, 6, 6, 0]} barSize={16} animationDuration={900} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

'use client'

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useTheme } from '@/lib/theme-context'

export interface PieDatum {
  name: string
  value: number
  color: string
}

/** A donut chart with the total centered inside the ring, plus a themed tooltip. */
export function DonutChart({ data, centerLabel }: { data: PieDatum[]; centerLabel?: string }) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const total = data.reduce((sum, d) => sum + d.value, 0)
  const nonZero = data.filter((d) => d.value > 0)

  if (total === 0) {
    return (
      <div className="flex h-56 w-full items-center justify-center text-sm text-slate-500">
        No data yet
      </div>
    )
  }

  return (
    <div className="relative h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={nonZero}
            dataKey="value"
            nameKey="name"
            innerRadius="62%"
            outerRadius="92%"
            paddingAngle={nonZero.length > 1 ? 3 : 0}
            strokeWidth={0}
            animationDuration={900}
          >
            {nonZero.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value, name) => {
              const num = typeof value === 'number' ? value : Number(value ?? 0)
              return [`${num} (${Math.round((num / total) * 100)}%)`, name]
            }}
            contentStyle={{
              borderRadius: 10,
              border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
              background: isDark ? '#0b1020' : '#ffffff',
              fontSize: 12,
              color: isDark ? '#e2e8f0' : '#1e293b',
            }}
            itemStyle={{ color: isDark ? '#e2e8f0' : '#1e293b' }}
            labelStyle={{ color: isDark ? '#e2e8f0' : '#1e293b' }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-slate-900 dark:text-white">{total}</span>
        {centerLabel && <span className="text-xs text-slate-500">{centerLabel}</span>}
      </div>
    </div>
  )
}

/** Custom legend to match the app's own list styling rather than recharts' default. */
export function ChartLegend({ data }: { data: PieDatum[] }) {
  const total = data.reduce((sum, d) => sum + d.value, 0)
  return (
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.name} className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
            {d.name}
          </span>
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {d.value}
            <span className="ml-1 font-normal text-slate-400 dark:text-slate-500">
              ({total ? Math.round((d.value / total) * 100) : 0}%)
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

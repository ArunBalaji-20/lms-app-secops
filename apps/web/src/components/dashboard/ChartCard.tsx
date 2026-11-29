import type { ReactNode } from 'react'

export default function ChartCard({
  title,
  subtitle,
  children,
  className = '',
}: {
  title: string
  subtitle?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none ${className}`}>
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </div>
  )
}

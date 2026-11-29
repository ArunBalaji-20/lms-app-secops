import type { ComponentType } from 'react'
import CountUp from './CountUp'

const TONES = {
  brand: 'from-cyan-500/20 to-teal-500/5 text-cyan-700 dark:from-cyan-500/25 dark:text-cyan-300',
  emerald: 'from-emerald-500/20 to-emerald-500/5 text-emerald-600 dark:from-emerald-500/30 dark:text-emerald-400',
  amber: 'from-amber-500/20 to-amber-500/5 text-amber-600 dark:from-amber-500/30 dark:text-amber-400',
  violet: 'from-violet-500/20 to-violet-500/5 text-violet-600 dark:from-violet-500/30 dark:text-violet-400',
  rose: 'from-rose-500/20 to-rose-500/5 text-rose-600 dark:from-rose-500/30 dark:text-rose-400',
  sky: 'from-sky-500/20 to-sky-500/5 text-sky-600 dark:from-sky-500/30 dark:text-sky-400',
} as const

export type StatTone = keyof typeof TONES

/** A single "eye-catching" metric tile: soft gradient glow, animated count-up number. */
export default function StatCard({
  icon: Icon,
  label,
  value,
  suffix = '',
  decimals = 0,
  tone = 'brand',
  subtext,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  value: number
  suffix?: string
  decimals?: number
  tone?: StatTone
  subtext?: string
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm shadow-slate-200/40 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:shadow-md max-sm:p-4 dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-white/[0.05]">
      <div
        className={`absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br ${TONES[tone]} opacity-70 blur-2xl transition-opacity group-hover:opacity-100`}
      />
      <div className="relative">
        <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${TONES[tone]} ring-1 ring-black/5 dark:ring-white/10`}>
          <Icon className="h-5 w-5" />
        </span>
        <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          <CountUp value={value} decimals={decimals} />
          {suffix}
        </p>
        <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        {subtext && <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{subtext}</p>}
      </div>
    </div>
  )
}

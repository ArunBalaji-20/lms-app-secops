import { AlertTriangle, CheckCircle2, Gauge } from 'lucide-react'
import type { ParseQuality, QualityLabel } from '../../lib/importQuality'

const LABEL_STYLES: Record<QualityLabel, { text: string; bar: string; ring: string; chip: string }> = {
  Excellent: {
    text: 'text-emerald-600 dark:text-emerald-400',
    bar: 'bg-emerald-500',
    ring: 'text-emerald-600 dark:text-emerald-400',
    chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
  },
  Good: {
    text: 'text-cyan-600 dark:text-cyan-300',
    bar: 'bg-cyan-600',
    ring: 'text-cyan-600 dark:text-cyan-300',
    chip: 'bg-cyan-500/10 text-cyan-600 ring-cyan-300 dark:text-cyan-300 dark:ring-cyan-400/20',
  },
  Fair: {
    text: 'text-amber-600 dark:text-amber-400',
    bar: 'bg-amber-500',
    ring: 'text-amber-600 dark:text-amber-400',
    chip: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',
  },
  Poor: {
    text: 'text-red-600 dark:text-red-400',
    bar: 'bg-red-500',
    ring: 'text-red-600 dark:text-red-400',
    chip: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20',
  },
}

function ScoreRing({ score, label }: { score: number; label: QualityLabel }) {
  const style = LABEL_STYLES[label]
  const r = 34
  const circumference = 2 * Math.PI * r
  const offset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100)
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="currentColor" strokeWidth="7" className="text-slate-100 dark:text-white/10" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${style.ring} transition-[stroke-dashoffset] duration-700`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-xl font-semibold ${style.text}`}>{score}</span>
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">/ 100</span>
      </div>
    </div>
  )
}

export default function ParseQualityCard({
  quality,
  sourceFormat,
  warnings,
}: {
  quality: ParseQuality
  sourceFormat: 'markdown' | 'pdf'
  warnings: string[]
}) {
  const style = LABEL_STYLES[quality.label]

  const stats = [
    { label: 'Modules', value: quality.moduleCount },
    { label: 'Content items', value: quality.contentItemCount },
    { label: 'Resource links', value: quality.resourceCount },
    { label: 'Warnings', value: quality.warningCount },
  ]

  return (
    <section className="rounded-xl border border-slate-200 bg-white/70 p-6 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className="flex items-center gap-2">
        <Gauge className="h-4 w-4 text-slate-400 dark:text-slate-500" />
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Parse quality</h2>
        <span className="ml-auto text-xs text-slate-500">
          from {sourceFormat === 'pdf' ? 'PDF table extraction' : 'Markdown table'}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-5">
        <ScoreRing score={quality.score} label={quality.label} />
        <div>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.chip}`}
          >
            {quality.label}
          </span>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {quality.score >= 68
              ? 'The structure came through cleanly. Skim the preview, then create the course.'
              : quality.score >= 45
                ? 'Partially parsed — review the preview carefully before creating, or fix the source file and re-upload.'
                : 'The parser could not make good sense of this file. Check the format and re-upload.'}
          </p>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-white/[0.03]">
            <dt className="text-xs text-slate-500">{s.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">{s.value}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-5 space-y-3">
        {quality.metrics.map((metric) => (
          <li key={metric.key}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">{metric.label}</span>
              <span className="text-slate-400 dark:text-slate-500">{Math.round(metric.ratio * 100)}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div
                className={`h-full rounded-full ${style.bar} transition-[width] duration-700`}
                style={{ width: `${Math.max(2, Math.round(metric.ratio * 100))}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{metric.hint}</p>
          </li>
        ))}
      </ul>

      {warnings.length > 0 ? (
        <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/20 dark:bg-amber-500/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Parser warnings
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-700/80 dark:text-amber-300/80">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-5 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          No warnings — the file matched the expected curriculum layout.
        </p>
      )}
    </section>
  )
}

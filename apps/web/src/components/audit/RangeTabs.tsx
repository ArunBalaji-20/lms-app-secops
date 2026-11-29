'use client'

import { AUDIT_RANGES, type AuditRange } from '@/lib/auditLog'

/** Segmented control for the dashboard's time window. */
export default function RangeTabs({ value, onChange }: { value: AuditRange; onChange: (r: AuditRange) => void }) {
  return (
    <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5">
      {AUDIT_RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          onClick={() => onChange(r.value)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            value === r.value
              ? 'bg-cyan-600 text-white shadow-sm dark:bg-cyan-500'
              : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5'
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  )
}

'use client'

import { Fragment, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { AuditLogEntry } from '@/lib/api'
import { describeAuditAction } from '@/lib/auditLog'
import RoleBadge from '@/components/RoleBadge'

function initials(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Audit entries as a table; each row expands to show entity ids and raw metadata. */
export default function AuditEntryTable({ entries }: { entries: AuditLogEntry[] }) {
  const [expanded, setExpanded] = useState<string | null>(null)

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-100 dark:border-white/5">
          <tr className="text-left text-xs font-medium text-slate-400">
            <th className="px-5 py-3">When</th>
            <th className="py-3 pr-4">Done by</th>
            <th className="py-3 pr-4">Activity</th>
            <th className="py-3 pr-5 text-right">Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((log) => {
            const isOpen = expanded === log.id
            return (
              <Fragment key={log.id}>
                <tr className="border-b border-slate-100 last:border-0 dark:border-white/5">
                  <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{fmtDateTime(log.createdAt)}</td>
                  <td className="py-3 pr-4">
                    {log.actor ? (
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
                          {initials(log.actor.displayName)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {log.actor.displayName}
                            <RoleBadge role={log.actor.role} />
                          </p>
                          <p className="truncate text-xs text-slate-400">{log.actor.email}</p>
                        </div>
                      </div>
                    ) : (
                      <span className="text-sm text-slate-400">Unknown user</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-sm text-slate-800 first-letter:uppercase dark:text-slate-200">
                    {describeAuditAction(log)}
                  </td>
                  <td className="py-3 pr-5 text-right">
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : log.id)}
                      aria-expanded={isOpen}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      {isOpen ? 'Hide' : 'Show'}
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-slate-100 bg-slate-50/60 last:border-0 dark:border-white/5 dark:bg-white/[0.02]">
                    <td colSpan={4} className="px-5 py-4">
                      <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-[max-content_1fr]">
                        <dt className="font-medium text-slate-500">Action</dt>
                        <dd><code className="text-slate-500">{log.action}</code></dd>
                        <dt className="font-medium text-slate-500">Entity</dt>
                        <dd className="text-slate-700 dark:text-slate-300">
                          {log.entityType}
                          {log.entityId && <code className="ml-2 text-slate-500">{log.entityId}</code>}
                        </dd>
                        <dt className="font-medium text-slate-500">Entry ID</dt>
                        <dd><code className="text-slate-500">{log.id}</code></dd>
                        <dt className="font-medium text-slate-500">Metadata</dt>
                        <dd>
                          {log.metadata ? (
                            <pre className="overflow-x-auto rounded-lg bg-white p-3 text-[11px] leading-5 text-slate-700 ring-1 ring-slate-200 dark:bg-navy dark:text-slate-300 dark:ring-white/10">
                              {JSON.stringify(log.metadata, null, 2)}
                            </pre>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </dd>
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

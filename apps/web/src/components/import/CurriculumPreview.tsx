'use client'

import { useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  FileText,
  Layers,
  Link2,
  ListChecks,
} from 'lucide-react'

// Loose shape so this renders both a parse preview (ParsedCourse) and the
// committed course the API returns from /api/import/commit.
interface PreviewResource {
  resourceType: string
  title: string
  url: string
  sourceLabel?: string | null
}
interface PreviewItem {
  title: string
  contentType: string
  body: string | null
  isRequired: boolean
  resources: PreviewResource[]
}
interface PreviewModule {
  title: string
  description: string | null
  contentItems: PreviewItem[]
}
export interface PreviewCourse {
  title: string
  slug: string
  description: string | null
  difficulty: string
  estimatedHours?: number | null
  tags?: string[]
  modules: PreviewModule[]
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-right text-xs font-medium text-slate-800 dark:text-slate-200">{value}</span>
    </div>
  )
}

function ModuleCard({ module, index }: { module: PreviewModule; index: number }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white/70 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300">
          {index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
            {module.title}
          </span>
          <span className="block text-xs text-slate-500">
            {module.contentItems.length} content item
            {module.contentItems.length === 1 ? '' : 's'}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform dark:text-slate-500 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="border-t border-slate-100 dark:border-white/10">
          {module.contentItems.length === 0 ? (
            <p className="px-4 py-3 text-xs text-slate-500">No content items parsed for this module.</p>
          ) : (
            module.contentItems.map((item, i) => (
              <div key={i} className="border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-white/10">
                <div className="flex items-start gap-2.5">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-white">{item.title}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-white/5 dark:text-slate-400">
                        {item.contentType}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          item.isRequired
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400'
                        }`}
                      >
                        {item.isRequired ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    {item.body && (
                      <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-500 dark:text-slate-400">
                        {item.body}
                      </p>
                    )}
                    {item.resources.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                          <Link2 className="h-3 w-3" />
                          Resources ({item.resources.length})
                        </p>
                        {item.resources.map((r, ri) => (
                          <a
                            key={ri}
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/[0.04] dark:border-white/10 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-500/[0.06]"
                          >
                            <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                                {r.title}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">
                                {r.sourceLabel ? `${r.sourceLabel} · ` : ''}
                                {r.url}
                              </span>
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function CurriculumPreview({ course }: { course: PreviewCourse }) {
  const itemCount = course.modules.reduce((n, m) => n + m.contentItems.length, 0)
  const resourceCount = course.modules.reduce(
    (n, m) => n + m.contentItems.reduce((k, i) => k + i.resources.length, 0),
    0,
  )

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="min-w-0">
        <div className="rounded-xl border border-slate-200 bg-white/70 p-6 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs font-medium capitalize text-cyan-600 dark:text-cyan-300">
              {course.difficulty}
            </span>
            <span className="text-xs text-slate-500">
              {course.modules.length} module{course.modules.length === 1 ? '' : 's'} ·{' '}
              {itemCount} content item{itemCount === 1 ? '' : 's'}
            </span>
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {course.title}
          </h2>
          {course.description && (
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 line-clamp-4 dark:text-slate-400">
              {course.description}
            </p>
          )}
          {course.tags && course.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {course.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300"
                >
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {course.modules.map((m, i) => (
            <ModuleCard key={i} module={m} index={i} />
          ))}
        </div>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Course information
          </h3>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
            <InfoRow label="Difficulty" value={course.difficulty} />
            <InfoRow label="Slug" value={course.slug} />
            <InfoRow
              label="Estimated hours"
              value={course.estimatedHours != null ? String(course.estimatedHours) : 'Not specified'}
            />
            <InfoRow label="Modules" value={String(course.modules.length)} />
            <InfoRow label="Content items" value={String(itemCount)} />
            <InfoRow label="Resource links" value={String(resourceCount)} />
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Maps to schema
          </h3>
          <ul className="mt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" /> Course
            </li>
            <li className="flex items-center gap-2 pl-4">
              <Layers className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" /> Module × {course.modules.length}
            </li>
            <li className="flex items-center gap-2 pl-8">
              <ListChecks className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" /> ContentItem × {itemCount}
            </li>
            <li className="flex items-center gap-2 pl-12">
              <Link2 className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" /> TopicResource × {resourceCount}
            </li>
          </ul>
        </div>
      </aside>
    </div>
  )
}

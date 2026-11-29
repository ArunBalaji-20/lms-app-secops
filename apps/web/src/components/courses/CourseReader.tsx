'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Edit2,
  FileText,
  FlaskConical,
  GraduationCap,
  Link2,
  Loader2,
  PanelLeftClose,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Terminal,
  XCircle,
  Zap,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  createSubmission,
  listSubmissions,
  resubmitSubmission,
  type ContentItemDetail,
  type CourseDetail,
  type CourseDetailContentItem,
  type DashboardSubmission,
  type Enrollment,
} from '@/lib/api'
import {
  SUBMISSION_TYPE_LABELS,
  isHttpUrl,
  submissionLink,
  type SubmissionType,
} from '@/lib/submissionTypes'
import ContentItemViewer from '@/components/courses/ContentItemViewer'
import EmbedFrame from '@/components/courses/EmbedFrame'
import { deriveTitleLabel, stripMarkdown } from '@/lib/formatMarkdown'

export function isNarrowViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
}

const DIFFICULTY_STYLES: Record<string, { bar: string; badge: string }> = {
  beginner:     { bar: 'bg-emerald-400', badge: 'text-emerald-600 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/20' },
  intermediate: { bar: 'bg-amber-400',   badge: 'text-amber-600 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/10 dark:border-amber-500/20' },
  advanced:     { bar: 'bg-rose-400',    badge: 'text-rose-600 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/20' },
}

function toYouTubeEmbed(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)
  return m ? `https://www.youtube.com/embed/${m[1]}` : null
}

function parseKeyIdeas(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((s): s is string => typeof s === 'string')
  return []
}

type TopicAtAGlance = { refresher?: string; analogy?: string }
function parseTopicAtAGlance(raw: unknown): TopicAtAGlance | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const refresher =
    typeof obj.refresher === 'string' ? obj.refresher
    : typeof obj.summary === 'string' ? obj.summary
    : typeof obj.concise === 'string' ? obj.concise
    : undefined
  const analogy = typeof obj.analogy === 'string' ? obj.analogy : undefined
  if (!refresher && !analogy) return null
  return { refresher, analogy }
}

const CONTENT_TYPE_LABEL: Record<string, string> = {
  youtube_embed: 'Video',
  pdf: 'PDF',
  text: 'Lesson',
  doc_link: 'Document',
  assignment: 'Lab',
  hands_on: 'Hands-on Lab',
}

const RESOURCE_TYPE_CONFIG: Record<string, { icon: React.ComponentType<{ className?: string }>; accent: string; label: string }> = {
  article:       { icon: FileText,      accent: 'border-l-sky-400 dark:border-l-sky-500',     label: 'Article' },
  documentation: { icon: BookOpen,      accent: 'border-l-violet-400 dark:border-l-violet-500', label: 'Docs' },
  course:        { icon: GraduationCap, accent: 'border-l-indigo-400 dark:border-l-indigo-500', label: 'Course' },
  video:         { icon: PlayCircle,    accent: 'border-l-rose-400 dark:border-l-rose-500',   label: 'Video' },
}

function isHandsOn(title: string): boolean {
  return /^hands-on/i.test(title.trim())
}

function iconForItem(item: { contentType: string; title: string }) {
  if (isHandsOn(item.title)) return FlaskConical
  if (item.contentType === 'youtube_embed') return PlayCircle
  if (item.contentType === 'doc_link') return Link2
  return FileText
}

// ── Sidebar label for section headers ──────────────────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1 flex items-center gap-1.5">
      <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-cyan-500 dark:text-cyan-400">
        {children}
      </span>
    </div>
  )
}

// ── Pipeline step (key idea) ────────────────────────────────────────────────
function PipelineStep({ index, total, text }: { index: number; total: number; text: string }) {
  return (
    <div className="flex gap-3">
      {/* Rail */}
      <div className="flex flex-col items-center">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-cyan-400 bg-cyan-400/10 text-[11px] font-bold font-mono text-cyan-600 dark:border-cyan-500 dark:bg-cyan-500/10 dark:text-cyan-300">
          {String(index + 1).padStart(2, '0')}
        </div>
        {index < total - 1 && (
          <div className="mt-1 h-4 w-px bg-gradient-to-b from-cyan-400/50 to-transparent" />
        )}
      </div>
      <p className="pt-0.5 pb-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{text}</p>
    </div>
  )
}

// ── Outlined label chip ─────────────────────────────────────────────────────
function MetaChip({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  )
}

export function OutlineSidebar({
  course,
  enrollment,
  completedIds,
  completedCount,
  percent,
  selectedId,
  openModuleIds,
  setOpenModuleIds,
  search,
  setSearch,
  onSelect,
  onCollapse,
  preview = false,
}: {
  course: CourseDetail
  enrollment: Enrollment | null
  completedIds: Set<string>
  completedCount: number
  percent: number
  selectedId: string | null
  openModuleIds: Set<string>
  setOpenModuleIds: (updater: (prev: Set<string>) => Set<string>) => void
  search: string
  setSearch: (v: string) => void
  onSelect: (item: CourseDetailContentItem) => void
  onCollapse: () => void
  preview?: boolean
}) {
  const canEdit = !!course.viewerAccess?.canEdit
  const allItems = course.modules.flatMap((m) => m.contentItems)
  const query = search.trim().toLowerCase()
  const allOpen = course.modules.length > 0 && course.modules.every((m) => openModuleIds.has(m.id))
  const diffStyle = DIFFICULTY_STYLES[course.difficulty]

  function toggleModule(id: string) {
    setOpenModuleIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleExpandAll() {
    setOpenModuleIds(() => (allOpen ? new Set() : new Set(course.modules.map((m) => m.id))))
  }

  return (
    <aside
      className={`${
        preview
          ? 'h-full max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20'
          : 'sticky top-16 h-[calc(100dvh-4rem)] max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:top-0 max-md:z-40 max-md:h-dvh'
      } flex w-80 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-50/80 px-5 py-6 backdrop-blur-sm max-md:max-w-[85vw] max-md:bg-white max-md:shadow-2xl dark:border-white/[0.07] dark:bg-[#090e1a]/90 max-md:dark:bg-[#090e1a]`}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between">
        {preview ? (
          <span className="inline-flex w-fit cursor-default items-center gap-1.5 font-mono text-xs text-slate-400 dark:text-slate-500">
            <ArrowLeft className="h-3.5 w-3.5" />
            ~/courses
          </span>
        ) : (
          <Link
            href="/courses"
            className="inline-flex w-fit items-center gap-1.5 font-mono text-xs text-slate-400 transition-colors hover:text-cyan-600 dark:text-slate-500 dark:hover:text-cyan-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            ~/courses
          </Link>
        )}
        <div className="flex items-center gap-1">
          {canEdit && (
            <Link
              href={`/courses/${course.slug}/edit`}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
              title="Manage this course"
            >
              <Edit2 className="h-3.5 w-3.5" />
              Manage
            </Link>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse outline"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-white/5 dark:hover:text-slate-300"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Course identity */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
        {/* Difficulty bar */}
        <div className="mb-2 flex items-center gap-2">
          <div className={`h-1.5 w-10 rounded-full ${diffStyle?.bar ?? 'bg-slate-300'}`} />
          <span className={`rounded border px-1.5 py-px font-mono text-[10px] font-semibold uppercase tracking-wide ${diffStyle?.badge ?? 'text-slate-500 bg-slate-50 border-slate-200'}`}>
            {course.difficulty}
          </span>
          {enrollment?.completedAt && (
            <span className="ml-auto inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-px font-mono text-[10px] font-semibold text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Check className="h-2.5 w-2.5" /> done
            </span>
          )}
        </div>
        <h1 className="text-sm font-semibold leading-snug text-slate-900 dark:text-white">
          {deriveTitleLabel(course.title, 60)}
        </h1>
        <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
          by <span className="text-slate-600 dark:text-slate-300">{course.creator.displayName}</span>
          {course.contributors && course.contributors.length > 0 && (
            <> · {course.contributors.map((c) => c.displayName).join(', ')}</>
          )}
        </p>
      </div>

      {/* Progress */}
      {allItems.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
              {completedCount}/{allItems.length} topics
            </span>
            <span className={`font-mono font-bold ${percent >= 100 ? 'text-emerald-500' : 'text-cyan-500'}`}>
              {percent}%
            </span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-700 ${
                percent >= 100
                  ? 'bg-emerald-400'
                  : 'bg-gradient-to-r from-cyan-400 to-teal-400'
              }`}
              style={{ width: `${Math.max(percent, completedCount > 0 ? 3 : 0)}%` }}
            />
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search modules & topics"
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 font-mono text-xs text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-slate-200 dark:focus:ring-cyan-400/20"
        />
      </div>

      <button
        type="button"
        onClick={toggleExpandAll}
        className="mt-2 w-fit font-mono text-xs font-medium text-cyan-600 hover:underline dark:text-cyan-400"
      >
        {allOpen ? '▲ collapse all' : '▼ expand all'}
      </button>

      {/* Module nav */}
      <nav className="mt-3 flex-1 space-y-0.5">
        {course.modules.map((module, index) => {
          const items = query
            ? module.contentItems.filter((i) => i.title.toLowerCase().includes(query))
            : module.contentItems
          if (query && items.length === 0) return null
          const open = query ? true : openModuleIds.has(module.id)
          const doneCount = module.contentItems.filter((i) => completedIds.has(i.id)).length
          const allDone = doneCount === module.contentItems.length && module.contentItems.length > 0

          return (
            <div key={module.id}>
              <button
                type="button"
                onClick={() => toggleModule(module.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/5"
              >
                {open ? (
                  <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                )}
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {index + 1}. {deriveTitleLabel(module.title, 55)}
                </span>
                <span className={`shrink-0 font-mono text-[10px] ${allDone ? 'text-emerald-500' : 'text-slate-400'}`}>
                  {doneCount}/{module.contentItems.length}
                </span>
              </button>

              {open && (
                <div className="mb-1 ml-2 border-l border-slate-200 pb-0.5 pl-3 dark:border-white/[0.07]">
                  {items.map((item) => {
                    const Icon = iconForItem(item)
                    const done = completedIds.has(item.id)
                    const active = item.id === selectedId
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelect(item)}
                        className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                          active
                            ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-200'
                            : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/5'
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        ) : (
                          <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${active ? 'text-cyan-500' : 'text-slate-400 dark:text-slate-500'}`} />
                        )}
                        <span className="line-clamp-2 min-w-0 flex-1 leading-relaxed">
                          {deriveTitleLabel(item.title, 70)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>
    </aside>
  )
}

// ---------------------------------------------------------------------------
// Submission panel
// ---------------------------------------------------------------------------
const isLinkType = (type: string) => type === 'link' || type === 'gitlab_url'

/**
 * Submit / resubmit work for one topic. Used inline in the topic reader and on the
 * My Submissions page (`startEditing` opens the resubmit form straight away there).
 */
export function SubmissionPanel({
  token,
  contentItemId,
  allowedTypes,
  instructions,
  startEditing = false,
  onSaved,
}: {
  token: string
  contentItemId: string
  allowedTypes: string[]
  instructions: string | null
  startEditing?: boolean
  onSaved?: (submission: DashboardSubmission) => void
}) {
  const { user, noteSubmissionMade } = useAuth()
  const [existing, setExisting] = useState<DashboardSubmission | null>(null)
  const [loadingExisting, setLoadingExisting] = useState(true)
  const [selectedType, setSelectedType] = useState<string>(allowedTypes[0] ?? 'text')
  const [linkUrl, setLinkUrl] = useState('')
  const [textContent, setTextContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [showResubmit, setShowResubmit] = useState(startEditing)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoadingExisting(true)
    listSubmissions(token, { contentItemId, userId: user.id, pageSize: 1 })
      .then((res) => {
        if (!cancelled) {
          setExisting(res.data[0] ?? null)
          const mine = res.data[0]
          if (mine) {
            const sameKind = allowedTypes.find((t) => t === mine.submissionType)
              ?? (isLinkType(mine.submissionType) ? allowedTypes.find(isLinkType) : undefined)
            setSelectedType(sameKind ?? allowedTypes[0] ?? 'text')
            setLinkUrl(submissionLink(mine) ?? '')
            setTextContent(mine.textContent ?? '')
          }
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingExisting(false) })
    return () => { cancelled = true }
  }, [contentItemId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setSubmitError(null)
    try {
      let result: DashboardSubmission
      const payload = {
        submissionType: selectedType as SubmissionType,
        linkUrl: selectedType === 'link' ? linkUrl.trim() : undefined,
        gitlabUrl: selectedType === 'gitlab_url' ? linkUrl.trim() : undefined,
        textContent: selectedType === 'text' ? textContent.trim() : undefined,
      }
      if (existing && existing.status !== 'approved') {
        result = await resubmitSubmission(token, existing.id, payload)
      } else {
        result = await createSubmission(token, { contentItemId, ...payload })
      }
      setExisting(result)
      setShowResubmit(false)
      noteSubmissionMade()
      onSaved?.(result)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const linkInvalid = isLinkType(selectedType) && !!linkUrl.trim() && !isHttpUrl(linkUrl)
  const canSubmit = isLinkType(selectedType)
    ? isHttpUrl(linkUrl)
    : selectedType === 'text' ? !!textContent.trim() : false
  const existingLink = existing ? submissionLink(existing) : null

  function statusBadge(status: string) {
    if (status === 'submitted') return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-600 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
        <Clock className="h-3 w-3" /> pending
      </span>
    )
    if (status === 'approved') return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> approved
      </span>
    )
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
        <XCircle className="h-3 w-3" /> rejected
      </span>
    )
  }

  const showForm = !existing || (existing.status !== 'approved' && showResubmit)

  return (
    <div className="mt-8 overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
      {/* Header bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-white/10 dark:bg-white/[0.03]">
        <ClipboardList className="h-4 w-4 text-cyan-500 dark:text-cyan-400" />
        <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
          $ submit --lab
        </span>
      </div>

      <div className="space-y-4 bg-white p-5 dark:bg-transparent">
        {instructions && (
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{instructions}</p>
        )}

        {loadingExisting ? (
          <div className="flex items-center gap-2 py-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking submission status…
          </div>
        ) : (
          <>
            {existing && !showResubmit && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] text-slate-400">
                      submitted {new Date(existing.submittedAt).toLocaleDateString()} · {SUBMISSION_TYPE_LABELS[existing.submissionType] ?? existing.submissionType}
                    </p>
                    {isLinkType(existing.submissionType) && existingLink && (
                      <a href={existingLink} target="_blank" rel="noopener noreferrer"
                        className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-sm font-medium text-cyan-600 hover:underline dark:text-cyan-300">
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        {existingLink}
                      </a>
                    )}
                    {existing.submissionType === 'text' && existing.textContent && (
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-300">
                        {existing.textContent}
                      </p>
                    )}
                  </div>
                  {statusBadge(existing.status)}
                </div>
                {existing.reviewerNotes && (
                  <div className="rounded border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <p className="mb-1 font-mono text-[10px] font-semibold uppercase text-slate-400">reviewer note</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{existing.reviewerNotes}</p>
                  </div>
                )}
                {existing.status !== 'approved' && (
                  <button type="button" onClick={() => setShowResubmit(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-medium text-slate-600 hover:border-cyan-300 hover:text-cyan-700 dark:border-white/10 dark:bg-transparent dark:text-slate-300 dark:hover:border-cyan-500/40 dark:hover:text-cyan-300">
                    <RefreshCw className="h-3 w-3" /> resubmit
                  </button>
                )}
              </div>
            )}

            {showForm && (
              <form onSubmit={handleSubmit} className="space-y-4">
                {allowedTypes.length > 1 && (
                  <div className="flex gap-2">
                    {allowedTypes.map((t) => (
                      <button key={t} type="button" onClick={() => setSelectedType(t)}
                        className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                          selectedType === t
                            ? 'border-cyan-400 bg-cyan-50 text-cyan-700 dark:border-cyan-500/50 dark:bg-cyan-500/10 dark:text-cyan-300'
                            : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 dark:border-white/10 dark:bg-transparent dark:text-slate-400'
                        }`}>
                        {SUBMISSION_TYPE_LABELS[t] ?? t}
                      </button>
                    ))}
                  </div>
                )}

                {isLinkType(selectedType) && (
                  <div>
                    <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {selectedType === 'gitlab_url' ? 'gitlab url' : 'link to your work'}
                    </label>
                    <input type="url" required value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder={selectedType === 'gitlab_url' ? 'https://gitlab.com/…' : 'https://github.com/you/repo'}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100" />
                    <p className={`mt-1 font-mono text-[11px] ${linkInvalid ? 'text-red-500' : 'text-slate-400'}`}>
                      {linkInvalid ? '✗ must start with https://' : '✓ a public repo, PDF, or shared doc works'}
                    </p>
                  </div>
                )}

                {selectedType === 'text' && (
                  <div>
                    <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-400">your answer</label>
                    <textarea required rows={5} value={textContent} onChange={(e) => setTextContent(e.target.value)}
                      placeholder="Write your response here…"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100" />
                  </div>
                )}

                {selectedType === 'file_upload' && (
                  <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-white/10">
                    <p className="font-mono text-sm text-slate-400">file_upload coming soon</p>
                    <p className="mt-1 text-xs text-slate-400">Use a link or text submission for now.</p>
                  </div>
                )}

                {submitError && (
                  <p className="flex items-center gap-1.5 font-mono text-xs text-red-500">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {submitError}
                  </p>
                )}

                <div className="flex items-center gap-3">
                  <button type="submit" disabled={submitting || !canSubmit || selectedType === 'file_upload'}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-2 font-mono text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50">
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {submitting ? 'submitting…' : existing ? '$ resubmit' : '$ submit'}
                  </button>
                  {showResubmit && (
                    <button type="button" onClick={() => setShowResubmit(false)}
                      className="font-mono text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                      cancel
                    </button>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// TopicReader
// ---------------------------------------------------------------------------
export function TopicReader({
  token,
  item,
  moduleTitle,
  courseTitle,
  courseDifficulty,
  completed,
  detail,
  loadingDetail,
  detailError,
  marking,
  markErrorMessage,
  hasPrev,
  hasNext,
  onToggleComplete,
  onPrev,
  onContinue,
}: {
  token: string
  item: CourseDetailContentItem
  moduleTitle: string
  courseTitle?: string
  courseDifficulty?: string
  completed: boolean
  detail: ContentItemDetail | null
  loadingDetail: boolean
  detailError: string | null
  marking: boolean
  markErrorMessage: string | null
  hasPrev?: boolean
  hasNext?: boolean
  onToggleComplete: () => void
  onPrev?: () => void
  onContinue?: () => void
}) {
  const keyIdeas = detail ? parseKeyIdeas(detail.keyIdeas) : []
  const topicAtAGlance = detail ? parseTopicAtAGlance(detail.topicAtAGlance) : null
  const hasBothTabs = !!(topicAtAGlance?.refresher && topicAtAGlance?.analogy)

  const videoResources: ContentItemDetail['resources'] = []
  const linkResources: ContentItemDetail['resources'] = []
  if (detail) {
    for (const r of detail.resources) {
      if (r.resourceType === 'video' && toYouTubeEmbed(r.url)) videoResources.push(r)
      else linkResources.push(r)
    }
  }

  const contentTypeLabel = CONTENT_TYPE_LABEL[item.contentType] ?? item.contentType
  const diffStyle = DIFFICULTY_STYLES[courseDifficulty ?? '']

  return (
    <article className="pb-20">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="mb-8">
        {/* Breadcrumb path */}
        {(courseTitle || moduleTitle) && (
          <p className="mb-3 flex items-center gap-1 font-mono text-xs text-slate-400 dark:text-slate-500">
            {courseTitle && <span className="text-slate-500 dark:text-slate-400">~/{deriveTitleLabel(courseTitle, 28)}</span>}
            {courseTitle && moduleTitle && <span className="mx-0.5 text-slate-300 dark:text-slate-600">/</span>}
            {moduleTitle && (
              <span className="text-slate-600 dark:text-slate-300">{deriveTitleLabel(moduleTitle, 45)}</span>
            )}
          </p>
        )}

        <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          {deriveTitleLabel(item.title, 120)}
        </h1>

        {detail?.summary && (
          <p className="mt-3 text-base leading-relaxed text-slate-500 dark:text-slate-400">
            {detail.summary}
          </p>
        )}

        {/* Meta chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {item.durationMinutes != null && (
            <MetaChip icon={Clock}>{item.durationMinutes}m</MetaChip>
          )}
          {courseDifficulty && diffStyle && (
            <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs font-semibold capitalize ${diffStyle.badge}`}>
              {courseDifficulty}
            </span>
          )}
          <MetaChip icon={Terminal}>{contentTypeLabel}</MetaChip>
          {completed && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-xs font-semibold text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> completed
            </span>
          )}
        </div>

        <div className="mt-6 h-px bg-gradient-to-r from-cyan-200 via-slate-200 to-transparent dark:from-cyan-500/20 dark:via-white/5 dark:to-transparent" />
      </div>

      {/* ── BY THE END ─────────────────────────────────────────────────── */}
      {keyIdeas.length > 0 && (
        <section className="mb-10">
          <SectionLabel>// objectives</SectionLabel>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            What you&apos;ll walk away knowing
          </h2>
          <div className="mt-5">
            {keyIdeas.map((idea, i) => (
              <PipelineStep key={i} index={i} total={keyIdeas.length} text={idea} />
            ))}
          </div>
        </section>
      )}

      {/* ── Main content ───────────────────────────────────────────────── */}
      {loadingDetail && (
        <p className="flex items-center gap-2 py-8 font-mono text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-500" /> loading…
        </p>
      )}
      {detailError && (
        <p className="mb-8 flex items-start gap-2 text-sm text-red-500">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {detailError}
        </p>
      )}
      {detail && (
        <div className="mb-10">
          <ContentItemViewer item={detail} />
        </div>
      )}

      {/* ── PAUSE AND RECALL ───────────────────────────────────────────── */}
      {topicAtAGlance && (
        <section className="mb-10">
          <div className="mb-5 flex items-center gap-3">
            <SectionLabel>// tl;dr</SectionLabel>
            <div className="h-px flex-1 bg-gradient-to-r from-slate-200 to-transparent dark:from-white/10" />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0d1117]">
            {/* Terminal chrome */}
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </div>
              <span className="ml-2 font-mono text-[11px] text-slate-400 dark:text-slate-500">~ quick-take</span>
            </div>

            {/* Side-by-side content */}
            <div className={`grid ${hasBothTabs ? 'grid-cols-2 divide-x divide-slate-100 dark:divide-white/[0.06]' : 'grid-cols-1'}`}>
              {topicAtAGlance.refresher && (
                <div className="p-5">
                  <div className="mb-3 h-0.5 w-8 rounded-full bg-gradient-to-r from-cyan-500 to-teal-400" />
                  <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">{topicAtAGlance.refresher}</p>
                </div>
              )}
              {topicAtAGlance.analogy && (
                <div className="p-5">
                  <div className="mb-3 h-0.5 w-8 rounded-full bg-gradient-to-r from-amber-400 to-orange-400" />
                  <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">{topicAtAGlance.analogy}</p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Submission ─────────────────────────────────────────────────── */}
      {detail?.requiresSubmission && (
        <SubmissionPanel
          token={token}
          contentItemId={item.id}
          allowedTypes={detail.allowedSubmissionTypes ?? ['text']}
          instructions={detail.submissionInstructions}
        />
      )}

      {/* ── WATCH AND APPLY ────────────────────────────────────────────── */}
      {videoResources.length > 0 && (
        <section className="mb-10 mt-10">
          <SectionLabel>// watch</SectionLabel>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            See it in action
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
            {videoResources.map((r) => {
              const embedSrc = toYouTubeEmbed(r.url)!
              return (
                <div key={r.id}>
                  <EmbedFrame src={embedSrc} title={stripMarkdown(r.title)} aspect="video"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen />
                  <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                    {stripMarkdown(r.title)}
                  </p>
                  {(r.author || r.durationMinutes) && (
                    <p className="mt-0.5 font-mono text-xs text-slate-400">
                      {[r.author, r.durationMinutes ? `${r.durationMinutes}m` : null].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ── KEEP LEARNING ──────────────────────────────────────────────── */}
      {linkResources.length > 0 && (
        <section className="mb-10">
          <SectionLabel>// resources</SectionLabel>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            Go deeper
          </h2>
          <div className="mt-5 space-y-2">
            {linkResources.map((r) => {
              const cfg = RESOURCE_TYPE_CONFIG[r.resourceType]
              const IconComponent = cfg?.icon ?? Link2
              const accentClass = cfg?.accent ?? 'border-l-slate-400'
              const typeLabel = cfg?.label ?? r.resourceType
              return (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`group flex items-center gap-4 rounded-lg border border-l-4 border-slate-200 bg-white px-4 py-3.5 transition-all hover:border-slate-300 hover:shadow-sm dark:border-white/[0.07] dark:bg-white/[0.02] dark:hover:border-white/10 dark:hover:bg-white/[0.04] ${accentClass}`}
                >
                  <IconComponent className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:group-hover:text-slate-200" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                      {stripMarkdown(r.title)}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {[typeLabel, r.sourceLabel].filter(Boolean).join(' · ')}
                      {r.durationMinutes ? ` · ${r.durationMinutes}m` : ''}
                    </p>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 dark:text-slate-600" />
                </a>
              )
            })}
          </div>
        </section>
      )}

      {/* ── Bottom navigation ──────────────────────────────────────────── */}
      <div className="mt-10 border-t border-slate-200 pt-6 dark:border-white/[0.07]">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-5 py-2.5 font-mono text-sm font-medium text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/10 dark:text-slate-400 dark:hover:border-white/15 dark:hover:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            prev
          </button>

          <button
            type="button"
            onClick={onContinue}
            disabled={marking || (!hasNext && completed)}
            className={`inline-flex items-center gap-2 rounded-lg px-6 py-2.5 font-mono text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
              !hasNext && completed
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'bg-gradient-to-r from-cyan-500 to-teal-500 text-white shadow-sm shadow-cyan-500/20 hover:from-cyan-600 hover:to-teal-600 hover:shadow-cyan-500/30'
            }`}
          >
            {marking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : !hasNext && completed ? (
              <><CheckCircle2 className="h-4 w-4" /> all done</>
            ) : !hasNext ? (
              <><Zap className="h-4 w-4" /> mark complete</>
            ) : (
              <>continue <ArrowRight className="h-4 w-4" /></>
            )}
          </button>
        </div>

        {markErrorMessage && (
          <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-red-500">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {markErrorMessage}
          </p>
        )}

        {completed && (
          <div className="mt-3">
            <button
              type="button"
              onClick={onToggleComplete}
              disabled={marking}
              className="font-mono text-[11px] text-slate-400 transition-colors hover:text-slate-600 disabled:opacity-50 dark:text-slate-500 dark:hover:text-slate-300"
            >
              <RotateCcw className="mr-1 inline h-3 w-3" />
              mark as incomplete
            </button>
          </div>
        )}
      </div>
    </article>
  )
}

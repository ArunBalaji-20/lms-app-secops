'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileDown,
  FileText,
  ListTree,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useAppConfig } from '@/lib/app-config'
import {
  commitCurriculum,
  listTracks,
  parseCurriculum,
  type CommitResult,
  type CurriculumParseResult,
  type Track,
} from '@/lib/api'
import { assessParseQuality } from '@/lib/importQuality'
import { formatBytes } from '@/lib/format'
import ProtectedRoute from '@/components/ProtectedRoute'
import AppShell from '@/components/AppShell'
import ConfirmDialog from '@/components/ConfirmDialog'
import Stepper from '@/components/import/Stepper'
import FileDropzone from '@/components/import/FileDropzone'
import ParseQualityCard from '@/components/import/ParseQualityCard'
import CurriculumPreview from '@/components/import/CurriculumPreview'
import LearnerCoursePreview from '@/components/import/LearnerCoursePreview'
import type { PreviewCourse } from '@/components/import/CurriculumPreview'


/** Served from public/templates — swap the file to change what users get. */
const TEMPLATE_URL = '/templates/course-template.md'

const STEPS = [
  { id: 1, label: 'Upload file' },
  { id: 2, label: 'Review & score' },
  { id: 3, label: 'Create course' },
]

export default function ImportCoursePage() {
  // Matches the API's authorize('orchestrator', 'manager', 'admin') on /api/import/*.
  return (
    <ProtectedRoute roles={['orchestrator', 'manager', 'admin']}>
      <ImportCourseContent />
    </ProtectedRoute>
  )
}

function ImportCourseContent() {
  const { token } = useAuth()
  const apiDocsUrl = useAppConfig()?.apiDocsUrl

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [file, setFile] = useState<File | null>(null)

  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [parseResult, setParseResult] = useState<CurriculumParseResult | null>(null)
  const [previewMode, setPreviewMode] = useState<'learner' | 'structure'>('learner')

  const [isPublished, setIsPublished] = useState(false)
  const [trackId, setTrackId] = useState('')
  const [confirmCommit, setConfirmCommit] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitError, setCommitError] = useState<string | null>(null)
  const [commitResult, setCommitResult] = useState<CommitResult | null>(null)

  const [tracks, setTracks] = useState<Track[] | null>(null)
  const [tracksError, setTracksError] = useState<string | null>(null)

  const quality = useMemo(
    () => (parseResult ? assessParseQuality(parseResult) : null),
    [parseResult],
  )

  useEffect(() => {
    if (!token) return
    let cancelled = false
    listTracks(token)
      .then((result) => {
        if (cancelled) return
        setTracks(result)
        if (result.length === 1) setTrackId(result[0].id)
      })
      .catch((err) => {
        if (!cancelled) setTracksError(err instanceof Error ? err.message : 'Could not load tracks.')
      })
    return () => {
      cancelled = true
    }
  }, [token])

  if (!token) return null

  function resetAll() {
    setStep(1)
    setFile(null)
    setParsing(false)
    setParseError(null)
    setParseResult(null)
    setPreviewMode('learner')
    setIsPublished(false)
    setTrackId(tracks?.length === 1 ? tracks[0].id : '')
    setCommitting(false)
    setCommitError(null)
    setCommitResult(null)
  }

  async function handleSelect(picked: File) {
    setFile(picked)
    setParseError(null)
    setParseResult(null)
    setParsing(true)
    try {
      const result = await parseCurriculum(token!, picked)
      setParseResult(result)
      setStep(2)
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not parse that file.')
    } finally {
      setParsing(false)
    }
  }

  async function handleCommit() {
    if (!file) return
    setCommitError(null)
    setCommitting(true)
    try {
      const result = await commitCurriculum(token!, file, isPublished, trackId)
      setCommitResult(result)
      setStep(3)
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : 'Could not create the course.')
    } finally {
      setCommitting(false)
    }
  }

  const committedAsPreview: PreviewCourse | null = commitResult
    ? {
        title: commitResult.course.title,
        slug: commitResult.course.slug,
        description: commitResult.course.description,
        difficulty: commitResult.course.difficulty,
        estimatedHours: commitResult.course.estimatedHours,
        modules: commitResult.course.modules.map((m) => ({
          title: m.title,
          description: m.description,
          contentItems: m.contentItems.map((ci) => ({
            title: ci.title,
            contentType: ci.contentType,
            body: ci.body,
            isRequired: ci.isRequired,
            resources: ci.resources,
          })),
        })),
      }
    : null

  const moduleCount = parseResult?.course.modules.length ?? 0
  const contentItemCount = parseResult?.course.modules.reduce((n, m) => n + m.contentItems.length, 0) ?? 0

  return (
    <AppShell size="wide">
      <ConfirmDialog
        open={confirmCommit}
        title="Create course from file?"
        message={`This will write ${moduleCount} module${moduleCount !== 1 ? 's' : ''} and ${contentItemCount} content item${contentItemCount !== 1 ? 's' : ''} to the database${isPublished ? ' and publish immediately' : ' as a draft'}. This cannot be automatically undone.`}
        confirmLabel="Create course"
        tone="brand"
        onConfirm={() => { setConfirmCommit(false); handleCommit() }}
        onCancel={() => setConfirmCommit(false)}
      />

      <header>
        <Link
          href="/courses/create"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Course Studio
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Create a course from a file
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Upload a curriculum <span className="font-medium text-slate-700 dark:text-slate-300">Markdown</span> or{' '}
          <span className="font-medium text-slate-700 dark:text-slate-300">PDF</span>. We parse it into the Course → Module →
          Content Item → Resource shape, score how cleanly it mapped, and only write to the
          database when you confirm.
        </p>
      </header>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white/70 px-5 py-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
        <Stepper steps={STEPS} current={step} />
      </div>

      {/* ---------- Step 1: upload ---------- */}
      {step === 1 && (
        <section className="mt-6">
          {/* Offered before the dropzone: starting from the template is the
              supported path, so it has to be seen before a file is picked. */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/[0.04] p-4 dark:border-cyan-400/40 dark:bg-cyan-500/[0.08]">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600">
                <FileDown className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Start from the course template
                </p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                  Download it, fill in your content, and upload it back. Keeping the
                  template&apos;s structure is what lets every course import consistently.
                </p>
              </div>
            </div>
            <a
              href={TEMPLATE_URL}
              download
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
            >
              <Download className="h-4 w-4" />
              Download template
            </a>
          </div>

          <FileDropzone onSelect={handleSelect} disabled={parsing} />

          {parsing && (
            <p className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Parsing {file?.name}…
            </p>
          )}

          {parseError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          <div className="mt-6 rounded-xl border border-slate-200 bg-white/70 p-5 text-sm text-slate-600 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
            <p className="font-medium text-slate-800 dark:text-slate-200">What the file should look like</p>
            <p className="mt-2">
              A <span className="font-medium">#&nbsp;Title</span>, a short intro paragraph, then a
              table with <span className="font-mono text-xs">Module</span>,{' '}
              <span className="font-mono text-xs">Topic</span>,{' '}
              <span className="font-mono text-xs">Description</span>,{' '}
              <span className="font-mono text-xs">Key Ideas</span>,{' '}
              <span className="font-mono text-xs">TL;DR</span>,{' '}
              <span className="font-mono text-xs">Submission</span>,{' '}
              <span className="font-mono text-xs">References</span> and{' '}
              <span className="font-mono text-xs">Video links</span> columns. Each non-blank{' '}
              <span className="font-mono text-xs">Module</span> cell starts a new section; each{' '}
              <span className="font-mono text-xs">Topic</span> row becomes a content item. The
              downloaded template matches this layout exactly.
            </p>
          </div>
        </section>
      )}

      {/* ---------- Step 2: review ---------- */}
      {step === 2 && parseResult && quality && (
        <section className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.03]">
              <FileText className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              <span className="font-medium text-slate-800 dark:text-slate-200">{parseResult.fileName}</span>
              {file && <span className="text-xs text-slate-500">{formatBytes(file.size)}</span>}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500 dark:bg-white/5 dark:text-slate-400">
                {parseResult.sourceFormat}
              </span>
            </span>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
              Choose a different file
            </button>
          </div>

          <ParseQualityCard
            quality={quality}
            sourceFormat={parseResult.sourceFormat}
            warnings={parseResult.warnings}
          />

          <div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Preview</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  This is exactly what will be created. Nothing has been saved yet.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-white/[0.03]">
                {([
                  { id: 'learner', label: 'Learner view', icon: Eye },
                  { id: 'structure', label: 'Structure', icon: ListTree },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPreviewMode(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      previewMode === id
                        ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-200'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4">
              {previewMode === 'learner' ? (
                <LearnerCoursePreview course={parseResult.course} />
              ) : (
                <CurriculumPreview course={parseResult.course} />
              )}
            </div>
          </div>

          {/* commit bar */}
          <div className="rounded-xl border sm:sticky sm:bottom-4 border-slate-200 bg-white p-4 shadow-lg shadow-slate-200/60 dark:border-white/10 dark:bg-[#0b1020] dark:shadow-2xl dark:shadow-black/50">
            {commitError && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{commitError}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <span className="font-medium">
                  Track <span className="text-red-500">*</span>
                </span>
                {tracks === null && !tracksError && (
                  <span className="flex items-center gap-1.5 text-xs text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading tracks…
                  </span>
                )}
                {tracksError && (
                  <span className="text-xs text-red-600 dark:text-red-400">{tracksError}</span>
                )}
                {tracks !== null && tracks.length === 0 && (
                  <span className="text-xs text-amber-600 dark:text-amber-400">
                    No tracks exist yet — ask an admin to create one first.
                  </span>
                )}
                {tracks !== null && tracks.length > 0 && (
                  <select
                    required
                    value={trackId}
                    onChange={(e) => setTrackId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  >
                    <option value="" disabled>
                      Select a track…
                    </option>
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id} className="text-slate-900 dark:text-white">
                        {t.title}
                      </option>
                    ))}
                  </select>
                )}
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/20 dark:bg-white/5"
                />
                Publish immediately
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  (otherwise it&apos;s created as a draft)
                </span>
              </label>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={committing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCommit(true)}
                  disabled={committing || quality.moduleCount === 0 || !trackId}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(99,102,241,0.5)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {committing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {committing ? 'Creating…' : 'Create course'}
                </button>
              </div>
            </div>
            {quality.moduleCount === 0 && (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                Nothing to create — no modules were parsed from this file.
              </p>
            )}
            {quality.moduleCount > 0 && !trackId && tracks !== null && tracks.length > 0 && (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                Pick a track before creating the course — every course must belong to one.
              </p>
            )}
          </div>
        </section>
      )}

      {/* ---------- Step 3: done ---------- */}
      {step === 3 && commitResult && committedAsPreview && (
        <section className="mt-6 space-y-6">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-200">Course created</h2>
                  <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-semibold text-white">
                    201 Created
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      commitResult.course.isPublished
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {commitResult.course.isPublished ? 'Published' : 'Draft'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-100/80">
                  <span className="font-medium">{commitResult.course.title}</span> and its{' '}
                  {commitResult.course.modules.length} module
                  {commitResult.course.modules.length === 1 ? '' : 's'} were written via{' '}
                  <span className="font-mono text-xs">POST /api/import/commit</span>.
                </p>
                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-emerald-900 sm:grid-cols-[5rem_1fr] dark:text-emerald-100/90">
                  <dt className="text-emerald-700 dark:text-emerald-400/80">Course ID</dt>
                  <dd className="font-mono">{commitResult.course.id}</dd>
                  <dt className="text-emerald-700 dark:text-emerald-400/80">Slug</dt>
                  <dd className="font-mono">{commitResult.course.slug}</dd>
                </dl>
              </div>
            </div>

            {commitResult.warnings.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/20 dark:bg-amber-500/10">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Committed with warnings
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-800/90 dark:text-amber-300/80">
                  {commitResult.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(99,102,241,0.5)] transition-opacity hover:opacity-90"
              >
                <RotateCcw className="h-4 w-4" />
                Import another course
              </button>
              <Link
                href={`/courses/${commitResult.course.slug}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/5"
              >
                <Eye className="h-4 w-4" />
                Open course
              </Link>
              {apiDocsUrl && (
                <a
                  href={`${apiDocsUrl}#/Courses/get_api_courses__slug_`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/5"
                >
                  Verify in Swagger
                </a>
              )}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">What was created</h2>
            <div className="mt-4">
              <CurriculumPreview course={committedAsPreview} />
            </div>
          </div>
        </section>
      )}
    </AppShell>
  )
}

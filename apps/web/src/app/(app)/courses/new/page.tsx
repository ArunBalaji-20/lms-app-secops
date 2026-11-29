'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  PenSquare,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { createCourse, exportCourseMarkdown, listTracks, publishCourse, type CreatedCourse, type Track } from '@/lib/api'
import { downloadTextFile } from '@/lib/format'
import ProtectedRoute from '@/components/ProtectedRoute'
import AppShell from '@/components/AppShell'
import Stepper from '@/components/import/Stepper'
import CurriculumPreview from '@/components/import/CurriculumPreview'
import type { PreviewCourse } from '@/components/import/CurriculumPreview'
import CourseBuilder, { type BuilderModule } from '@/components/courses/CourseBuilder'

const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const

const STEPS = [
  { id: 1, label: 'Course details' },
  { id: 2, label: 'Add modules & topics' },
  { id: 3, label: 'Done' },
]

export default function NewCoursePage() {
  return (
    <ProtectedRoute roles={['orchestrator', 'manager', 'admin']}>
      <NewCourseContent />
    </ProtectedRoute>
  )
}

function NewCourseContent() {
  const { token } = useAuth()

  const [step, setStep] = useState<1 | 2 | 3>(1)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>('beginner')
  const [estimatedHours, setEstimatedHours] = useState('')
  const [trackId, setTrackId] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [tracks, setTracks] = useState<Track[] | null>(null)
  const [tracksError, setTracksError] = useState<string | null>(null)

  const [course, setCourse] = useState<CreatedCourse | null>(null)
  const [modules, setModules] = useState<BuilderModule[]>([])

  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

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
    setTitle('')
    setDescription('')
    setDifficulty('beginner')
    setEstimatedHours('')
    setTrackId('')
    setPublishing(false)
    setPublishError(null)
    setCreating(false)
    setCreateError(null)
    setCourse(null)
    setModules([])
    setExporting(false)
    setExportError(null)
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !trackId) return
    setCreating(true)
    setCreateError(null)
    try {
      const created = await createCourse(token!, {
        title,
        description: description.trim() || undefined,
        difficulty,
        estimatedHours: estimatedHours ? Number(estimatedHours) : undefined,
        trackId,
      })
      setCourse(created)
      setStep(2)
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create the course.')
    } finally {
      setCreating(false)
    }
  }

  async function handlePublish() {
    if (!course) return
    setPublishing(true)
    setPublishError(null)
    try {
      const res = await publishCourse(token!, course.id, true)
      setCourse((prev) => (prev ? { ...prev, isPublished: res.course.isPublished } : prev))
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Could not publish the course.')
    } finally {
      setPublishing(false)
    }
  }

  async function handleExport() {
    if (!course) return
    setExporting(true)
    setExportError(null)
    try {
      const { filename, content } = await exportCourseMarkdown(token!, course.slug)
      downloadTextFile(filename, content, 'text/markdown')
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not export this course.')
    } finally {
      setExporting(false)
    }
  }

  const previewCourse: PreviewCourse | null = course
    ? {
        title: course.title,
        slug: course.slug,
        description: course.description,
        difficulty: course.difficulty,
        estimatedHours: course.estimatedHours,
        tags: course.tags,
        modules: modules.map((m) => ({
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

  return (
    <AppShell size="wide">
      <header>
        <Link
          href="/courses/create"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Course Studio
        </Link>
        <h1 className="mt-3 flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          <PenSquare className="h-6 w-6 text-cyan-600" />
          Create a course manually
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Build a course field by field instead of uploading a file — set the course details,
          then add modules, content items and resource links one at a time.
        </p>
      </header>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-white/[0.03]">
        <Stepper steps={STEPS} current={step} />
      </div>

      {/* ---------- Step 1: course details ---------- */}
      {step === 1 && (
        <section className="mt-6 max-w-xl">
          <form onSubmit={handleCreateCourse} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]">
            <div>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Intro to Kubernetes"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Optional — shown on the course detail page"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Track <span className="text-red-500">*</span>
              </label>
              {tracksError ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {tracksError}
                </p>
              ) : tracks === null ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading tracks…
                </p>
              ) : tracks.length === 0 ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  No tracks exist yet — ask an admin to create one before you can create a course.
                </p>
              ) : (
                <select
                  required
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
                >
                  <option value="" disabled>
                    Choose a track…
                  </option>
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
              <p className="mt-1 text-xs text-slate-400">Every course belongs to a track — this is how learners browse and enroll.</p>
            </div>

            <div className="flex flex-wrap gap-4">
              <div>
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as (typeof DIFFICULTIES)[number])}
                  className="mt-1 block rounded-md border border-slate-300 px-3 py-2 text-sm capitalize focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Estimated hours</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 block w-32 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
              </div>
            </div>

            <p className="text-xs text-slate-400">
              The course is created as a draft so you can add its modules and topics next — a published course is
              read-only. You&apos;ll publish it on the last step.
            </p>

            {createError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !title.trim() || !trackId}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {creating ? 'Creating…' : 'Create course & continue'}
            </button>
          </form>
        </section>
      )}

      {/* ---------- Step 2: build modules ---------- */}
      {step === 2 && course && (
        <section className="mt-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">{course.title}</span> was created as a
              draft. Add modules and topics below — each topic has the same fields as a row of the course template
              (Topic, Description, Key Ideas, TL;DR, Submission, References, Video links). Everything is saved as you go.
            </p>
          </div>

          <CourseBuilder token={token} courseId={course.id} modules={modules} onModulesChange={setModules} />

          <div className="sticky bottom-4 flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-lg shadow-slate-200/60 dark:border-white/10 dark:bg-[#0b1020] dark:shadow-black/40">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
            >
              <Sparkles className="h-4 w-4" />
              Finish
            </button>
          </div>
        </section>
      )}

      {/* ---------- Step 3: done ---------- */}
      {step === 3 && course && previewCourse && (
        <section className="mt-6 space-y-6">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 dark:border-emerald-500/20 dark:bg-emerald-500/10">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-200">Course ready</h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      course.isPublished ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-100/80' : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {course.isPublished ? 'Published' : 'Draft'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-100/80">
                  <span className="font-medium">{course.title}</span> now has {modules.length} module
                  {modules.length === 1 ? '' : 's'}.
                </p>
              </div>
            </div>

            {exportError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{exportError}</span>
              </div>
            )}

            {publishError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{publishError}</span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {!course.isPublished && (
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={publishing || modules.length === 0}
                  title={modules.length === 0 ? 'Add at least one module first' : 'Make the course visible to learners'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {publishing ? 'Publishing…' : 'Publish now'}
                </button>
              )}
              <Link
                href="/courses"
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
              >
                View in Courses
              </Link>
              <button
                type="button"
                onClick={handleExport}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/5"
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {exporting ? 'Exporting…' : 'Export as Markdown'}
              </button>
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/5"
              >
                <RotateCcw className="h-4 w-4" />
                Create another
              </button>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">What you built</h2>
            <div className="mt-4">
              <CurriculumPreview course={previewCourse} />
            </div>
          </div>
        </section>
      )}
    </AppShell>
  )
}

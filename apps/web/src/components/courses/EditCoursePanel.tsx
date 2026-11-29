'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Lock, Pencil, Route, X } from 'lucide-react'
import { listTracks, updateCourse, type CourseDetail, type Track, type UpdateCourseInput } from '@/lib/api'

const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const
type Difficulty = (typeof DIFFICULTIES)[number]

const asDifficulty = (value: string): Difficulty =>
  (DIFFICULTIES as readonly string[]).includes(value) ? (value as Difficulty) : 'beginner'

/**
 * Edits a course's details (title, description, track, difficulty, estimated
 * hours, tags) — everything `PATCH /api/courses/{id}` covers except `isPublished`,
 * which stays PublishPanel's job. Locked while the course is live: the app's
 * intended flow is unpublish → edit → re-publish, so what learners see stays
 * stable mid-edit. Shown next to PublishPanel, same gate (course editors only
 * — the server is the source of truth and returns 403 otherwise).
 */
export default function EditCoursePanel({
  token,
  course,
  onUpdated,
}: {
  token: string
  course: CourseDetail
  onUpdated: (patch: Pick<CourseDetail, 'title' | 'description' | 'trackId' | 'difficulty' | 'estimatedHours' | 'tags'>) => void
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(course.title)
  const [description, setDescription] = useState(course.description ?? '')
  // '' = no track. A course can end up here when a track owner removes it from their track.
  const [trackId, setTrackId] = useState(course.trackId ?? '')
  const [tracks, setTracks] = useState<Track[] | null>(null)
  const [difficulty, setDifficulty] = useState<Difficulty>(asDifficulty(course.difficulty))
  const [estimatedHours, setEstimatedHours] = useState(course.estimatedHours?.toString() ?? '')
  const [tags, setTags] = useState(course.tags.join(', '))

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const locked = course.isPublished

  function resetFromCourse() {
    setTitle(course.title)
    setDescription(course.description ?? '')
    setTrackId(course.trackId ?? '')
    setDifficulty(asDifficulty(course.difficulty))
    setEstimatedHours(course.estimatedHours?.toString() ?? '')
    setTags(course.tags.join(', '))
    setError(null)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (locked || !title.trim()) return
    setSaving(true)
    setError(null)
    try {
      const input: UpdateCourseInput = {
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        trackId: trackId || null,
        difficulty,
        estimatedHours: estimatedHours.trim() ? Number(estimatedHours) : null,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      }
      const updated = await updateCourse(token, course.id, input)
      onUpdated({
        title: updated.title,
        description: updated.description,
        trackId: updated.trackId,
        difficulty: updated.difficulty,
        estimatedHours: updated.estimatedHours,
        tags: updated.tags,
      })
      setSaved(true)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save these changes.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          resetFromCourse()
          setOpen(true)
          // Loaded on first open only — the track list rarely changes mid-edit.
          if (!tracks) listTracks(token).then(setTracks).catch(() => setTracks([]))
        }}
        className="mb-6 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
      >
        <Pencil className="h-3.5 w-3.5" />
        Edit details
        {saved && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
      </button>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-6 rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Pencil className="h-4 w-4 text-cyan-600" />
          Edit course details
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {locked && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          This course is live. Unpublish it above before editing — that keeps what learners see
          stable while you make changes.
        </p>
      )}

      <fieldset disabled={locked} className="mt-4 space-y-3 disabled:opacity-50">
        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Track</span>
          <select
            value={trackId}
            onChange={(e) => setTrackId(e.target.value)}
            disabled={!tracks}
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white dark:[color-scheme:dark]"
          >
            <option value="">{tracks ? 'No track' : 'Loading tracks…'}</option>
            {tracks?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
                {t.isPublished ? '' : ' (draft)'}
              </option>
            ))}
          </select>
          {!trackId && tracks && (
            <span className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
              <Route className="h-3 w-3" />
              Not in a track — hidden from everyone except its editors and enrolled learners. Pick one.
            </span>
          )}
        </label>

        <div className="flex flex-wrap gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Difficulty</span>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm capitalize focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Estimated hours</span>
            <input
              type="number"
              min={0}
              step="0.5"
              value={estimatedHours}
              onChange={(e) => setEstimatedHours(e.target.value)}
              placeholder="—"
              className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Tags</span>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="kubernetes, containers, orchestration"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
          <span className="mt-1 block text-[11px] text-slate-400">Comma-separated</span>
        </label>
      </fieldset>

      {error && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          type="submit"
          disabled={saving || locked || !title.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

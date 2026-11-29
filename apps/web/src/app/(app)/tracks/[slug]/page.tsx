'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Loader2, Pencil, Sparkles, Trash2, UserRound } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { deleteTrack, removeCourseFromTrack, type CourseSummary, type Track } from '@/lib/api'
import { loadTrackDetail, type TrackDetailData } from '@/lib/dashboard'
import AppShell from '@/components/AppShell'
import ConfirmDialog from '@/components/ConfirmDialog'
import CourseTile from '@/components/dashboard/CourseTile'
import CreateTrackDialog from '@/components/dashboard/CreateTrackDialog'
import { TRACK_ICONS, TRACK_TONES, trackThemeIndex } from '@/components/dashboard/trackTheme'

export default function TrackDetailPage() {
  const { token, user } = useAuth()
  const router = useRouter()
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug

  const [data, setData] = useState<TrackDetailData | null>(null)
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<CourseSummary | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)

  useEffect(() => {
    if (!token || !slug) return
    let cancelled = false
    setData(null)
    setError(null)

    loadTrackDetail(token, slug)
      .then((d) => {
        if (cancelled) return
        setData(d)
        setEnrolledIds(d.enrolledCourseIds)
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load this track.'))

    return () => {
      cancelled = true
    }
  }, [token, slug])

  if (!token) return null

  // Same rule as the API: the track's creator or an admin manages it.
  const canManage = !!data && !!user && (user.role === 'admin' || data.track.createdBy === user.id)
  const hasCourses = !!data && data.courses.length > 0

  function handleSaved(saved: Track) {
    setEditing(false)
    setData((prev) => (prev ? { ...prev, track: { ...prev.track, ...saved } } : prev))
    if (saved.slug !== slug) router.replace(`/tracks/${saved.slug}`)
  }

  async function handleDelete() {
    if (!token || !data) return
    setConfirmDelete(false)
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteTrack(token, data.track.id)
      router.push('/tracks')
    } catch (err) {
      // e.g. 409 when the track still has courses the viewer can't see (drafts).
      setDeleteError(err instanceof Error ? err.message : 'Could not delete this track.')
      setDeleting(false)
    }
  }

  async function handleRemoveCourse() {
    if (!token || !data || !removing) return
    const course = removing
    setRemoving(null)
    setRemoveError(null)
    try {
      await removeCourseFromTrack(token, data.track.id, course.id)
      setData((prev) => (prev ? { ...prev, courses: prev.courses.filter((c) => c.id !== course.id) } : prev))
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Could not remove the course from this track.')
    }
  }

  function handleEnrolled(courseId: string) {
    setEnrolledIds((prev) => new Set(prev).add(courseId))
    setData((prev) =>
      prev
        ? {
            ...prev,
            courses: prev.courses.map((c) =>
              c.id === courseId ? { ...c, _count: { ...c._count, enrollments: c._count.enrollments + 1 } } : c,
            ),
          }
        : prev,
    )
  }

  return (
    <AppShell size="wide">
      <header>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>
      </header>

      {error && (
        <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!error && !data && (
        <p className="mt-16 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading track…
        </p>
      )}

      {data && (
        <>
          {editing && (
            <CreateTrackDialog token={token} track={data.track} onClose={() => setEditing(false)} onCreated={handleSaved} />
          )}
          <ConfirmDialog
            open={!!removing}
            title="Remove from track"
            message={`Take "${removing?.title ?? ''}" off "${data.track.title}"? The course and its content stay as they are, but until its owner puts it in a track again only its owner, contributors, admins and already-enrolled learners can see it.`}
            confirmLabel="Remove from track"
            onConfirm={handleRemoveCourse}
            onCancel={() => setRemoving(null)}
          />
          <ConfirmDialog
            open={confirmDelete}
            title="Delete track"
            message={`Delete "${data.track.title}"? This can't be undone.`}
            confirmLabel="Delete track"
            onConfirm={handleDelete}
            onCancel={() => setConfirmDelete(false)}
          />

          <TrackHeader
            track={data.track}
            actions={
              canManage && (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    disabled={hasCourses || deleting}
                    title={hasCourses ? 'Move or remove this track’s courses before deleting it' : 'Delete track'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Delete
                  </button>
                </div>
              )
            }
          />

          {canManage && (hasCourses || deleteError) && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${deleteError ? 'text-red-500' : ''}`} />
              <span className={deleteError ? 'text-red-600 dark:text-red-400' : ''}>
                {deleteError ?? 'A track can only be deleted once it has no courses — use “Remove from track” on each course first.'}
              </span>
            </p>
          )}

          {removeError && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {removeError}
            </p>
          )}

          <section className="mt-6">
            {data.courses.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/50 py-16 text-center dark:border-white/15 dark:bg-white/[0.02]">
                <Sparkles className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No courses in this track yet</p>
                <p className="max-w-sm text-sm text-slate-500">Check back soon — courses are added here as they're published.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.courses.map((course) => (
                  <CourseTile
                    key={course.id}
                    token={token}
                    course={course}
                    enrolled={enrolledIds.has(course.id)}
                    onEnrolled={handleEnrolled}
                    onRemoveFromTrack={canManage ? () => setRemoving(course) : undefined}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  )
}

function TrackHeader({ track, actions }: { track: TrackDetailData['track']; actions?: React.ReactNode }) {
  const themeIndex = trackThemeIndex(track.id)
  const Icon = TRACK_ICONS[themeIndex]
  const tone = TRACK_TONES[themeIndex]

  return (
    <div className="relative mt-4 flex items-start gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-6 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
      <div className={`absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br ${tone} opacity-70 blur-2xl`} />
      <span className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${tone} ring-1 ring-black/5 dark:ring-white/10`}>
        <Icon className="h-7 w-7" />
      </span>
      <div className="relative min-w-0 flex-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {track.title}
        </h1>
        {track.description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{track.description}</p>}
        {track.creator && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
            <UserRound className="h-3.5 w-3.5" />
            Created by {track.creator.displayName}
          </p>
        )}
      </div>
      {actions && <div className="relative">{actions}</div>}
    </div>
  )
}

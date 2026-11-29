'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, Plus, Route } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import type { Track } from '@/lib/api'
import { loadTracksOverview, type TrackWithCourses } from '@/lib/dashboard'
import AppShell from '@/components/AppShell'
import TrackCard from '@/components/dashboard/TrackCard'
import CreateTrackDialog from '@/components/dashboard/CreateTrackDialog'

/**
 * Every track in the catalog (GET /api/tracks), for the sidebar's "Tracks"
 * entry. Each card opens /tracks/{slug}, where the track's courses are listed
 * and can be enrolled in. Browsable by every role — tracks aren't gated.
 *
 * Orchestrators, managers and admins also get "Create track" here (POST
 * /api/tracks); the creator is responsible for the track and manages it from
 * its detail page — editing and deleting stay restricted to the creator or an
 * admin, which the detail page enforces.
 */
export default function TracksPage() {
  const { token, user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tracks, setTracks] = useState<TrackWithCourses[]>([])
  const [creating, setCreating] = useState(false)

  const canCreate = user?.role === 'orchestrator' || user?.role === 'admin' || user?.role === 'manager'

  useEffect(() => {
    if (!token) return
    let cancelled = false

    loadTracksOverview(token)
      .then((data) => {
        if (cancelled) return
        setTracks(data.tracks)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load tracks.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  if (!token) return null

  /** A brand-new track has no courses yet, so it slots in without a refetch. */
  function handleCreated(track: Track) {
    setCreating(false)
    setTracks((prev) =>
      [...prev, { ...track, courses: [] }].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title),
      ),
    )
  }

  return (
    <AppShell size="wide">
      {creating && canCreate && (
        <CreateTrackDialog
          token={token}
          onClose={() => setCreating(false)}
          onCreated={handleCreated}
        />
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Route className="h-6 w-6 text-cyan-600" />
            Tracks
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Curated learning paths. Open a track to see its courses and enroll.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
          >
            <Plus className="h-4 w-4" />
            Create track
          </button>
        )}
      </header>

      <section className="mt-6">
        {loading && (
          <p className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading tracks…
          </p>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && tracks.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/50 py-16 text-center dark:border-white/15 dark:bg-white/[0.02]">
            <Route className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No tracks yet
            </p>
            <p className="max-w-sm text-sm text-slate-500">
              Learning tracks will show up here once they&apos;ve been created.
            </p>
          </div>
        )}

        {!loading && !error && tracks.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        )}
      </section>
    </AppShell>
  )
}

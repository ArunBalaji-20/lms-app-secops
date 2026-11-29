'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { loadTracksOverview, type TrackWithCourses } from '@/lib/dashboard'
import ChartCard from './ChartCard'
import TrackCard from './TrackCard'

export default function TracksSection({ token }: { token: string }) {
  const [tracks, setTracks] = useState<TrackWithCourses[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadTracksOverview(token)
      .then((d) => !cancelled && setTracks(d.tracks))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load tracks.'))
    return () => {
      cancelled = true
    }
  }, [token])

  if (error) {
    return (
      <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {error}
      </div>
    )
  }

  if (!tracks) {
    return (
      <p className="mt-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading tracks…
      </p>
    )
  }

  if (tracks.length === 0) return null

  return (
    <div className="mt-6">
      <ChartCard title="Explore tracks" subtitle="Curated learning paths — pick one to see and enroll in its courses">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => (
            <TrackCard key={track.id} track={track} />
          ))}
        </div>
      </ChartCard>
    </div>
  )
}

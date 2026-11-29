import type { ComponentType } from 'react'
import { CloudCog, Compass, GraduationCap, Rocket, ShieldCheck, Trophy } from 'lucide-react'

// Shared between the track grid and the track detail page so a given track
// always renders with the same icon/color, wherever it's shown.

export const TRACK_ICONS: ComponentType<{ className?: string }>[] = [
  GraduationCap,
  ShieldCheck,
  CloudCog,
  Rocket,
  Trophy,
  Compass,
]

export const TRACK_TONES = [
  'from-cyan-500/20 to-teal-500/5 text-cyan-700 dark:from-cyan-500/25 dark:text-cyan-300',
  'from-emerald-500/20 to-emerald-500/5 text-emerald-600 dark:from-emerald-500/30 dark:text-emerald-400',
  'from-amber-500/20 to-amber-500/5 text-amber-600 dark:from-amber-500/30 dark:text-amber-400',
  'from-violet-500/20 to-violet-500/5 text-violet-600 dark:from-violet-500/30 dark:text-violet-400',
  'from-rose-500/20 to-rose-500/5 text-rose-600 dark:from-rose-500/30 dark:text-rose-400',
  'from-sky-500/20 to-sky-500/5 text-sky-600 dark:from-sky-500/30 dark:text-sky-400',
]

export function trackThemeIndex(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return hash % TRACK_ICONS.length
}

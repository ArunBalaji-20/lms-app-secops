import { Layers } from 'lucide-react'

/** Gradient app mark + wordmark. `light` for dark surfaces, `dark` for light ones,
 *  `auto` follows the theme in CSS (no flash before the theme state hydrates). */
export default function Logo({ tone = 'light' }: { tone?: 'dark' | 'light' | 'auto' }) {
  const titleColor = { light: 'text-white', dark: 'text-slate-900', auto: 'text-slate-900 dark:text-white' }[tone]
  const subColor = { light: 'text-white/55', dark: 'text-slate-500', auto: 'text-slate-500 dark:text-white/55' }[tone]

  return (
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 via-teal-400 to-sky-400 text-white shadow-[0_0_18px_2px_rgba(6,182,212,0.35)]">
        <Layers className="h-5 w-5" strokeWidth={2.25} />
      </span>
      <span className="leading-tight">
        <span className={`block text-sm font-semibold ${titleColor}`}>Presidio Learn</span>
        <span className={`block text-xs ${subColor}`}>Empower. Learn. Grow.</span>
      </span>
    </div>
  )
}

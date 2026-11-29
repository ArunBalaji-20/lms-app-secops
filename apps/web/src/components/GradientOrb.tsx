import { Sparkles, type LucideIcon } from 'lucide-react'

/**
 * Decorative gradient-blob hero visual — an original CSS/SVG composition (not
 * a copy of any reference product's artwork). Used on the login brand panel
 * and the home page hero.
 */
export default function GradientOrb({
  icon: Icon = Sparkles,
  size = 280,
  className = '',
}: {
  icon?: LucideIcon
  size?: number
  className?: string
}) {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <div className="absolute inset-0 animate-[spin_18s_linear_infinite] rounded-full bg-[conic-gradient(from_0deg,rgba(129,140,248,0.35),rgba(167,139,250,0.1),rgba(56,189,248,0.3),rgba(129,140,248,0.35))] blur-2xl" />
      <div className="absolute inset-6 rounded-full bg-gradient-to-br from-cyan-500/30 via-teal-500/20 to-sky-400/20 blur-xl" />
      <div className="absolute inset-12 rounded-full border border-white/10" />
      <div className="absolute inset-20 rounded-full border border-white/10" />

      <span className="absolute -right-1 top-6 h-3 w-3 rounded-full bg-sky-400 shadow-[0_0_16px_4px_rgba(56,189,248,0.6)]" />
      <span className="absolute -left-2 bottom-10 h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_12px_3px_rgba(167,139,250,0.6)]" />

      <span className="relative flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-cyan-400 via-teal-400 to-sky-400 shadow-[0_0_50px_10px_rgba(6,182,212,0.35)]">
        <Icon className="h-11 w-11 text-white" strokeWidth={1.75} />
      </span>
    </div>
  )
}

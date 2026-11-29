import { GraduationCap } from 'lucide-react'
import GradientOrb from './GradientOrb'
import Logo from './Logo'

const STATS = [
  { value: '1,240', label: 'Learners enrolled' },
  { value: '86', label: 'Courses published' },
  { value: '72%', label: 'Completion rate' },
]

/** Left half of the login screen — dark gradient marketing panel. Hidden on small screens. */
export default function BrandPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <ChartBackdrop />
      <GradientOrb
        icon={GraduationCap}
        size={420}
        className="pointer-events-none absolute -right-24 top-1/2 -translate-y-1/2 opacity-90"
      />

      <div className="relative z-10">
        <Logo tone="light" />
      </div>

      <div className="relative z-10 max-w-md">
        <h1 className="bg-gradient-to-r from-white via-white to-cyan-200 bg-clip-text text-[2.75rem] font-semibold leading-[1.08] tracking-tight text-transparent">
          Every engineer, current on the work we sell.
        </h1>
        <p className="mt-5 text-base leading-7 text-white/60">
          Assign courses, follow progress across practices, and see who is ready
          for the next engagement — in one place.
        </p>
      </div>

      <div className="relative z-10 border-t border-white/10 pt-6">
        <dl className="grid grid-cols-3 gap-4">
          {STATS.map((stat) => (
            <div key={stat.label}>
              <dt className="text-2xl font-semibold">{stat.value}</dt>
              <dd className="mt-1 text-xs text-white/50">{stat.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

/** Faint line-chart flourish behind the panel content. */
function ChartBackdrop() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
      viewBox="0 0 400 300"
      preserveAspectRatio="none"
      aria-hidden
    >
      <polyline
        points="0,235 55,190 105,215 155,120 205,150 255,70 310,110 400,45"
        fill="none"
        stroke="white"
        strokeWidth="1.5"
      />
      <circle cx="155" cy="120" r="3.5" fill="white" />
      <circle cx="255" cy="70" r="3.5" fill="white" />
      <circle cx="310" cy="110" r="3.5" fill="white" />
    </svg>
  )
}

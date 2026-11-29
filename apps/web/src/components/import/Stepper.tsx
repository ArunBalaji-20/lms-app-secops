import { Check } from 'lucide-react'

export interface Step {
  id: number
  label: string
}

/** Horizontal "Upload → Preview → Create" progress indicator. */
export default function Stepper({ steps, current }: { steps: Step[]; current: number }) {
  return (
    <ol className="flex items-center">
      {steps.map((step, index) => {
        const done = step.id < current
        const active = step.id === current
        return (
          <li key={step.id} className="flex flex-1 items-center last:flex-none">
            <div className="flex items-center gap-2.5">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-inset ${
                  done
                    ? 'bg-gradient-to-br from-cyan-500 to-teal-500 text-white ring-cyan-400/50'
                    : active
                      ? 'bg-cyan-50 text-cyan-600 ring-cyan-300 dark:bg-cyan-500/10 dark:text-cyan-300 dark:ring-cyan-400/30'
                      : 'bg-slate-100 text-slate-400 ring-slate-200 dark:bg-white/5 dark:text-slate-500 dark:ring-white/10'
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : step.id}
              </span>
              <span
                className={`text-sm font-medium ${active ? '' : 'hidden sm:inline'} ${
                  active ? 'text-slate-900 dark:text-white' : done ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {step.label}
              </span>
            </div>
            {index < steps.length - 1 && (
              <span
                className={`mx-2 h-px flex-1 sm:mx-4 ${done ? 'bg-indigo-300 dark:bg-indigo-400/40' : 'bg-slate-200 dark:bg-white/10'}`}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

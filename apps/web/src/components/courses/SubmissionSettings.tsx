'use client'

import {
  SELECTABLE_SUBMISSION_TYPES,
  SUBMISSION_TYPE_LABELS,
  submissionConfigError,
  type SubmissionConfig,
} from '@/lib/submissionTypes'

/**
 * "Learners must submit" settings for a topic — the on/off switch, which kinds of
 * submission are accepted (link and/or text) and optional instructions. Used by
 * every form that creates or edits a content item so they stay identical.
 */
export default function SubmissionSettings({
  value,
  onChange,
  disabled,
}: {
  value: SubmissionConfig
  onChange: (next: SubmissionConfig) => void
  disabled?: boolean
}) {
  // A topic saved before `link` existed may still accept a legacy type — list it
  // so the orchestrator can see it and switch it off, rather than hiding it.
  const legacyTypes = value.allowedSubmissionTypes.filter(
    (t) => !SELECTABLE_SUBMISSION_TYPES.some((st) => st.value === t),
  )
  const options = [
    ...SELECTABLE_SUBMISSION_TYPES,
    ...legacyTypes.map((t) => ({ value: t, label: SUBMISSION_TYPE_LABELS[t] ?? t, hint: 'No longer offered' })),
  ]
  const error = submissionConfigError(value)

  function toggleType(type: string) {
    const current = value.allowedSubmissionTypes
    onChange({
      ...value,
      allowedSubmissionTypes: current.includes(type) ? current.filter((t) => t !== type) : [...current, type],
    })
  }

  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={value.requiresSubmission}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, requiresSubmission: e.target.checked })}
          className="h-3.5 w-3.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/15"
        />
        Learners must submit work for this topic
      </label>

      {value.requiresSubmission && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Learners can submit</p>
          <div className="space-y-1.5">
            {options.map((opt) => (
              <label
                key={opt.value}
                className="flex cursor-pointer items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <input
                  type="checkbox"
                  checked={value.allowedSubmissionTypes.includes(opt.value)}
                  disabled={disabled}
                  onChange={() => toggleType(opt.value)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/20 dark:border-white/15"
                />
                <span>
                  {opt.label}
                  <span className="ml-1.5 text-[11px] text-slate-400">{opt.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <textarea
            value={value.submissionInstructions}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, submissionInstructions: e.target.value })}
            placeholder="Instructions for learners (optional) — e.g. “Push your solution to a public GitHub repo and submit the link.”"
            rows={2}
            maxLength={5000}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
          />
          {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
        </div>
      )}
    </div>
  )
}

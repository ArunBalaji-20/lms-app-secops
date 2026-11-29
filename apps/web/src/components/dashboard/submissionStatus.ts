// Shared across the Learner and Orchestrator dashboards — both chart submission
// status breakdowns and should look identical wherever they show up.

export const STATUS_COLORS: Record<string, string> = {
  submitted: '#f59e0b',
  approved: '#10b981',
  changes_requested: '#0ea5e9',
  rejected: '#f43f5e',
}

export const STATUS_LABELS: Record<string, string> = {
  submitted: 'Pending review',
  approved: 'Approved',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
}

export const STATUS_ORDER = ['submitted', 'approved', 'changes_requested', 'rejected']

export function toStatusPieData(counts: Record<string, number>) {
  return STATUS_ORDER.filter((s) => counts[s]).map((s) => ({
    name: STATUS_LABELS[s] ?? s,
    value: counts[s],
    color: STATUS_COLORS[s] ?? '#94a3b8',
  }))
}

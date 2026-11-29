import type { ComponentType } from 'react'
import {
  BookOpen,
  ClipboardCheck,
  Layers,
  Package,
  Route,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react'
import type { AuditLogEntry } from './api'

/** `verb` + `noun` build the fallback sentence; `label` is the sub-heading on the dashboard. */
interface ActionInfo {
  label: string
  verb: string
  noun: string
}

export type SectionTone = 'brand' | 'emerald' | 'amber' | 'violet' | 'rose' | 'sky'

export interface AuditSection {
  slug: string
  title: string
  description: string
  icon: ComponentType<{ className?: string }>
  tone: SectionTone
  actions: Record<string, ActionInfo>
}

/**
 * Every action the API records (see recordAudit calls in lms/api), grouped
 * into the dashboard's sections. Each section gets a card on /audit-logs and
 * its own page at /audit-logs/<slug> with one tab per action.
 */
export const AUDIT_SECTIONS: AuditSection[] = [
  {
    slug: 'users',
    title: 'Users & access',
    description: 'Sign-ins and role changes',
    icon: Users,
    tone: 'rose',
    actions: {
      'user.role_change': { label: 'Role changed', verb: 'changed the role of', noun: 'user' },
      'user.login': { label: 'Signed in', verb: 'signed in', noun: '' },
    },
  },
  {
    slug: 'enrollments',
    title: 'Enrollments',
    description: 'Learners joining, leaving and finishing courses and plans',
    icon: UserCheck,
    tone: 'emerald',
    actions: {
      'enrollment.create': { label: 'Enrolled in course', verb: 'enrolled', noun: 'enrollment' },
      'enrollment.delete': { label: 'Unenrolled from course', verb: 'unenrolled', noun: 'enrollment' },
      'enrollment.complete': { label: 'Course completed', verb: 'completed', noun: 'enrollment' },
      'enrollment.reopen': { label: 'Course reopened', verb: 'reopened', noun: 'enrollment' },
      'plan_enrollment.create': { label: 'Enrolled in plan', verb: 'enrolled', noun: 'plan enrollment' },
      'plan_enrollment.delete': { label: 'Unenrolled from plan', verb: 'unenrolled', noun: 'plan enrollment' },
      'plan_enrollment.complete': { label: 'Plan completed', verb: 'completed', noun: 'plan enrollment' },
      'plan_enrollment.reopen': { label: 'Plan reopened', verb: 'reopened', noun: 'plan enrollment' },
    },
  },
  {
    slug: 'courses',
    title: 'Courses',
    description: 'Creating, importing, publishing and deleting courses',
    icon: BookOpen,
    tone: 'brand',
    actions: {
      'course.create': { label: 'Created', verb: 'created', noun: 'course' },
      'course.import': { label: 'Imported', verb: 'imported', noun: 'course' },
      'course.update': { label: 'Edited', verb: 'edited', noun: 'course' },
      'course.publish': { label: 'Published', verb: 'published', noun: 'course' },
      'course.unpublish': { label: 'Unpublished', verb: 'unpublished', noun: 'course' },
      'course.delete': { label: 'Deleted', verb: 'deleted', noun: 'course' },
      'contributor.add': { label: 'Contributor added', verb: 'added a contributor to', noun: 'course' },
      'contributor.remove': { label: 'Contributor removed', verb: 'removed a contributor from', noun: 'course' },
      'course.transfer_ownership': { label: 'Ownership transferred', verb: 'transferred ownership of', noun: 'course' },
    },
  },
  {
    slug: 'content',
    title: 'Course content',
    description: 'Modules, lessons and resources inside courses',
    icon: Layers,
    tone: 'violet',
    actions: {
      'module.create': { label: 'Module created', verb: 'created', noun: 'module' },
      'module.update': { label: 'Module edited', verb: 'edited', noun: 'module' },
      'module.delete': { label: 'Module deleted', verb: 'deleted', noun: 'module' },
      'module.reorder': { label: 'Modules reordered', verb: 'reordered the modules of', noun: 'course' },
      'content_item.create': { label: 'Lesson created', verb: 'created', noun: 'content item' },
      'content_item.update': { label: 'Lesson edited', verb: 'edited', noun: 'content item' },
      'content_item.delete': { label: 'Lesson deleted', verb: 'deleted', noun: 'content item' },
      'resource.create': { label: 'Resource added', verb: 'added', noun: 'resource' },
      'resource.update': { label: 'Resource edited', verb: 'edited', noun: 'resource' },
      'resource.delete': { label: 'Resource deleted', verb: 'deleted', noun: 'resource' },
    },
  },
  {
    slug: 'catalog',
    title: 'Tracks & learning plans',
    description: 'How courses are organised into tracks and plans',
    icon: Route,
    tone: 'sky',
    actions: {
      'track.create': { label: 'Track created', verb: 'created', noun: 'track' },
      'track.update': { label: 'Track edited', verb: 'edited', noun: 'track' },
      'track.delete': { label: 'Track deleted', verb: 'deleted', noun: 'track' },
      'track.course_remove': { label: 'Course removed from track', verb: 'removed a course from', noun: 'track' },
      'learning_plan.create': { label: 'Plan created', verb: 'created', noun: 'learning plan' },
      'learning_plan.update': { label: 'Plan edited', verb: 'edited', noun: 'learning plan' },
      'learning_plan.delete': { label: 'Plan deleted', verb: 'deleted', noun: 'learning plan' },
      'learning_plan.item_add': { label: 'Course added to plan', verb: 'added a course to', noun: 'learning plan' },
      'learning_plan.item_update': { label: 'Plan course edited', verb: 'edited a course in', noun: 'learning plan' },
      'learning_plan.item_remove': { label: 'Course removed from plan', verb: 'removed a course from', noun: 'learning plan' },
      'learning_plan.reorder': { label: 'Plan reordered', verb: 'reordered', noun: 'learning plan' },
    },
  },
  {
    slug: 'batches',
    title: 'Batches',
    description: 'Cohorts, their members and assigned courses',
    icon: Package,
    tone: 'amber',
    actions: {
      'batch.create': { label: 'Batch created', verb: 'created', noun: 'batch' },
      'batch.update': { label: 'Batch edited', verb: 'edited', noun: 'batch' },
      'batch.delete': { label: 'Batch deleted', verb: 'deleted', noun: 'batch' },
      'batch.members_add': { label: 'Members added', verb: 'added members to', noun: 'batch' },
      'batch.member_remove': { label: 'Member removed', verb: 'removed a member from', noun: 'batch' },
      'batch.courses_add': { label: 'Courses added', verb: 'added courses to', noun: 'batch' },
      'batch.course_remove': { label: 'Course removed', verb: 'removed a course from', noun: 'batch' },
    },
  },
  {
    slug: 'submissions',
    title: 'Submissions & progress',
    description: 'Work handed in, reviews, and manual progress changes',
    icon: ClipboardCheck,
    tone: 'emerald',
    actions: {
      'submission.create': { label: 'Submitted', verb: 'submitted work for', noun: 'content item' },
      'submission.resubmit': { label: 'Resubmitted', verb: 'resubmitted work for', noun: 'content item' },
      'submission.review': { label: 'Reviewed', verb: 'reviewed a submission for', noun: 'content item' },
      'progress.create': { label: 'Progress recorded', verb: 'recorded progress', noun: '' },
      'progress.update': { label: 'Progress edited', verb: 'edited a progress record', noun: '' },
      'progress.delete': { label: 'Progress deleted', verb: 'deleted a progress record', noun: '' },
    },
  },
  {
    slug: 'audit',
    title: 'Audit trail changes',
    description: 'Edits or deletions of audit entries themselves',
    icon: ShieldAlert,
    tone: 'rose',
    actions: {
      'audit_log.update': { label: 'Entry edited', verb: 'edited an audit entry', noun: '' },
      'audit_log.delete': { label: 'Entry deleted', verb: 'deleted an audit entry', noun: '' },
    },
  },
]

/** Icon-chip classes per tone — same palette as the dashboard's StatCard. */
export const SECTION_TONE_CLASSES: Record<SectionTone, string> = {
  brand: 'from-cyan-500/20 to-cyan-500/5 text-cyan-600 dark:from-cyan-500/30 dark:text-cyan-300',
  emerald: 'from-emerald-500/20 to-emerald-500/5 text-emerald-600 dark:from-emerald-500/30 dark:text-emerald-400',
  amber: 'from-amber-500/20 to-amber-500/5 text-amber-600 dark:from-amber-500/30 dark:text-amber-400',
  violet: 'from-violet-500/20 to-violet-500/5 text-violet-600 dark:from-violet-500/30 dark:text-violet-400',
  rose: 'from-rose-500/20 to-rose-500/5 text-rose-600 dark:from-rose-500/30 dark:text-rose-400',
  sky: 'from-sky-500/20 to-sky-500/5 text-sky-600 dark:from-sky-500/30 dark:text-sky-400',
}

export const findSection = (slug: string) => AUDIT_SECTIONS.find((s) => s.slug === slug)

/** Time windows offered on the dashboard. `hours: null` means all time. */
export const AUDIT_RANGES = [
  { value: '24h', label: 'Last 24 hours', hours: 24 },
  { value: '7d', label: 'Last 7 days', hours: 24 * 7 },
  { value: '30d', label: 'Last 30 days', hours: 24 * 30 },
  { value: 'all', label: 'All time', hours: null },
] as const

export type AuditRange = (typeof AUDIT_RANGES)[number]['value']
export const DEFAULT_RANGE: AuditRange = '7d'

export const parseRange = (value: string | null): AuditRange =>
  AUDIT_RANGES.some((r) => r.value === value) ? (value as AuditRange) : DEFAULT_RANGE

/** Start of the window as an ISO timestamp, or undefined for all time. Call outside render. */
export function rangeStart(range: AuditRange): string | undefined {
  const hours = AUDIT_RANGES.find((r) => r.value === range)?.hours
  return hours ? new Date(Date.now() - hours * 3_600_000).toISOString() : undefined
}

const ACTIONS: Record<string, ActionInfo> = Object.assign({}, ...AUDIT_SECTIONS.map((g) => g.actions))

// Turns an audit entry into the phrase shown after the actor's name, using the
// names the API stores in `metadata` (title / course / plan / user / from / to).
export function describeAuditAction(log: AuditLogEntry): string {
  const meta = log.metadata ?? {}
  const str = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : undefined)
  const quoted = (v?: string) => (v ? ` "${v}"` : '')

  switch (log.action) {
    case 'user.role_change': {
      const who = str('user') ?? 'a user'
      const from = str('from')
      const to = str('to')
      return from && to ? `changed ${who}'s role from ${from} to ${to}` : `changed ${who}'s role`
    }
    case 'enrollment.create':
    case 'enrollment.delete':
    case 'enrollment.complete':
    case 'enrollment.reopen':
    case 'plan_enrollment.create':
    case 'plan_enrollment.delete':
    case 'plan_enrollment.complete':
    case 'plan_enrollment.reopen': {
      const isPlan = log.action.startsWith('plan_')
      const target = isPlan ? `plan${quoted(str('plan'))}` : `course${quoted(str('course'))}`
      const subject = str('user')
      // Self-service rows read "enrolled in …"; admin-made ones name the learner.
      const self = !meta.userId || meta.userId === log.actor?.id
      const verb = log.action.split('.')[1]
      if (verb === 'create') return self ? `enrolled in ${target}` : `enrolled ${subject ?? 'a user'} in ${target}`
      if (verb === 'delete') return self ? `unenrolled from ${target}` : `unenrolled ${subject ?? 'a user'} from ${target}`
      if (verb === 'complete') return `marked ${target} complete${self ? '' : ` for ${subject ?? 'a user'}`}`
      return `reopened ${target}${self ? '' : ` for ${subject ?? 'a user'}`}`
    }
    case 'contributor.add':
    case 'contributor.remove': {
      const who = str('user') ?? 'a contributor'
      return log.action === 'contributor.add' ? `added ${who} as a course contributor` : 'removed a course contributor'
    }
    case 'course.transfer_ownership': {
      const from = str('from')
      const to = str('to')
      return `transferred course${quoted(str('title'))}${from && to ? ` from ${from} to ${to}` : ''}`
    }
    case 'track.course_remove':
      return `removed course${quoted(str('course'))} from track${quoted(str('title'))}`
    case 'course.import': {
      const file = str('fileName')
      return `imported course${quoted(str('title') ?? str('slug'))}${file ? ` from ${file}` : ''}`
    }
    case 'submission.review': {
      const to = str('to')
      return `reviewed a submission for${quoted(str('title'))}${to ? ` — ${to.replace(/_/g, ' ')}` : ''}`
    }
    case 'batch.members_add':
    case 'batch.courses_add': {
      const count = typeof meta.count === 'number' ? meta.count : undefined
      const what = log.action === 'batch.members_add' ? 'member' : 'course'
      const n = count !== undefined ? `${count} ${what}${count === 1 ? '' : 's'}` : `${what}s`
      return `added ${n} to batch${quoted(str('title'))}`
    }
  }

  const info = ACTIONS[log.action]
  const title = str('title') ?? str('slug')
  if (info) {
    const object = info.noun ? ` ${info.noun}${quoted(title)}` : ''
    return `${info.verb}${object}`
  }

  // Unknown action — "<verb> <entity>" so new actions still render sensibly.
  const [entity, verb] = log.action.includes('.') ? log.action.split('.', 2) : [log.entityType, log.action]
  return `${verb.replace(/_/g, ' ')} ${entity.replace(/_/g, ' ')}${quoted(title)}`.toLowerCase()
}

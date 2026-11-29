'use client'

import type { ComponentType } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  FilePlus2,
  Inbox,
  LayoutDashboard,
  Layers,
  LifeBuoy,
  Package,
  Route,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import { useAppConfig } from '../lib/app-config'
import Logo from './Logo'

interface NavItem {
  label: string
  icon: ComponentType<{ className?: string }>
  to?: string
  /** Other routes that belong to this item (e.g. the Course Studio flows) */
  alsoActive?: string[]
  /** anyone who can author a course — orchestrator, manager, or admin (learners can't) */
  authorPlus?: boolean
  /** course authors, plus anyone (learners included) who reviews submissions for a course they contribute to or whose track they own */
  reviewers?: boolean
  /** anyone, any role, who has ever submitted work */
  submitters?: boolean
  /** manager or admin only */
  managerPlus?: boolean
  /** admin only */
  adminOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Home', icon: LayoutDashboard, to: '/' },
  { label: 'My Courses', icon: BookOpen, to: '/courses' },
  { label: 'My Submissions', icon: ClipboardCheck, to: '/my-submissions', submitters: true },
  { label: 'All Courses', icon: Layers, to: '/catalog' },
  { label: 'Tracks', icon: Route, to: '/tracks' },
  { label: 'Course Studio', icon: FilePlus2, to: '/courses/create', alsoActive: ['/courses/new', '/import'], authorPlus: true },
  { label: 'Batches', icon: Package, to: '/batches', authorPlus: true },
  { label: 'Users', icon: Users, to: '/users', managerPlus: true },
  { label: 'Audit log', icon: ShieldCheck, to: '/audit-logs', adminOnly: true },
  { label: 'Submissions', icon: Inbox, to: '/submissions', reviewers: true },
  { label: 'Learner Progress', icon: BarChart3, to: '/learner-progress', authorPlus: true },
  { label: 'Track progress', icon: BarChart3, to: '/progress' },
  //{ label: 'Settings', icon: Settings },
]

const itemBase = 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors'

/** Desktop nav rail (md+). Phones get the same panel in a drawer — see MobileNav. */
export default function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col self-start overflow-y-auto border-r border-slate-200 bg-white md:flex dark:border-white/[0.06] dark:bg-navy dark:text-white">
      <SidebarPanel />
    </aside>
  )
}

/** Logo, role-filtered nav and footer — shared by the desktop rail and the mobile drawer. */
export function SidebarPanel({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const pathname = usePathname()

  const canAuthorCourses = user?.role !== undefined && user.role !== 'learner'
  const isManagerPlus = user?.role === 'manager' || user?.role === 'admin'

  const items = NAV_ITEMS.filter((item) => {
    if (item.authorPlus && !canAuthorCourses) return false
    if (item.reviewers && !canAuthorCourses && !user?.canReviewSubmissions) return false
    if (item.submitters && !user?.hasSubmissions) return false
    if (item.managerPlus && !isManagerPlus) return false
    if (item.adminOnly && user?.role !== 'admin') return false
    return true
  })

  // Highlight only the most specific match, so /courses/create lights up
  // Course Studio rather than its /courses prefix (My Courses) too.
  const matches = (to: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(to + '/'))
  const activeTo = items
    .flatMap((i) => (i.to ? [i.to, ...(i.alsoActive ?? [])].map((route) => ({ route, to: i.to! })) : []))
    .filter(({ route }) => matches(route))
    .sort((a, b) => b.route.length - a.route.length)[0]?.to

  return (
    <>
      <div className="px-5 py-5">
        <Logo tone="auto" />
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {items.map(({ label, icon: Icon, to }) => {
          if (!to) {
            return (
              <span
                key={label}
                title="Coming soon"
                className={`${itemBase} cursor-not-allowed text-slate-300 dark:text-white/30`}
              >
                <Icon className="h-4.5 w-4.5" />
                {label}
              </span>
            )
          }

          const isActive = to === activeTo
          return (
            <Link
              key={label}
              href={to}
              onClick={onNavigate}
              className={`${itemBase} ${
                isActive
                  ? 'bg-cyan-50 text-cyan-700 ring-1 ring-inset ring-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-200 dark:ring-cyan-500/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-white/55 dark:hover:bg-white/5 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              {label}
            </Link>
          )
        })}
      </nav>

      <div className="space-y-3 px-3 pb-5">
        <span className={`${itemBase} cursor-not-allowed text-slate-300 dark:text-white/30`} title="Coming soon">
          <LifeBuoy className="h-4.5 w-4.5" />
          Help &amp; support
        </span>

        <EnvironmentCard />
      </div>
    </>
  )
}

/** Which non-production environment and API build this is; hidden in production. */
function EnvironmentCard() {
  const config = useAppConfig()
  if (!config?.environment) return null

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-navy-soft">
      <p className="text-xs font-semibold capitalize text-slate-700 dark:text-white/80">{config.environment} environment</p>
      <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-white/45">
        API build <span className="font-mono">{config.version}</span>
      </p>
    </div>
  )
}

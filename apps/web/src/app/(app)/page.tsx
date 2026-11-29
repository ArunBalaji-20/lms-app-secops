'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BookOpen, Check, Copy, FilePlus2, Layers, Loader2, Sparkles } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useAppConfig } from '@/lib/app-config'
import AppShell from '@/components/AppShell'
import GradientOrb from '@/components/GradientOrb'
import RoleBadge from '@/components/RoleBadge'
import LearnerDashboard from '@/components/dashboard/LearnerDashboard'
import OrchestratorDashboard from '@/components/dashboard/OrchestratorDashboard'
import ManagerDashboard from '@/components/dashboard/ManagerDashboard'
import TracksSection from '@/components/dashboard/TracksSection'
import { loadMyCourses, type MyCourse } from '@/lib/myCourses'
import { deriveTitleLabel } from '@/lib/formatMarkdown'
import { firstName } from '@/lib/format'

const ROLE_COPY: Record<string, string> = {
  learner: 'learning',
  orchestrator: 'teaching',
  manager: 'workspace',
  admin: 'platform',
}

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  intermediate: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  advanced: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

function RecentCourseCard({ course }: { course: MyCourse }) {
  return (
    <Link
      href={`/courses/${course.slug}`}
      className="flex flex-col rounded-xl border border-slate-200 bg-white/60 p-4 transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/[0.03] dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-cyan-400/30 dark:hover:bg-cyan-500/[0.05]"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${DIFFICULTY_STYLES[course.difficulty] ?? 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
          {course.difficulty}
        </span>
        {!course.isPublished && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-white/5 dark:text-slate-400">
            Draft
          </span>
        )}
        {course.isOwner && (
          <span className="inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
            Created by you
          </span>
        )}
        {course.isContributor && !course.isOwner && (
          <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
            Contributing
          </span>
        )}
        {course.isEnrolled && (
          <span className="inline-flex items-center rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-600 dark:text-cyan-300">
            Enrolled
          </span>
        )}
      </div>
      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
        {deriveTitleLabel(course.title, 80)}
      </h3>
      <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
        <Layers className="h-3.5 w-3.5" />
        {course.moduleCount ?? 0} module{course.moduleCount === 1 ? '' : 's'}
      </div>
    </Link>
  )
}

function RecentCoursesWidget({ token, userId }: { token: string; userId: string }) {
  const [courses, setCourses] = useState<MyCourse[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    loadMyCourses(token, userId)
      .then((result) => { if (!cancelled) setCourses(result) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token, userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const recent = courses.slice(0, 4)

  return (
    <section className="mt-8">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-cyan-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Recent courses
            {!loading && (
              <span className="ml-2 text-sm font-normal text-slate-400">({courses.length})</span>
            )}
          </h2>
        </div>
        <Link
          href="/courses"
          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 transition-colors hover:text-cyan-700"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : recent.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-white/10">
          <BookOpen className="h-7 w-7 text-slate-300" />
          <p className="text-sm text-slate-400">No courses yet. <Link href="/catalog" className="text-cyan-600 hover:underline">Browse the catalog</Link> to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {recent.map((c) => <RecentCourseCard key={c.id} course={c} />)}
        </div>
      )}
    </section>
  )
}

export default function HomePage() {
  const { user, token } = useAuth()
  const [copied, setCopied] = useState(false)
  const apiDocsUrl = useAppConfig()?.apiDocsUrl

  if (!user || !token) return null

  const greetingName = firstName(user.displayName)
  const canImportCourses = user.role === 'orchestrator' || user.role === 'manager' || user.role === 'admin'

  async function copyToken() {
    await navigator.clipboard.writeText(token!)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <AppShell>
      <header className="relative flex flex-col items-start gap-8 overflow-hidden rounded-3xl border border-slate-200 bg-white/60 p-6 sm:p-8 shadow-sm shadow-slate-200/50 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.02] dark:shadow-none">
        <div className="relative z-10 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-600 ring-1 ring-inset ring-cyan-500/20 dark:text-cyan-300">
            <Sparkles className="h-3 w-3" />
            {user.role.charAt(0).toUpperCase() + user.role.slice(1)} workspace
          </span>
          <h1 className="mt-3 bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-600 bg-clip-text text-3xl font-semibold tracking-tight text-transparent sm:text-4xl dark:from-white dark:via-white dark:to-cyan-200">
            Welcome back, {greetingName}
          </h1>
          <p className="mt-2 max-w-lg text-sm text-slate-500 dark:text-slate-400">
            Here&apos;s what&apos;s happening across your {ROLE_COPY[user.role] ?? 'workspace'} today.
          </p>
        </div>
        <div className="relative z-10 hidden shrink-0 sm:block">
          <GradientOrb size={168} />
        </div>
      </header>

      {user.role === 'learner' && <LearnerDashboard token={token} />}
      {user.role === 'orchestrator' && <OrchestratorDashboard token={token} userId={user.id} />}
      {(user.role === 'manager' || user.role === 'admin') && (
        <ManagerDashboard token={token} isAdmin={user.role === 'admin'} />
      )}

      <TracksSection token={token} />

      <RecentCoursesWidget token={token} userId={user.id} />

      {canImportCourses && (
        <Link
          href="/import"
          className="mt-8 flex items-center gap-4 rounded-2xl border border-slate-200 bg-white/70 p-5 backdrop-blur-sm transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/[0.04] dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-cyan-400/30 dark:hover:bg-cyan-500/[0.06]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500/15 to-teal-500/10 text-cyan-700 ring-1 ring-cyan-500/20 dark:from-cyan-400/25 dark:to-teal-400/15 dark:text-cyan-300 dark:ring-white/10">
            <FilePlus2 className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900 dark:text-white">
              Create a course from a file
            </span>
            <span className="block text-sm text-slate-500 dark:text-slate-400">
              Upload a curriculum Markdown or PDF, preview the parsed structure, then publish.
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
        </Link>
      )}

      <details className="mt-8 rounded-2xl border border-slate-200 bg-white/60 p-6 [&_summary::-webkit-details-marker]:hidden dark:border-white/10 dark:bg-white/[0.02]">
        <summary className="cursor-pointer list-none text-sm font-semibold text-slate-800 dark:text-slate-200">
          Account{apiDocsUrl && <> &amp; API access</>}
        </summary>

        <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-slate-500">Name</dt>
          <dd className="text-slate-800 dark:text-slate-200">{user.displayName}</dd>

          <dt className="text-slate-500">Email</dt>
          <dd className="text-slate-800 dark:text-slate-200">{user.email}</dd>

          <dt className="text-slate-500">Role</dt>
          <dd><RoleBadge role={user.role} /></dd>

          <dt className="text-slate-500">User ID</dt>
          <dd className="font-mono text-xs text-slate-500 dark:text-slate-400">{user.id}</dd>
        </dl>

        {/* The token is for trying the API in Swagger, so it's only shown where the docs are. */}
        {apiDocsUrl && (
          <div className="mt-6 border-t border-slate-200 pt-5 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">API access token</h3>
              <button
                type="button"
                onClick={copyToken}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-3 break-all rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-600 dark:bg-white/5 dark:text-slate-400">
              {token}
            </p>
            <p className="mt-3 text-xs text-slate-500">
              This is a real API JWT. Open{' '}
              <a
                href={apiDocsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-cyan-600 hover:underline dark:text-cyan-300"
              >
                Swagger
              </a>
              , click <span className="font-medium text-slate-700 dark:text-slate-300">Authorize</span>, and paste it to call the
              API as this user.
            </p>
          </div>
        )}
      </details>
    </AppShell>
  )
}

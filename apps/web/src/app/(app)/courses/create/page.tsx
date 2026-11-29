'use client'

import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  PenSquare,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import ProtectedRoute from '@/components/ProtectedRoute'
import AppShell from '@/components/AppShell'

export default function CourseStudioPage() {
  return (
    <ProtectedRoute roles={['orchestrator', 'manager', 'admin']}>
      <CourseStudioContent />
    </ProtectedRoute>
  )
}

function CourseStudioContent() {
  const { user } = useAuth()
  if (!user) return null

  return (
    <AppShell size="wide">
      <header>
        <Link
          href="/courses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to courses
        </Link>
        <h1 className="mt-3 flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          <Sparkles className="h-6 w-6 text-cyan-600" />
          Course Studio
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Pick how you want to build your next course. Either way, the finished course lands in the
          same place — a title, an optional description, and a set of modules made up of content
          items and resources — and every course belongs to a{' '}
          <span className="font-medium text-slate-700 dark:text-slate-300">track</span>, so learners
          can find it from the right learning path.
        </p>
      </header>

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* ---------- Build manually ---------- */}
        <Link
          href="/courses/new"
          className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:shadow-lg hover:shadow-cyan-500/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-cyan-400/30 dark:hover:bg-white/[0.05]"
        >
          <div className="flex items-start justify-between">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-teal-500 text-white shadow-[0_0_20px_-6px_rgba(6,182,212,0.4)]">
              <PenSquare className="h-5.5 w-5.5" />
            </span>
            <ArrowRight className="h-5 w-5 text-slate-300 transition-transform group-hover:translate-x-1 group-hover:text-cyan-500 dark:text-slate-600 dark:group-hover:text-cyan-400" />
          </div>

          <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">Build manually</h2>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">
            Step through a guided form: set the course details and track, then add modules, content
            items, and resource links one at a time. Best when you're starting from scratch or want
            full control over structure as you go.
          </p>

          <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              Guided, step-by-step builder
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              No file to prepare beforehand
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              Available to orchestrators, managers, and admins
            </li>
          </ul>
        </Link>

        {/* ---------- Upload a file ---------- */}
        <Link
          href="/import"
          className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:shadow-lg hover:shadow-cyan-500/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-cyan-400/30 dark:hover:bg-white/[0.05]"
        >
          <div className="flex items-start justify-between">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-[0_0_20px_-6px_rgba(56,189,248,0.6)]">
              <UploadCloud className="h-5.5 w-5.5" />
            </span>
            <ArrowRight className="h-5 w-5 text-slate-300 transition-transform group-hover:translate-x-1 group-hover:text-cyan-500 dark:text-slate-600 dark:group-hover:text-cyan-400" />
          </div>

          <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">Upload a file</h2>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">
            Upload a curriculum <span className="font-medium text-slate-700 dark:text-slate-300">Markdown</span>{' '}
            or <span className="font-medium text-slate-700 dark:text-slate-300">PDF</span> file. We
            parse it into modules and content items, show you a quality score and a full preview,
            and only write anything once you confirm.
          </p>

          <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              Fastest path for existing curriculum docs
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              Preview and parse-quality score before saving
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              Available to orchestrators, managers, and admins
            </li>
          </ul>
        </Link>
      </div>

      <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-white/70 p-4 text-sm text-slate-600 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
        <p>
          Every course — however you create it — needs a{' '}
          <span className="font-medium text-slate-800 dark:text-slate-200">track</span> to belong to.
          Tracks group related courses into a learning path, so pick the one that best fits before you
          finish either flow. Don&apos;t see the right track? Ask a manager or admin to add it first.
        </p>
      </div>
    </AppShell>
  )
}

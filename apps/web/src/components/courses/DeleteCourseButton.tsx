'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2, Lock, Trash2 } from 'lucide-react'
import { deleteCourse } from '@/lib/api'

/**
 * Deletes a course (soft-delete). Mirrors the same "pull to draft first" rule
 * as editing: the server itself rejects DELETE on a published course (400),
 * so this stays disabled with an explanation until PublishPanel is used to
 * unpublish. Two-step confirm — no accidental clicks on a destructive action.
 */
export default function DeleteCourseButton({
  token,
  courseId,
  isPublished,
}: {
  token: string
  courseId: string
  isPublished: boolean
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    setDeleting(true)
    setError(null)
    try {
      await deleteCourse(token, courseId)
      router.replace('/courses')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this course.')
      setDeleting(false)
    }
  }

  if (isPublished) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
        <Lock className="h-3.5 w-3.5" />
        Unpublish this course to delete it.
      </p>
    )
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete course
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-500/20 dark:bg-red-500/10">
      <p className="flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        This removes the course and its modules from the catalog. It can&apos;t be undone from here.
      </p>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {deleting ? 'Deleting…' : 'Yes, delete it'}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={deleting}
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

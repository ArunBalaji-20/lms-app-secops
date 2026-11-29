'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  Layers,
  Loader2,
  PanelLeftOpen,
  Route,
  Settings2,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  getContentItem,
  getCourseBySlug,
  getMyEnrollmentForCourse,
  listMyProgress,
  markContentItemComplete,
  resetContentItemProgress,
  setEnrollmentCompleted,
  type ContentItemDetail,
  type CourseDetail,
  type CourseDetailContentItem,
  type Enrollment,
} from '@/lib/api'
import AppShell from '@/components/AppShell'
import { OutlineSidebar, TopicReader, isNarrowViewport } from '@/components/courses/CourseReader'

/**
 * "Learn this course" — a two-pane reader: outline sidebar (search, per-module
 * collapse, progress) on the left, the selected topic's full content on the
 * right. Marking complete updates local state immediately (so Track progress
 * and the dashboards see it next time they load — they all re-fetch fresh)
 * and, once every *required* item in the course is done, auto-completes the
 * enrollment so the manager/admin completion rate reflects it too.
 */
export default function CourseDetailPage() {
  const { token } = useAuth()
  const params = useParams<{ slug: string }>()
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set())
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [openModuleIds, setOpenModuleIds] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Phones open on the topic itself; the outline is a drawer there.
  useEffect(() => {
    if (isNarrowViewport()) setSidebarOpen(false)
  }, [])

  const [detailCache, setDetailCache] = useState<Record<string, ContentItemDetail>>({})
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)

  const [markingId, setMarkingId] = useState<string | null>(null)
  const [markError, setMarkError] = useState<{ id: string; message: string } | null>(null)

  useEffect(() => {
    if (!token || !slug) return
    let cancelled = false
    setCourse(null)
    setError(null)
    setSelectedId(null)
    setDetailCache({})

    getCourseBySlug(token, slug)
      .then(async (courseData) => {
        if (cancelled) return
        setCourse(courseData)

        const [progress, myEnrollment] = await Promise.all([
          listMyProgress(token),
          getMyEnrollmentForCourse(token, courseData.id).catch(() => null),
        ])
        if (cancelled) return

        const completed = new Set(
          progress
            .filter((p) => p.contentItem?.module?.courseId === courseData.id)
            .map((p) => p.contentItemId),
        )
        setCompletedIds(completed)
        setEnrollment(myEnrollment)

        // Land the reader on the topic named in ?topic= (deep links, e.g. from My
        // Submissions), else the first not-yet-done topic, or the very first topic
        // if everything (or nothing) is done — never an empty pane.
        const allItems = courseData.modules.flatMap((m) => m.contentItems)
        const requestedId = new URLSearchParams(window.location.search).get('topic')
        const requested = requestedId ? allItems.find((i) => i.id === requestedId) : undefined
        const firstIncomplete = allItems.find((i) => !completed.has(i.id))
        const landingItem = requested ?? firstIncomplete ?? allItems[0]
        if (landingItem) {
          const owningModule = courseData.modules.find((m) =>
            m.contentItems.some((i) => i.id === landingItem.id),
          )
          setSelectedId(landingItem.id)
          setOpenModuleIds(new Set(owningModule ? [owningModule.id] : []))

          // Pre-fetch the landing topic's content so the reader pane isn't blank
          setDetailLoadingId(landingItem.id)
          getContentItem(token, landingItem.id)
            .then((detail) => {
              if (cancelled) return
              setDetailCache((prev) => ({ ...prev, [detail.id]: detail }))
            })
            .catch((err) => {
              if (!cancelled) setDetailError(err instanceof Error ? err.message : 'Could not load this topic.')
            })
            .finally(() => {
              if (!cancelled) setDetailLoadingId(null)
            })
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this course.')
      })

    return () => {
      cancelled = true
    }
  }, [token, slug])

  const allItems = useMemo(() => course?.modules.flatMap((m) => m.contentItems) ?? [], [course])
  const requiredItems = allItems.filter((i) => i.isRequired)
  const completedCount = allItems.filter((i) => completedIds.has(i.id)).length
  const percent = allItems.length ? Math.round((completedCount / allItems.length) * 100) : 0
  const selectedItem = allItems.find((i) => i.id === selectedId) ?? null
  const selectedModule = course?.modules.find((m) => m.contentItems.some((i) => i.id === selectedId)) ?? null
  const currentIndex = allItems.findIndex((i) => i.id === selectedId)
  const prevItem = currentIndex > 0 ? allItems[currentIndex - 1] : null
  const nextItem = currentIndex < allItems.length - 1 ? allItems[currentIndex + 1] : null

  async function selectItem(item: CourseDetailContentItem) {
    setSelectedId(item.id)
    if (isNarrowViewport()) setSidebarOpen(false)
    if (detailCache[item.id] || !token) return

    setDetailError(null)
    setDetailLoadingId(item.id)
    try {
      const detail = await getContentItem(token, item.id)
      setDetailCache((prev) => ({ ...prev, [item.id]: detail }))
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Could not load this topic.')
    } finally {
      setDetailLoadingId(null)
    }
  }

  async function handleToggleComplete(item: CourseDetailContentItem) {
    if (!token) return
    setMarkError(null)
    setMarkingId(item.id)
    const wasCompleted = completedIds.has(item.id)

    try {
      if (wasCompleted) {
        await resetContentItemProgress(token, item.id)
        setCompletedIds((prev) => {
          const next = new Set(prev)
          next.delete(item.id)
          return next
        })
      } else {
        await markContentItemComplete(token, item.id)
        const next = new Set(completedIds)
        next.add(item.id)
        setCompletedIds(next)

        // Every required item done + caller is enrolled → auto-complete the
        // enrollment, so this shows up in the manager/admin completion rate too.
        const nowRequiredDone = requiredItems.length > 0 && requiredItems.every((i) => next.has(i.id))
        if (nowRequiredDone && enrollment && !enrollment.completedAt) {
          const updated = await setEnrollmentCompleted(token, enrollment.id, true)
          setEnrollment(updated)
        }
      }
    } catch (err) {
      setMarkError({ id: item.id, message: err instanceof Error ? err.message : 'Could not update progress.' })
    } finally {
      setMarkingId(null)
    }
  }

  async function handleMarkComplete(item: CourseDetailContentItem) {
    if (!token || completedIds.has(item.id)) return
    setMarkError(null)
    setMarkingId(item.id)
    try {
      await markContentItemComplete(token, item.id)
      const next = new Set(completedIds)
      next.add(item.id)
      setCompletedIds(next)
      const nowRequiredDone = requiredItems.length > 0 && requiredItems.every((i) => next.has(i.id))
      if (nowRequiredDone && enrollment && !enrollment.completedAt) {
        const updated = await setEnrollmentCompleted(token, enrollment.id, true)
        setEnrollment(updated)
      }
    } catch (err) {
      setMarkError({ id: item.id, message: err instanceof Error ? err.message : 'Could not update progress.' })
    } finally {
      setMarkingId(null)
    }
  }

  function handleContinue() {
    if (!selectedItem) return
    handleMarkComplete(selectedItem)
    if (nextItem) selectItem(nextItem)
  }

  if (!token) return null

  return (
    <AppShell size="full" hideGlobalSidebar={sidebarOpen}>
      {error && (
        <div className="m-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!error && !course && (
        <p className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading course…
        </p>
      )}

      {course && (
        <div className="flex min-h-[calc(100dvh-4rem)]">
          {sidebarOpen && (
            <button
              type="button"
              aria-label="Close course outline"
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-30 cursor-default bg-slate-900/40 backdrop-blur-sm md:hidden dark:bg-black/60"
            />
          )}
          {sidebarOpen && (
            <OutlineSidebar
              course={course}
              enrollment={enrollment}
              completedIds={completedIds}
              completedCount={completedCount}
              percent={percent}
              selectedId={selectedId}
              openModuleIds={openModuleIds}
              setOpenModuleIds={setOpenModuleIds}
              search={search}
              setSearch={setSearch}
              onSelect={selectItem}
              onCollapse={() => setSidebarOpen(false)}
            />
          )}

          <section className="min-w-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                  Course outline
                </button>
              )}

              {course.viewerAccess?.canEdit && (
                // Editing lives on one page (/edit); this is the course as learners see it.
                <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/70 px-4 py-3 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      course.isPublished
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {course.isPublished ? 'Published' : 'Draft'}
                  </span>
                  {!course.trackId && (
                    <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                      <Route className="h-3.5 w-3.5" />
                      Not in a track — hidden from the catalogue
                    </span>
                  )}
                  <span className="min-w-0 flex-1 text-xs text-slate-500 dark:text-slate-400">
                    You&apos;re viewing this course as learners see it.
                  </span>
                  <Link
                    href={`/courses/${course.slug}/edit`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-cyan-700"
                  >
                    <Settings2 className="h-4 w-4" />
                    Manage course
                  </Link>
                </div>
              )}

              {course.modules.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/50 py-16 text-center dark:border-white/15 dark:bg-white/[0.02]">
                  <Layers className="h-8 w-8 text-slate-300" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No modules yet</p>
                  <p className="max-w-sm text-sm text-slate-500">
                    Content hasn&apos;t been added to this course yet.
                  </p>
                </div>
              )}

              {selectedItem && (
                <TopicReader
                  key={selectedItem.id}
                  token={token}
                  item={selectedItem}
                  moduleTitle={selectedModule?.title ?? ''}
                  courseTitle={course.title}
                  courseDifficulty={course.difficulty}
                  completed={completedIds.has(selectedItem.id)}
                  detail={detailCache[selectedItem.id] ?? null}
                  loadingDetail={detailLoadingId === selectedItem.id}
                  detailError={detailError}
                  marking={markingId === selectedItem.id}
                  markErrorMessage={markError?.id === selectedItem.id ? markError.message : null}
                  hasPrev={currentIndex > 0}
                  hasNext={currentIndex < allItems.length - 1}
                  onToggleComplete={() => handleToggleComplete(selectedItem)}
                  onPrev={() => prevItem && selectItem(prevItem)}
                  onContinue={handleContinue}
                />
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  )
}

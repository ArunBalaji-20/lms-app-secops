'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, Maximize2, Minimize2, PanelLeftOpen } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import type { ContentItemDetail, CourseDetail, CourseDetailContentItem } from '@/lib/api'
import { OutlineSidebar, TopicReader, isNarrowViewport } from '@/components/courses/CourseReader'
import type { PreviewCourse } from './CurriculumPreview'

/**
 * The parsed (not yet saved) course rendered in the real learner reader — the
 * same OutlineSidebar/TopicReader as /courses/[slug]. Commit only writes title,
 * contentType, body, isRequired and resources per topic (see import.service.ts),
 * so a ContentItemDetail built from the parse result is exactly what a learner
 * will get. Nothing here calls the API; "Mark as complete" is local-only.
 */
function toLearnerShape(course: PreviewCourse, creatorName: string) {
  const details: Record<string, ContentItemDetail> = {}

  const modules = course.modules.map((m, mi) => {
    const moduleId = `preview-m${mi}`
    return {
      id: moduleId,
      title: m.title,
      description: m.description,
      sortOrder: mi,
      contentItems: m.contentItems.map((ci, ii): CourseDetailContentItem => {
        const id = `${moduleId}-i${ii}`
        details[id] = {
          id,
          moduleId,
          title: ci.title,
          contentType: ci.contentType,
          url: null,
          s3Key: null,
          durationMinutes: null,
          sortOrder: ii,
          isRequired: ci.isRequired,
          summary: null,
          keyIdeas: null,
          topicAtAGlance: null,
          body: ci.body,
          requiresSubmission: false,
          allowedSubmissionTypes: null,
          submissionInstructions: null,
          resources: ci.resources.map((r, ri) => ({
            id: `${id}-r${ri}`,
            resourceType: r.resourceType,
            title: r.title,
            url: r.url,
            author: null,
            sourceLabel: r.sourceLabel ?? null,
            durationMinutes: null,
            sortOrder: ri,
          })),
        }
        return {
          id,
          title: ci.title,
          contentType: ci.contentType,
          url: null,
          durationMinutes: null,
          sortOrder: ii,
          isRequired: ci.isRequired,
        }
      }),
    }
  })

  const detail: CourseDetail = {
    id: 'preview',
    slug: course.slug,
    title: course.title,
    description: course.description,
    difficulty: course.difficulty,
    estimatedHours: course.estimatedHours ?? null,
    trackId: null,
    isPublished: false,
    tags: course.tags ?? [],
    createdBy: 'preview',
    creator: { id: 'preview', displayName: creatorName, email: '' },
    contributors: [],
    modules,
    viewerAccess: { canEdit: false, canDelete: false },
  }

  return { detail, details }
}

export default function LearnerCoursePreview({ course }: { course: PreviewCourse }) {
  const { token, user } = useAuth()
  const { detail, details } = useMemo(
    () => toLearnerShape(course, user?.displayName ?? 'You'),
    [course, user?.displayName],
  )
  const allItems = useMemo(() => detail.modules.flatMap((m) => m.contentItems), [detail])

  const [fullscreen, setFullscreen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  useEffect(() => {
    if (isNarrowViewport()) setSidebarOpen(false)
  }, [])
  const [search, setSearch] = useState('')
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(allItems[0]?.id ?? null)
  const [openModuleIds, setOpenModuleIds] = useState<Set<string>>(
    new Set(detail.modules[0] ? [detail.modules[0].id] : []),
  )
  const readerRef = useRef<HTMLElement>(null)

  // A different file was parsed — start the learner over at the first topic.
  useEffect(() => {
    setSelectedId(allItems[0]?.id ?? null)
    setOpenModuleIds(new Set(detail.modules[0] ? [detail.modules[0].id] : []))
    setCompletedIds(new Set())
    setSearch('')
  }, [detail, allItems])

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [fullscreen])

  if (!token) return null

  const completedCount = allItems.filter((i) => completedIds.has(i.id)).length
  const percent = allItems.length ? Math.round((completedCount / allItems.length) * 100) : 0
  const selectedItem = allItems.find((i) => i.id === selectedId) ?? null
  const selectedModule = detail.modules.find((m) => m.contentItems.some((i) => i.id === selectedId)) ?? null

  function selectItem(item: CourseDetailContentItem) {
    setSelectedId(item.id)
    if (isNarrowViewport()) setSidebarOpen(false)
    readerRef.current?.scrollTo({ top: 0 })
  }

  function toggleComplete(id: string) {
    setCompletedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-[#0b1020]/80">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300">
        <Eye className="h-3.5 w-3.5" />
        Learner preview
      </span>
      <span className="order-last w-full text-xs text-slate-500 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 dark:text-slate-400">
        This is how learners will see the course once it&apos;s created. Nothing is saved — progress here is just for the preview.
      </span>
      <button
        type="button"
        onClick={() => setFullscreen((v) => !v)}
        className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
      >
        {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        {fullscreen ? 'Exit full screen' : 'Full screen'}
      </button>
    </div>
  )

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-40 flex flex-col bg-slate-50 dark:bg-[#070b16]'
          : 'flex h-[75vh] min-h-[32rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#070b16]'
      }
    >
      {toolbar}
      <div className="relative flex min-h-0 flex-1">
        {sidebarOpen && (
          <button
            type="button"
            aria-label="Close course outline"
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 z-10 cursor-default bg-slate-900/40 md:hidden dark:bg-black/60"
          />
        )}
        {sidebarOpen && (
          <OutlineSidebar
            preview
            course={detail}
            enrollment={null}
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

        <section ref={readerRef} className="min-w-0 flex-1 overflow-y-auto">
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

            {selectedItem ? (
              <TopicReader
                key={selectedItem.id}
                token={token}
                item={selectedItem}
                moduleTitle={selectedModule?.title ?? ''}
                completed={completedIds.has(selectedItem.id)}
                detail={details[selectedItem.id] ?? null}
                loadingDetail={false}
                detailError={null}
                marking={false}
                markErrorMessage={null}
                onToggleComplete={() => toggleComplete(selectedItem.id)}
              />
            ) : (
              <p className="py-16 text-center text-sm text-slate-500">No topics were parsed from this file.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

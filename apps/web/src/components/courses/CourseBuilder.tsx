'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  Layers,
  Link2,
  Loader2,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  createModule,
  deleteContentItem,
  deleteModule,
  updateModule,
  type CreatedContentItemDetail,
  type CreatedModuleSummary,
  type CreatedTopicResourceDetail,
} from '@/lib/api'
import TopicForm from './TopicForm'
import { SUBMISSION_TYPE_LABELS } from '@/lib/submissionTypes'

export interface BuilderContentItem extends CreatedContentItemDetail {
  resources: CreatedTopicResourceDetail[]
}
export interface BuilderModule extends CreatedModuleSummary {
  contentItems: BuilderContentItem[]
}

/** Small inline error line — every add/edit form below shows its own, so one
 *  failed save doesn't block the others. */
function InlineError({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  )
}

/** Trash icon → inline "delete this?" confirm → gone. Shared by module,
 *  content-item and resource rows so there's one destructive-action pattern. */
function DeleteIconButton({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConfirm() {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      // On success the row unmounts (parent removes it from state) — nothing left to reset.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this.')
      setBusy(false)
    }
  }

  if (confirming) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5">
        <span className="text-[11px] font-medium text-red-600 dark:text-red-400">{error ?? `Delete ${label}?`}</span>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy}
          className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Yes'}
        </button>
        <button
          type="button"
          onClick={() => {
            setConfirming(false)
            setError(null)
          }}
          disabled={busy}
          className="text-[11px] font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          No
        </button>
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      title={`Delete ${label}`}
      className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  )
}

/* ------------------------------------------------------------------ *
 * Topics — added and edited with TopicForm (the course template's columns)
 * ------------------------------------------------------------------ */

/** A saved link, read-only here — links are edited in the topic's form. */
function ResourceRow({ resource }: { resource: CreatedTopicResourceDetail }) {
  const isVideo = resource.resourceType === 'video'
  return (
    <li className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      {isVideo ? <PlayCircle className="h-3 w-3 shrink-0 text-slate-400" /> : <Link2 className="h-3 w-3 shrink-0 text-slate-400" />}
      <span className="min-w-0 flex-1 truncate">{resource.title}</span>
      <span className="shrink-0 text-[10px] text-slate-400">{isVideo ? 'Video' : 'Reference'}</span>
    </li>
  )
}

function AddTopic({
  token,
  moduleId,
  onAdded,
  onUpdated,
}: {
  token: string
  moduleId: string
  onAdded: (item: BuilderContentItem) => void
  onUpdated: (item: BuilderContentItem) => void
}) {
  const [open, setOpen] = useState(false)
  // Set once the topic exists, so a retry after a failed link updates rather than re-adds it.
  const [addedId, setAddedId] = useState<string | null>(null)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setAddedId(null)
          setOpen(true)
        }}
        className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:underline dark:text-cyan-400"
      >
        <Plus className="h-3 w-3" />
        Add topic
      </button>
    )
  }

  return (
    <TopicForm
      token={token}
      moduleId={moduleId}
      onSaved={(item, done) => {
        if (addedId === item.id) onUpdated(item)
        else {
          onAdded(item)
          setAddedId(item.id)
        }
        if (done) setOpen(false)
      }}
      onCancel={() => setOpen(false)}
    />
  )
}

function ContentItemRow({
  token,
  item,
  locked,
  canDelete,
  onUpdated,
  onDeleted,
}: {
  token: string
  item: BuilderContentItem
  locked: boolean
  canDelete: boolean
  onUpdated: (item: BuilderContentItem) => void
  onDeleted: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const keyIdeaCount = Array.isArray(item.keyIdeas) ? item.keyIdeas.length : 0
  const tldr = (item.topicAtAGlance ?? {}) as { refresher?: string; analogy?: string }
  const hasTldr = !!(tldr.refresher || tldr.analogy)

  if (editing) {
    return (
      <div className="border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-white/5">
        <TopicForm
          token={token}
          moduleId={item.moduleId}
          item={item}
          canDelete={canDelete}
          onSaved={(i, done) => {
            onUpdated(i)
            if (done) setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    )
  }

  return (
    <div className="border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-white/5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium text-slate-900 dark:text-slate-100">{item.title}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-white/10 dark:text-slate-400">
          {item.contentType}
        </span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            item.isRequired ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
          }`}
        >
          {item.isRequired ? 'Required' : 'Optional'}
        </span>
        {item.requiresSubmission && (
          <span
            title={`Learners submit: ${(item.allowedSubmissionTypes ?? ['text']).map((t) => SUBMISSION_TYPE_LABELS[t] ?? t).join(', ')}`}
            className="inline-flex items-center gap-1 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-medium text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300"
          >
            <Upload className="h-2.5 w-2.5" />
            Submission
          </span>
        )}
        {keyIdeaCount > 0 && (
          <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
            {keyIdeaCount} key idea{keyIdeaCount === 1 ? '' : 's'}
          </span>
        )}
        {hasTldr && (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
            TL;DR
          </span>
        )}
        {!locked && (
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              title="Edit topic"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            {canDelete && <DeleteIconButton label="this topic" onConfirm={onDeleted} />}
          </span>
        )}
      </div>
      {item.body && (
        <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-500 dark:text-slate-400">{item.body}</p>
      )}

      {item.resources.length > 0 && (
        <ul className="mt-2 space-y-1">
          {[...item.resources]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((r) => (
              <ResourceRow key={r.id} resource={r} />
            ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Modules
 * ------------------------------------------------------------------ */

function EditModuleForm({
  token,
  mod,
  onSaved,
  onCancel,
}: {
  token: string
  mod: BuilderModule
  onSaved: (mod: CreatedModuleSummary) => void
  onCancel: () => void
}) {
  const [title, setTitle] = useState(mod.title)
  const [description, setDescription] = useState(mod.description ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    setError(null)
    try {
      const updated = await updateModule(token, mod.id, {
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
      })
      onSaved(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this module.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex-1 space-y-2 py-1">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white text-slate-900 placeholder:text-slate-400 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:[color-scheme:dark] dark:border-white/15"
      />
      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Description — optional"
        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white text-slate-900 placeholder:text-slate-400 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:[color-scheme:dark] dark:border-white/15"
      />
      {error && <InlineError message={error} />}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          Save
        </button>
        <button type="button" onClick={onCancel} className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
          Cancel
        </button>
      </div>
    </form>
  )
}

function ModuleCard({
  token,
  module: mod,
  index,
  locked,
  canDelete,
  onModuleUpdated,
  onModuleDeleted,
  onContentItemAdded,
  onContentItemUpdated,
  onContentItemDeleted,
}: {
  token: string
  module: BuilderModule
  index: number
  locked: boolean
  canDelete: boolean
  onModuleUpdated: (mod: CreatedModuleSummary) => void
  onModuleDeleted: () => Promise<void>
  onContentItemAdded: (moduleId: string, item: BuilderContentItem) => void
  onContentItemUpdated: (moduleId: string, item: BuilderContentItem) => void
  onContentItemDeleted: (moduleId: string, contentItemId: string) => Promise<void>
}) {
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState(false)

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center gap-2 px-4 py-3">
        {editing ? (
          <EditModuleForm token={token} mod={mod} onSaved={(m) => { onModuleUpdated(m); setEditing(false) }} onCancel={() => setEditing(false)} />
        ) : (
          <>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-600 dark:bg-cyan-500/15">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{mod.title}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {mod.contentItems.length} topic{mod.contentItems.length === 1 ? '' : 's'}
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {!locked && (
              <span className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  title="Edit module"
                  className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-slate-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                {canDelete && <DeleteIconButton label="this module" onConfirm={onModuleDeleted} />}
              </span>
            )}
          </>
        )}
      </div>

      {open && !editing && (
        <div className="border-t border-slate-100 dark:border-white/5">
          {mod.contentItems.map((item) => (
            <ContentItemRow
              key={item.id}
              token={token}
              item={item}
              locked={locked}
              canDelete={canDelete}
              onUpdated={(updated) => onContentItemUpdated(mod.id, updated)}
              onDeleted={() => onContentItemDeleted(mod.id, item.id)}
            />
          ))}
          {!locked && (
            <div className="px-4 py-3">
              <AddTopic
                token={token}
                moduleId={mod.id}
                onAdded={(item) => onContentItemAdded(mod.id, item)}
                onUpdated={(item) => onContentItemUpdated(mod.id, item)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function AddModuleForm({
  token,
  courseId,
  onAdded,
}: {
  token: string
  courseId: string
  onAdded: (module: BuilderModule) => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    setError(null)
    try {
      const created = await createModule(token, courseId, {
        title,
        description: description.trim() || undefined,
      })
      onAdded({ ...created, contentItems: [] })
      setTitle('')
      setDescription('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that module.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-dashed border-slate-300 bg-white p-4 dark:border-white/15 dark:bg-white/[0.03]">
      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        <Plus className="h-4 w-4 text-cyan-600" />
        Add a module
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Module title, e.g. 'Week 1: Fundamentals'"
          className="min-w-[14rem] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white text-slate-900 placeholder:text-slate-400 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:[color-scheme:dark] dark:border-white/15"
        />
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add module
        </button>
      </div>
      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Description — optional"
        className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 bg-white text-slate-900 placeholder:text-slate-400 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:[color-scheme:dark] dark:border-white/15"
      />
      {error && <div className="mt-2"><InlineError message={error} /></div>}
    </form>
  )
}

/**
 * Builds (and edits) a course's Modules → ContentItems → TopicResources, one
 * change at a time. Every add/edit/delete persists immediately via the real
 * CRUD endpoints — there's no local-only draft state to submit at the end, so
 * closing the tab mid-edit keeps whatever was already saved.
 *
 * Pass `locked` while the course is published — the app's flow is unpublish
 * → edit → re-publish, so structure edits are disabled (read-only) until the
 * course is a draft, same as `EditCoursePanel`.
 *
 * Pass `canDelete={false}` for contributors: they can add and edit but only the
 * course creator or an admin may delete modules, content items or resources.
 */
export default function CourseBuilder({
  token,
  courseId,
  modules,
  onModulesChange,
  locked = false,
  canDelete = true,
}: {
  token: string
  courseId: string
  modules: BuilderModule[]
  onModulesChange: (modules: BuilderModule[]) => void
  locked?: boolean
  canDelete?: boolean
}) {
  function handleModuleAdded(mod: BuilderModule) {
    onModulesChange([...modules, mod])
  }

  function handleModuleUpdated(mod: CreatedModuleSummary) {
    onModulesChange(modules.map((m) => (m.id === mod.id ? { ...m, ...mod } : m)))
  }

  async function handleModuleDeleted(moduleId: string) {
    await deleteModule(token, moduleId)
    onModulesChange(modules.filter((m) => m.id !== moduleId))
  }

  function handleContentItemAdded(moduleId: string, item: BuilderContentItem) {
    onModulesChange(
      modules.map((m) => (m.id === moduleId ? { ...m, contentItems: [...m.contentItems, item] } : m)),
    )
  }

  function handleContentItemUpdated(moduleId: string, item: BuilderContentItem) {
    onModulesChange(
      modules.map((m) =>
        m.id !== moduleId
          ? m
          : { ...m, contentItems: m.contentItems.map((ci) => (ci.id === item.id ? { ...ci, ...item } : ci)) },
      ),
    )
  }

  async function handleContentItemDeleted(moduleId: string, contentItemId: string) {
    await deleteContentItem(token, contentItemId)
    onModulesChange(
      modules.map((m) =>
        m.id !== moduleId ? m : { ...m, contentItems: m.contentItems.filter((ci) => ci.id !== contentItemId) },
      ),
    )
  }

  return (
    <div className="space-y-3">
      {locked && (
        <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          This course is live — unpublish it above to add, edit, or remove modules and content items.
        </p>
      )}

      {modules.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center dark:border-white/15 dark:bg-white/[0.03]">
          <Layers className="h-6 w-6 text-slate-300" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No modules yet</p>
          <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Add at least one module below, then add content items inside it.
          </p>
        </div>
      )}

      {modules.map((mod, i) => (
        <ModuleCard
          key={mod.id}
          token={token}
          module={mod}
          index={i}
          locked={locked}
          canDelete={canDelete}
          onModuleUpdated={handleModuleUpdated}
          onModuleDeleted={() => handleModuleDeleted(mod.id)}
          onContentItemAdded={handleContentItemAdded}
          onContentItemUpdated={handleContentItemUpdated}
          onContentItemDeleted={handleContentItemDeleted}
        />
      ))}

      {!locked && <AddModuleForm token={token} courseId={courseId} onAdded={handleModuleAdded} />}
    </div>
  )
}

'use client'

import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { AlertTriangle, ChevronDown, Loader2, Plus, X } from 'lucide-react'
import {
  createContentItem,
  createTopicResource,
  deleteTopicResource,
  updateContentItem,
  updateTopicResource,
  type CreatedTopicResourceDetail,
} from '@/lib/api'
import {
  EMPTY_TOPIC,
  planResourceSync,
  topicCreatePayload,
  topicDraftError,
  topicDraftFrom,
  topicResourceSpecs,
  topicUpdatePayload,
  type LinkDraft,
  type TopicDraft,
} from '@/lib/topicTemplate'
import SubmissionSettings from './SubmissionSettings'
import type { BuilderContentItem } from './CourseBuilder'

const CONTENT_TYPES: { value: string; label: string }[] = [
  { value: 'markdown', label: 'Markdown / text (template default)' },
  { value: 'pdf', label: 'PDF' },
  { value: 'doc_link', label: 'Document link' },
  { value: 'youtube_embed', label: 'YouTube video' },
  { value: 'confluence_link', label: 'Confluence page' },
  { value: 'udemy_link', label: 'Udemy course' },
]

const inputCls =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:[color-scheme:dark]'
const addBtnCls =
  'mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-cyan-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline dark:text-cyan-400'
const removeBtnCls =
  'shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none dark:hover:bg-red-500/10'

/** One template column: its name on the left, the input on the right (stacked on mobile). */
function Column({ name, hint, children }: { name: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:gap-3">
      <div className="pt-1.5">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{name}</p>
        {hint && <p className="text-[10px] leading-4 text-slate-400">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function LinkRows({
  links,
  onChange,
  disabled,
  canRemoveSaved,
  titlePlaceholder,
  urlPlaceholder,
  addLabel,
}: {
  links: LinkDraft[]
  onChange: (next: LinkDraft[]) => void
  disabled: boolean
  /** Contributors can't delete saved resources (API rule) — only rows they just added. */
  canRemoveSaved: boolean
  titlePlaceholder: string
  urlPlaceholder: string
  addLabel: string
}) {
  const set = (i: number, patch: Partial<LinkDraft>) => onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  return (
    <div>
      <div className="space-y-1.5">
        {links.map((l, i) => (
          <div key={l.id ?? `new-${i}`} className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
            <input
              value={l.title}
              onChange={(e) => set(i, { title: e.target.value })}
              disabled={disabled}
              maxLength={300}
              placeholder={titlePlaceholder}
              className={`${inputCls} sm:max-w-[13rem]`}
            />
            <input
              value={l.url}
              onChange={(e) => set(i, { url: e.target.value })}
              disabled={disabled}
              maxLength={2000}
              placeholder={urlPlaceholder}
              className={inputCls}
            />
            {(!l.id || canRemoveSaved) && (
              <button
                type="button"
                onClick={() => onChange(links.filter((_, j) => j !== i))}
                disabled={disabled}
                aria-label="Remove link"
                className={removeBtnCls}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...links, { title: '', url: '' }])} disabled={disabled} className={addBtnCls}>
        <Plus className="h-3 w-3" />
        {addLabel}
      </button>
    </div>
  )
}

/**
 * Add or edit a topic using exactly the course template's columns, in the
 * template's order: Topic · Description · Key Ideas · TL;DR · Submission ·
 * References · Video links. References and video links are saved with the topic
 * (no separate "add resource" step), stored the way the markdown importer would.
 */
export default function TopicForm({
  token,
  moduleId,
  item,
  canDelete = true,
  onSaved,
  onCancel,
}: {
  token: string
  moduleId: string
  /** The saved topic when editing; omit to add a new one. */
  item?: BuilderContentItem
  canDelete?: boolean
  onSaved: (item: BuilderContentItem, done: boolean) => void
  onCancel: () => void
}) {
  // Once the topic exists (e.g. it was created but a link failed to save), the form
  // keeps editing that topic instead of creating a duplicate on the next Save.
  const [saved, setSaved] = useState<BuilderContentItem | undefined>(item)
  const [draft, setDraft] = useState<TopicDraft>(() => (item ? topicDraftFrom(item) : EMPTY_TOPIC))
  const [moreOpen, setMoreOpen] = useState(() => !!item && (item.contentType !== 'markdown' || !item.isRequired))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const problem = topicDraftError(draft)
  const patch = (p: Partial<TopicDraft>) => setDraft((d) => ({ ...d, ...p }))

  async function syncResources(itemId: string, current: CreatedTopicResourceDetail[]) {
    const plan = planResourceSync(current, topicResourceSpecs(draft))
    let resources = [...current]
    const failures: string[] = []
    for (const r of plan.remove) {
      try {
        await deleteTopicResource(token, r.id)
        resources = resources.filter((x) => x.id !== r.id)
      } catch (err) {
        failures.push(`remove "${r.title}": ${err instanceof Error ? err.message : 'failed'}`)
      }
    }
    for (const s of plan.update) {
      try {
        const updated = await updateTopicResource(token, s.id!, {
          resourceType: s.resourceType,
          title: s.title,
          url: s.url,
          sourceLabel: s.sourceLabel ?? null,
          sortOrder: s.sortOrder,
        })
        resources = resources.map((x) => (x.id === updated.id ? updated : x))
      } catch (err) {
        failures.push(`update "${s.title}": ${err instanceof Error ? err.message : 'failed'}`)
      }
    }
    for (const s of plan.create) {
      try {
        const created = await createTopicResource(token, itemId, {
          resourceType: s.resourceType,
          title: s.title,
          url: s.url,
          sourceLabel: s.sourceLabel,
          sortOrder: s.sortOrder,
        })
        resources.push(created)
      } catch (err) {
        failures.push(`add "${s.title}": ${err instanceof Error ? err.message : 'failed'}`)
      }
    }
    return { resources: resources.sort((a, b) => a.sortOrder - b.sortOrder), failures }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (problem) return
    setSaving(true)
    setError(null)
    try {
      const base = saved
        ? await updateContentItem(token, saved.id, topicUpdatePayload(draft))
        : await createContentItem(token, moduleId, topicCreatePayload(draft))
      const { resources, failures } = await syncResources(base.id, saved?.resources ?? [])
      const result: BuilderContentItem = { ...base, resources }
      setSaved(result)
      // Saved links get their ids so a retry updates them rather than adding duplicates.
      setDraft(topicDraftFrom(result))
      if (failures.length) {
        onSaved(result, false)
        setError(`The topic was saved, but some links weren't: ${failures.join('; ')}`)
      } else {
        onSaved(result, true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this topic.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-cyan-500/30 bg-cyan-500/[0.03] p-3 dark:border-cyan-400/30 dark:bg-cyan-400/[0.05]"
    >
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Fields follow the course template&apos;s columns — what you enter here is saved exactly as an imported row would be.
      </p>

      <Column name="Topic" hint="Required">
        <input
          value={draft.title}
          onChange={(e) => patch({ title: e.target.value })}
          disabled={saving}
          maxLength={200}
          placeholder="e.g. Getting started"
          className={inputCls}
          autoFocus={!item}
        />
      </Column>

      <Column name="Description" hint="The topic body — markdown">
        <textarea
          value={draft.description}
          onChange={(e) => patch({ description: e.target.value })}
          disabled={saving}
          rows={4}
          placeholder="Write as much as you like. **bold**, `code` and lists are supported."
          className={inputCls}
        />
      </Column>

      <Column name="Key Ideas" hint="Learning objectives">
        <div className="space-y-1.5">
          {draft.keyIdeas.map((idea, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <span className="w-3 shrink-0 text-[11px] text-slate-400">•</span>
              <input
                value={idea}
                onChange={(e) => patch({ keyIdeas: draft.keyIdeas.map((k, j) => (j === i ? e.target.value : k)) })}
                disabled={saving}
                maxLength={500}
                placeholder="e.g. Install the toolchain"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => patch({ keyIdeas: draft.keyIdeas.filter((_, j) => j !== i) })}
                disabled={saving}
                aria-label={`Remove key idea ${i + 1}`}
                className={removeBtnCls}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => patch({ keyIdeas: [...draft.keyIdeas, ''] })} disabled={saving} className={addBtnCls}>
          <Plus className="h-3 w-3" />
          Add key idea
        </button>
      </Column>

      <Column name="TL;DR" hint="Quick-take refresher + analogy">
        <div className="space-y-1.5">
          <textarea
            value={draft.tldr.refresher}
            onChange={(e) => patch({ tldr: { ...draft.tldr, refresher: e.target.value } })}
            disabled={saving}
            rows={2}
            placeholder="Refresher — e.g. The CLI is your control plane for everything."
            className={inputCls}
          />
          <input
            value={draft.tldr.analogy}
            onChange={(e) => patch({ tldr: { ...draft.tldr, analogy: e.target.value } })}
            disabled={saving}
            placeholder="Analogy — e.g. Like a TV remote: one device, every channel."
            className={inputCls}
          />
        </div>
      </Column>

      <Column name="Submission" hint="What learners hand in">
        <SubmissionSettings value={draft.submission} onChange={(submission) => patch({ submission })} disabled={saving} />
      </Column>

      <Column name="References" hint="Docs, blogs, articles">
        <LinkRows
          links={draft.references}
          onChange={(references) => patch({ references })}
          disabled={saving}
          canRemoveSaved={canDelete}
          titlePlaceholder="Title — e.g. Official docs"
          urlPlaceholder="https://…"
          addLabel="Add reference"
        />
      </Column>

      <Column name="Video links" hint="Embedded in the player">
        <LinkRows
          links={draft.videos}
          onChange={(videos) => patch({ videos })}
          disabled={saving}
          canRemoveSaved={canDelete}
          titlePlaceholder="Title — optional"
          urlPlaceholder="https://youtube.com/watch?v=… or https://vimeo.com/…"
          addLabel="Add video link"
        />
      </Column>

      <div className="rounded-md border border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          More options — not in the template (content type, main URL, required)
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
        </button>
        {moreOpen && (
          <div className="space-y-2 border-t border-slate-200 p-2.5 dark:border-white/10">
            <div className="flex flex-wrap gap-2">
              <select
                value={draft.contentType}
                onChange={(e) => patch({ contentType: e.target.value })}
                disabled={saving}
                className={`${inputCls} w-auto`}
              >
                {CONTENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              {draft.contentType !== 'markdown' && (
                <input
                  value={draft.mainUrl}
                  onChange={(e) => patch({ mainUrl: e.target.value })}
                  disabled={saving}
                  placeholder="Main content URL — e.g. the PDF"
                  className={`${inputCls} min-w-[14rem] flex-1`}
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.isRequired}
                onChange={(e) => patch({ isRequired: e.target.checked })}
                disabled={saving}
                className="h-3.5 w-3.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-400/30 dark:border-white/15"
              />
              Required for course completion (imports are always required)
            </label>
          </div>
        )}
      </div>

      {(error || (problem && draft.title.trim())) && (
        <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error ?? problem}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving || !!problem}
          className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          {saved ? 'Save topic' : 'Add topic'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          {saved && error ? 'Close' : 'Cancel'}
        </button>
      </div>
    </form>
  )
}

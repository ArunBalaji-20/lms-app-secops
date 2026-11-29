'use client'

import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { FileText, UploadCloud } from 'lucide-react'
import { formatBytes } from '../../lib/format'

const ACCEPT = '.md,.markdown,.pdf'
const ACCEPT_EXT = ['.md', '.markdown', '.pdf']
const MAX_BYTES = 20 * 1024 * 1024 // matches the API's multer limit

function hasAllowedExt(name: string) {
  const lower = name.toLowerCase()
  return ACCEPT_EXT.some((ext) => lower.endsWith(ext))
}

/** Drag-and-drop / click-to-browse picker for a single .md or .pdf curriculum file. */
export default function FileDropzone({
  onSelect,
  disabled = false,
}: {
  onSelect: (file: File) => void
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function accept(file: File | undefined) {
    if (!file) return
    if (!hasAllowedExt(file.name)) {
      setError('Unsupported file type. Upload a .md, .markdown, or .pdf file.')
      return
    }
    if (file.size > MAX_BYTES) {
      setError(`That file is ${formatBytes(file.size)} — the limit is 20 MB.`)
      return
    }
    setError(null)
    onSelect(file)
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    accept(event.dataTransfer.files?.[0])
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
          disabled
            ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60 dark:border-white/10 dark:bg-white/[0.02]'
            : dragging
              ? 'cursor-pointer border-cyan-400 bg-cyan-500/[0.05] dark:border-cyan-400/60 dark:bg-cyan-500/[0.06]'
              : 'cursor-pointer border-slate-300 bg-white hover:border-cyan-400/50 hover:bg-slate-50 dark:border-white/15 dark:bg-white/[0.02] dark:hover:border-cyan-400/40 dark:hover:bg-white/[0.04]'
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-300">
          <UploadCloud className="h-6 w-6" />
        </span>
        <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
          Drop a curriculum file here, or{' '}
          <span className="text-cyan-600 dark:text-cyan-300">browse</span>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <FileText className="h-3.5 w-3.5" />
          Markdown (.md) or PDF · one file · up to 20 MB
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          disabled={disabled}
          onChange={(event) => {
            accept(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </div>
      {error && (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</p>
      )}
    </div>
  )
}

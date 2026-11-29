/** Human-readable byte size, e.g. 2048 → "2.0 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * The name to greet someone by. Directories that store "Last, First"
 * (e.g. "K, Sai Prashanth" from Entra ID) give the part after the comma;
 * otherwise the first word ("Sai Prashanth K" → "Sai").
 */
export function firstName(displayName: string): string {
  const [last, first] = displayName.split(',')
  return first?.trim() || last.trim().split(/\s+/)[0]
}

/** Saves in-memory text as a file download via a throwaway object URL + anchor click. */
export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

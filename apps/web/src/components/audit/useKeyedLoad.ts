'use client'

import { useEffect, useState } from 'react'

/**
 * Runs `load` whenever `key` changes and keeps the result tagged with the key
 * that produced it, so `loading` is just "what's on screen is for another key".
 * The loader runs inside the effect — safe for things like Date.now().
 */
export function useKeyedLoad<T>(key: string | null, load: () => Promise<T>) {
  const [result, setResult] = useState<{ key: string; data?: T; error?: string } | null>(null)

  useEffect(() => {
    if (key === null) return
    let cancelled = false
    load()
      .then((data) => { if (!cancelled) setResult({ key, data }) })
      .catch((err) => {
        if (!cancelled) setResult({ key, error: err instanceof Error ? err.message : 'Something went wrong.' })
      })
    return () => { cancelled = true }
    // `load` is re-created every render; `key` is what identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return {
    loading: result?.key !== key,
    data: result?.data,
    error: result?.key === key ? result.error : undefined,
  }
}

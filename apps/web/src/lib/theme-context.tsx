'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Theme = 'light' | 'dark'

const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void } | null>(null)

// Keep in sync with the blocking <script> in app/layout.tsx that sets this
// before paint — this key and default must match exactly to avoid a flash.
const STORAGE_KEY = 'theme'

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Always starts 'dark' — matching both the server render and the blocking
  // script's default — so the first client render can never mismatch what
  // was server-rendered (hydration compares React's own output, not the DOM
  // attributes the blocking script set out-of-band on <html>).
  const [theme, setTheme] = useState<Theme>('dark')

  // Runs once, after hydration: adopt whatever the blocking script applied.
  // Read-only on purpose — writing the attribute from an effect keyed on
  // `theme` would run in this same pass with the stale initial 'dark' and
  // flash light-mode users dark (and overwrite their stored choice).
  useEffect(() => {
    if (document.documentElement.getAttribute('data-theme') === 'light') {
      setTheme('light')
    }
  }, [])

  function toggleTheme() {
    const root = document.documentElement
    // The attribute is the source of truth: React state can still read the
    // initial 'dark' for a moment after hydration, before the effect above syncs it.
    const next: Theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
    // Flip every surface at once — otherwise each element's own
    // transition-colors fades it at its own pace and the page smears.
    root.classList.add('theme-switching')
    root.setAttribute('data-theme', next)
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')))
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // localStorage unavailable (private mode, etc.) — theme just won't persist
    }
    setTheme(next)
  }

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

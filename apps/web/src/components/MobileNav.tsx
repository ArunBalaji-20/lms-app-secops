'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { SidebarPanel } from './Sidebar'

/** Hamburger + slide-in drawer holding the sidebar nav, below md where the rail is hidden. */
export default function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  // Close when the route changes (covers back/forward, not just link clicks).
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation"
        className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 md:hidden dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Portaled to <body>: the navbar's backdrop-blur makes it the containing
          block for fixed descendants, which would clip the drawer to the header. */}
      {open && createPortal(
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default bg-slate-900/40 backdrop-blur-sm dark:bg-black/60"
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-slate-200 bg-white shadow-2xl dark:border-white/[0.06] dark:bg-navy dark:text-white">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <SidebarPanel onNavigate={() => setOpen(false)} />
          </aside>
        </div>,
        document.body,
      )}
    </>
  )
}

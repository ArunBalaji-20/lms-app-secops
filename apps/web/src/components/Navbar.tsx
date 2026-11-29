'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, ChevronDown, ExternalLink, LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import Avatar from './Avatar'
import RoleBadge from './RoleBadge'
import ThemeToggle from './ThemeToggle'
import MobileNav from './MobileNav'
import { useAppConfig } from '../lib/app-config'

export default function Navbar() {
  const { user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const apiDocsUrl = useAppConfig()?.apiDocsUrl

  if (!user) return null

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-900/[0.06] bg-white/70 px-4 backdrop-blur-md sm:px-6 dark:border-white/[0.06] dark:bg-white/[0.03]">
      <div className="flex min-w-0 items-center gap-2">
        <MobileNav />
        <p className="truncate text-sm font-medium text-slate-500 dark:text-slate-400">
          <span className="md:hidden">Presidio Learn</span>
          <span className="hidden md:inline">Learning &amp; Enablement workspace</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <ThemeToggle />

        <button
          type="button"
          title="Notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <Bell className="h-4.5 w-4.5" />
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_1px_rgba(56,189,248,0.8)]" />
        </button>

        <span className="mx-1 hidden h-6 w-px sm:block bg-slate-900/10 dark:bg-white/10" />

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2 transition-colors hover:bg-slate-900/5 dark:hover:bg-white/5"
          >
            <Avatar name={user.displayName} />
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{user.displayName}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{user.email}</span>
            </span>
            <span className="hidden sm:inline-flex">
              <RoleBadge role={user.role} />
            </span>
            <ChevronDown className="h-4 w-4 text-slate-400 dark:text-slate-500" />
          </button>

          {menuOpen && (
            <>
              {/* Click-away layer, portaled: inside the blurred header a fixed
                  element would only cover the header, not the page below. */}
              {createPortal(
                <button
                  type="button"
                  aria-hidden
                  tabIndex={-1}
                  onClick={() => setMenuOpen(false)}
                  className="fixed inset-0 z-20 cursor-default"
                />,
                document.body,
              )}
              <div className="absolute right-0 top-full z-20 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xl shadow-slate-300/30 backdrop-blur-md dark:border-white/10 dark:bg-[#0b1020]/95 dark:shadow-2xl dark:shadow-black/40">
                <div className="px-4 py-3">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{user.displayName}</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                  <div className="mt-2">
                    <RoleBadge role={user.role} />
                  </div>
                </div>
                {apiDocsUrl && (
                  <>
                    <div className="h-px bg-slate-100 dark:bg-white/10" />
                    <a
                      href={apiDocsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5"
                    >
                      <ExternalLink className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                      Swagger API docs
                    </a>
                  </>
                )}
                <div className="h-px bg-slate-100 dark:bg-white/10" />
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" />
                  Log out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

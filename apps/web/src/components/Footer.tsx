'use client'

import { useAppConfig } from '../lib/app-config'

const YEAR = new Date().getFullYear()

export default function Footer() {
  const apiDocsUrl = useAppConfig()?.apiDocsUrl

  return (
    <footer className="flex shrink-0 flex-col gap-2 border-t border-slate-900/[0.06] bg-white/50 px-6 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-500">
      <span>© {YEAR} Presidio Learn · Internal enablement tool</span>
      <nav className="flex items-center gap-4">
        {apiDocsUrl && (
          <a
            href={apiDocsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-slate-800 dark:hover:text-slate-300"
          >
            API docs
          </a>
        )}
        <a href="#" className="transition-colors hover:text-slate-800 dark:hover:text-slate-300">
          Help
        </a>
        <a href="#" className="transition-colors hover:text-slate-800 dark:hover:text-slate-300">
          Privacy
        </a>
      </nav>
    </footer>
  )
}

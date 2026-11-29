'use client'

import React, { Children, isValidElement } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { prepareMarkdown } from '@/lib/formatMarkdown'

// Course/content-item text comes from imported Markdown source files (see
// /api/import) — it legitimately contains **bold**, links, lists, etc., and
// backslash-escaped punctuation like `\(` that only a real Markdown parser
// unescapes correctly. Rendering it as plain text is what made the course
// player unreadable; this renders it properly, themed to match the rest of
// the app (light/dark via the `dark:` variant already used everywhere else).

const linkClass =
  'break-all font-medium text-cyan-600 underline decoration-cyan-300 underline-offset-2 hover:text-cyan-700 dark:text-cyan-300 dark:decoration-cyan-500/40 dark:hover:text-cyan-200'

const blockComponents: Components = {
  h1: ({ children }) => <h1 className="mt-6 text-xl font-bold text-slate-900 dark:text-white first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-5 text-lg font-semibold text-slate-800 dark:text-slate-100 first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-4 text-base font-semibold text-slate-700 dark:text-slate-200 first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200 first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="leading-7">{children}</p>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-slate-800 dark:text-slate-200">{children}</strong>,
  // Inline code only — block code (inside <pre>) skips this via the pre override below
  code: ({ children }) => (
    <code className="font-mono text-[0.85em] text-slate-700 dark:text-slate-200">
      {children}
    </code>
  ),
  pre: ({ children }) => {
    // Extract language label from nested <code className="language-*">
    const codeEl = Children.toArray(children).find(
      (c): c is React.ReactElement<{ className?: string }> =>
        isValidElement(c) && (c as React.ReactElement).type === 'code',
    ) as React.ReactElement<{ className?: string }> | undefined
    const lang = codeEl?.props?.className?.replace('language-', '') ?? ''
    const label = lang ? `~ ${lang}` : '~ code'
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#0d1117]">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          </div>
          <span className="ml-2 font-mono text-[11px] text-slate-400 dark:text-slate-500">
            {label}
          </span>
        </div>
        <div className="overflow-x-auto p-4">
          <pre className="font-mono text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {children}
          </pre>
        </div>
      </div>
    )
  },
  ul: ({ children }) => <ul className="ml-5 list-disc space-y-2 marker:text-cyan-400">{children}</ul>,
  ol: ({ children }) => <ol className="ml-5 list-decimal space-y-2 marker:font-semibold marker:text-cyan-500 dark:marker:text-cyan-300">{children}</ol>,
  li: ({ children }) => <li className="pl-1 leading-7">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-cyan-300 pl-3 italic text-slate-500 dark:border-cyan-500/40 dark:text-slate-400">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-slate-200 dark:border-white/10" />,
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10">
      <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-white/10">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-50 dark:bg-white/[0.03]">{children}</thead>,
  tbody: ({ children }) => <tbody className="divide-y divide-slate-100 dark:divide-white/5">{children}</tbody>,
  tr: ({ children }) => <tr>{children}</tr>,
  th: ({ children }) => (
    <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
      {children}
    </td>
  ),
}

/**
 * Block-level Markdown — descriptions, topic bodies, submission instructions.
 * Titles/labels never go through this: they render as plain text via
 * `deriveTitleLabel`/`stripMarkdown` (src/lib/formatMarkdown.ts) instead, so a
 * heading can never show raw `**`/`\_` or turn into a giant wall of text —
 * only real content blocks get the rich rendering.
 */
export function Markdown({ children, className = '' }: { children: string; className?: string }) {
  return (
    <div className={`space-y-3 text-sm leading-7 text-slate-600 dark:text-slate-400 ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={blockComponents}>
        {prepareMarkdown(children)}
      </ReactMarkdown>
    </div>
  )
}

// Root layout — wraps every page in the app.
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Geist, Geist_Mono } from 'next/font/google'
import Providers from './providers'
import './globals.css'

// Same typefaces as the Next.js reference app (apps/web) — next/font optimizes
// and self-hosts them, replacing the Google Fonts <link> tags the Vite build used.
const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Presidio Learn',
  description: 'Presidio Learn — internal enablement LMS',
  icons: { icon: '/favicon.svg' },
}

// Runs before paint so the correct theme is applied before React hydrates —
// otherwise the page would flash the wrong theme for a frame. Default is
// 'dark' when nothing is stored yet, matching theme-context.tsx's fallback.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t='dark'}document.documentElement.setAttribute('data-theme',t)}catch(e){document.documentElement.setAttribute('data-theme','dark')}})()`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}

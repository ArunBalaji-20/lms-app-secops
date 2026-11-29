'use client'

import type { ReactNode } from 'react'
import { AuthProvider } from '@/lib/auth'
import { ThemeProvider } from '@/lib/theme-context'

/** Client-side app context (auth + theme). Kept separate from layout.tsx so the
 *  root layout itself can stay a Server Component. */
export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>{children}</AuthProvider>
    </ThemeProvider>
  )
}

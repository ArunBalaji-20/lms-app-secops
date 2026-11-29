'use client'

import type { ReactNode } from 'react'
import ProtectedRoute from '@/components/ProtectedRoute'

/**
 * Every route under this (app) group requires a signed-in user — this is the
 * one place that gate is applied, instead of repeating it per page. Routes
 * with a stricter role requirement (e.g. /import) add their own nested
 * <ProtectedRoute roles={...}> on top of this.
 */
export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return <ProtectedRoute>{children}</ProtectedRoute>
}

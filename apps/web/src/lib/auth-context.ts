'use client'

import { createContext, useContext } from 'react'
import type { User } from './api'

export interface AuthContextValue {
  token: string | null
  user: User | null
  /** true while a stored token is being checked on startup */
  loading: boolean
  login: (email: string) => Promise<void>
  /** Sign in with a token the API already issued (the SSO callback hands one back). */
  loginWithToken: (token: string) => void
  logout: () => void
  /** Call after a first submission so the My Submissions link appears without a reload. */
  noteSubmissionMade: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

/** Read auth state anywhere below <AuthProvider>. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

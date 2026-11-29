'use client'

// Holds auth state for the whole app.
//
// - the JWT lives in localStorage so a page refresh keeps you signed in
// - localStorage doesn't exist during Next.js's server-side prerendering, so
//   the stored token is read in an effect (client-only) rather than in the
//   useState initializer — state starts "empty" and fills in right after mount
// - whenever the token changes we call GET /api/users/me to confirm it is
//   still valid and to load the current profile
// - login(email) hits the dev-login endpoint; loginWithToken(token) takes the
//   JWT the SSO callback returns; logout() clears everything

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { devLogin, getMe } from './api'
import type { User } from './api'
import { AuthContext } from './auth-context'

const TOKEN_STORAGE_KEY = 'mp-lms.token'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  // Client-only: pick up a token already in localStorage from a previous visit.
  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (stored) {
      setToken(stored)
    } else {
      setLoading(false)
    }
  }, [])

  // Validate the token against the API (external system) and load the profile.
  useEffect(() => {
    if (!token) return

    let cancelled = false
    setLoading(true)
    getMe(token)
      .then((profile) => {
        if (!cancelled) setUser(profile)
      })
      .catch(() => {
        if (cancelled) return
        // token expired / rejected — drop it
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        setUser(null)
        setToken(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const login = useCallback(async (email: string) => {
    const { accessToken, user: basicUser } = await devLogin(email)
    localStorage.setItem(TOKEN_STORAGE_KEY, accessToken)
    setLoading(true)
    setToken(accessToken)
    setUser((prev) => ({ ...(prev ?? ({} as User)), ...basicUser }))
  }, [])

  // SSO: the API redirects back with its own JWT; the effect above loads the profile.
  const loginWithToken = useCallback((accessToken: string) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, accessToken)
    setLoading(true)
    setToken(accessToken)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken(null)
    setUser(null)
    setLoading(false)
  }, [])

  const noteSubmissionMade = useCallback(() => {
    setUser((prev) => (prev && !prev.hasSubmissions ? { ...prev, hasSubmissions: true } : prev))
  }, [])

  return (
    <AuthContext.Provider value={{ token, user, loading, login, loginWithToken, logout, noteSubmissionMade }}>
      {children}
    </AuthContext.Provider>
  )
}

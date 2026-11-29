'use client'

import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '../lib/auth-context'
import type { Role } from '../lib/api'

/**
 * Renders its children only for a signed-in user; otherwise sends them to /login.
 * Pass `roles` to also gate on the user's role (mismatch → back to home).
 */
export default function ProtectedRoute({
  children,
  roles,
}: {
  children: ReactNode
  roles?: Role[]
}) {
  const { token, user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (loading) return
    if (!token || !user) {
      router.replace('/login')
      return
    }
    if (roles && !roles.includes(user.role)) {
      router.replace('/')
    }
  }, [loading, token, user, roles, router])

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-slate-500">
        Checking your session…
      </div>
    )
  }

  if (!token || !user) return null
  if (roles && !roles.includes(user.role)) return null

  return <>{children}</>
}

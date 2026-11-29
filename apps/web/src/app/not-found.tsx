'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Anything unmatched → home (which itself redirects to /login when signed out). */
export default function NotFound() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/')
  }, [router])

  return null
}

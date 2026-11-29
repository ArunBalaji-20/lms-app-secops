'use client'

import { useEffect, useState } from 'react'
import { getAppConfig, type AppConfig } from './api'

// If the API can't be reached, offer only SSO: never dev login or docs.
const SSO_ONLY: AppConfig = { devLogin: false, sso: true, ssoBrowser: null, apiDocsUrl: null, environment: null, version: 'unknown' }

// One request per page load, shared by every component that asks.
let pending: Promise<AppConfig> | null = null

function loadAppConfig(): Promise<AppConfig> {
  pending ??= getAppConfig().catch(() => {
    pending = null // try again next time
    return SSO_ONLY
  })
  return pending
}

/** The API's /api/config; null until it has loaded. */
export function useAppConfig(): AppConfig | null {
  const [config, setConfig] = useState<AppConfig | null>(null)

  useEffect(() => {
    let cancelled = false
    loadAppConfig().then((c) => { if (!cancelled) setConfig(c) })
    return () => { cancelled = true }
  }, [])

  return config
}

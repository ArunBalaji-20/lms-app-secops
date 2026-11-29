'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useAppConfig } from '@/lib/app-config'
import { completeMsalSignIn, startMsalSignIn } from '@/lib/msal'
import BrandPanel from '@/components/BrandPanel'
import DemoAccountsPanel from '@/components/DemoAccountsPanel'

export default function LoginPage() {
  const { token, user, login, loginWithToken } = useAuth()
  const router = useRouter()
  // Which sign-in options this environment offers (the API decides).
  const config = useAppConfig()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (token && user) router.replace('/')
  }, [token, user, router])

  // Back from SSO: the API redirects to /login#token=… or /login#sso_error=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const ssoToken = params.get('token')
    const ssoError = params.get('sso_error')
    if (!ssoToken && !ssoError) return

    window.history.replaceState(null, '', window.location.pathname)
    if (ssoToken) loginWithToken(ssoToken)
    else setError(ssoError)
  }, [loginWithToken])

  // Back from Microsoft when SSO runs in the browser (MSAL.js).
  const ssoBrowser = config?.ssoBrowser ?? null
  useEffect(() => {
    if (!ssoBrowser) return
    let cancelled = false
    completeMsalSignIn(ssoBrowser)
      .then((accessToken) => { if (accessToken && !cancelled) loginWithToken(accessToken) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'SSO sign-in failed') })
    return () => { cancelled = true }
  }, [ssoBrowser, loginWithToken])

  function signInWithSso() {
    if (!ssoBrowser) {
      window.location.assign('/api/auth/sso/login')
      return
    }
    setError(null)
    setSubmitting(true)
    startMsalSignIn(ssoBrowser).catch((err) => {
      setError(err instanceof Error ? err.message : 'SSO sign-in failed')
      setSubmitting(false)
    })
  }

  if (token && user) return null

  async function signIn(withEmail: string) {
    setError(null)
    setSubmitting(true)
    try {
      await login(withEmail.trim().toLowerCase())
      router.replace('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-2">
      <BrandPanel />

      <div className="flex flex-col justify-center bg-background px-6 py-12 sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Sign in</h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Use your Presidio account to continue.
          </p>

          {error && !config?.devLogin && (
            <p className="mt-8 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</p>
          )}

          {config?.devLogin && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void signIn(email)
              }}
              className="mt-8 flex flex-col gap-5"
            >
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Work email</span>
                <input
                  type="email"
                  required
                  autoFocus
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@presidio.com"
                  className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:focus:ring-cyan-400/20"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Password</span>
                  <a href="#" className="text-sm font-medium text-cyan-600 hover:underline dark:text-cyan-300">
                    Forgot password?
                  </a>
                </span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:focus:ring-cyan-400/20"
                />
                <span className="text-xs text-slate-400 dark:text-slate-500">Not checked in dev mode.</span>
              </label>

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting || email.trim() === ''}
                className="flex h-11 items-center justify-center rounded-lg bg-gradient-to-r from-cyan-500 to-teal-500 px-5 text-sm font-semibold text-white shadow-[0_0_24px_-4px_rgba(6,182,212,0.4)] transition-all hover:from-cyan-600 hover:to-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}

          {config?.devLogin && config.sso && (
            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
              <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              or
              <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            </div>
          )}

          {config?.sso && (
            <button
              type="button"
              disabled={submitting}
              onClick={signInWithSso}
              className={`${config.devLogin ? '' : 'mt-8 '}flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5`}
            >
              <ShieldCheck className="h-4 w-4" />
              Sign in with SSO
            </button>
          )}

          {config?.devLogin && (
            <DemoAccountsPanel
              disabled={submitting}
              onPick={(pickedEmail) => {
                setEmail(pickedEmail)
                void signIn(pickedEmail)
              }}
            />
          )}

          <p className="mt-8 text-center text-xs text-slate-400 dark:text-slate-500">
            Presidio Learn · Internal prototype
          </p>
        </div>
      </div>
    </div>
  )
}

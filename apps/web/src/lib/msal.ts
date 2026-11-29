'use client'

// SSO in the browser (the API's OIDC_FLOW=browser): MSAL.js signs in with
// Entra ID as a public client — authorization code + PKCE, no client secret.
// The ID token goes to the API, which checks it and returns the app's own JWT,
// the same token dev-login and the server flow hand out.
//
// - the API issues the nonce (/browser/start) so it can tell the ID token
//   belongs to this sign-in
// - Entra redirects back to <origin>/login, registered under the app's
//   "Single-page application" platform
// - MSAL is loaded only when SSO is used, and its Entra tokens are cleared once
//   the app JWT is in hand

import type { IPublicClientApplication } from '@azure/msal-browser'
import { exchangeSsoIdToken, startBrowserSso } from './api'
import type { SsoBrowserConfig } from './api'

const SCOPES = ['openid', 'profile', 'email']

let msalApp: Promise<IPublicClientApplication> | null = null

function getMsal(config: SsoBrowserConfig): Promise<IPublicClientApplication> {
  msalApp ??= import('@azure/msal-browser').then(({ PublicClientApplication }) =>
    PublicClientApplication.createPublicClientApplication({
      auth: {
        clientId: config.clientId,
        authority: config.authority,
        redirectUri: `${window.location.origin}/login`,
        navigateToLoginRequestUrl: false,
      },
      cache: { cacheLocation: 'sessionStorage' },
    }),
  )
  return msalApp
}

/** Sends the browser to Microsoft's sign-in page. */
export async function startMsalSignIn(config: SsoBrowserConfig): Promise<void> {
  const { nonce } = await startBrowserSso()
  const msal = await getMsal(config)
  await msal.loginRedirect({ scopes: SCOPES, nonce, prompt: 'select_account' })
}

let completion: Promise<string | null> | null = null

/**
 * On /login after Microsoft redirects back: the app JWT, or null when this
 * page load isn't a return from Microsoft. Shared between calls so React's
 * double-run effects in dev don't exchange the same ID token twice.
 */
export function completeMsalSignIn(config: SsoBrowserConfig): Promise<string | null> {
  if (!window.location.hash.includes('state=')) return Promise.resolve(null)

  completion ??= getMsal(config)
    .then(async (msal) => {
      const result = await msal.handleRedirectPromise()
      if (!result) return null
      const { accessToken } = await exchangeSsoIdToken(result.idToken)
      await msal.clearCache()
      return accessToken
    })
    .finally(() => {
      completion = null
    })
  return completion
}

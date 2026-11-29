import { Router } from 'express';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import * as oidc from 'openid-client';
import prisma from '../../lib/prisma.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';
import { signAccessToken } from './token.js';

// Single sign-on over OpenID Connect (authorization code + PKCE). Any OIDC
// provider works: Keycloak for local testing, Microsoft Entra ID in AWS.
//
//   OIDC_ISSUER         http://localhost:8080/realms/lms
//                       https://login.microsoftonline.com/<tenant-id>/v2.0
//   OIDC_CLIENT_ID
//   OIDC_CLIENT_SECRET
//   OIDC_REDIRECT_URI   http://localhost:3000/api/auth/sso/callback
//
// Browser: /api/auth/sso/login → provider sign-in → /api/auth/sso/callback →
// /login#token=<app JWT>  (or /login#sso_error=<message>). The token travels in
// the URL fragment, which browsers never send to a server, so it stays out of logs.
//
// Browser flow (OIDC_FLOW=browser, Entra ID only): MSAL.js in the web app signs
// in as a public client (PKCE, no client secret) and posts the ID token to
// /browser/exchange, which checks it and returns the same app JWT. Needs only
// OIDC_ISSUER and OIDC_CLIENT_ID; the redirect URI is <web origin>/login,
// registered under the app's "Single-page application" platform.

const router = Router();

// Holds state, nonce and PKCE verifier between /login and /callback.
const FLOW_COOKIE = 'lms_sso';
const FLOW_COOKIE_PATH = '/api/auth/sso';

class SsoError extends Error {}

let configPromise: Promise<oidc.Configuration> | null = null;

function getConfig(): Promise<oidc.Configuration> | null {
  const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI } = process.env;
  if (!OIDC_ISSUER || !OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET || !OIDC_REDIRECT_URI) return null;

  configPromise ??= oidc
    .discovery(
      new URL(OIDC_ISSUER),
      OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET,
      undefined,
      // Plain http is only acceptable for a provider on localhost (Keycloak).
      OIDC_ISSUER.startsWith('http://') ? { execute: [oidc.allowInsecureRequests] } : undefined,
    )
    .catch((err: unknown) => {
      configPromise = null; // retry discovery on the next request
      throw err;
    });
  return configPromise;
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of req.headers.cookie?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
}

function fail(res: Response, message: string, err?: unknown) {
  if (err) console.error('[sso]', err);
  res.redirect(`/login#sso_error=${encodeURIComponent(message)}`);
}

// Finds the LMS user for the provider's claims. First SSO sign-in of an
// existing (seeded / pre-created) user links the account by email; anyone else
// is created as a learner.
async function resolveUser(claims: oidc.IDToken) {
  // Entra ID's `sub` differs per app registration; `oid` is the user's stable id
  // in the tenant. Keycloak has no `oid`, so `sub` is used.
  const subject = typeof claims.oid === 'string' ? claims.oid : claims.sub;
  const rawEmail = claims.email ?? claims.preferred_username;
  const email = typeof rawEmail === 'string' ? rawEmail.toLowerCase() : undefined;
  const name = typeof claims.name === 'string' ? claims.name : undefined;

  let user = await prisma.user.findUnique({ where: { azureOid: subject } });

  if (!user) {
    if (!email) throw new SsoError('Your SSO account has no email address');

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Only link when the provider vouches for the email, or anyone could
      // claim an existing account by setting its address on their profile.
      if (claims.email_verified === false) {
        throw new SsoError(`${email} is not verified with the SSO provider`);
      }
      user = await prisma.user.update({ where: { id: existing.id }, data: { azureOid: subject } });
    } else {
      user = await prisma.user.create({ data: { azureOid: subject, email, displayName: name ?? email } });
    }
  }

  if (!user.isActive || user.deletedAt) throw new SsoError(`No active user found for ${user.email}`);

  return prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
}

router.get('/login', async (_req, res) => {
  try {
    const config = await getConfig();
    if (!config) return fail(res, 'SSO is not configured');

    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const redirectUri = process.env.OIDC_REDIRECT_URI!;

    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      nonce,
    });

    res.cookie(FLOW_COOKIE, jwt.sign({ verifier, state, nonce }, process.env.NEXTAUTH_SECRET!, { expiresIn: '10m' }), {
      httpOnly: true,
      sameSite: 'lax', // must survive the top-level redirect back from the provider
      secure: redirectUri.startsWith('https://'),
      path: FLOW_COOKIE_PATH,
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(url.href);
  } catch (err) {
    fail(res, 'SSO provider is unavailable', err);
  }
});

router.get('/callback', async (req, res) => {
  const flowCookie = readCookie(req, FLOW_COOKIE);
  res.clearCookie(FLOW_COOKIE, { path: FLOW_COOKIE_PATH });

  try {
    const config = await getConfig();
    if (!config) return fail(res, 'SSO is not configured');
    if (!flowCookie) return fail(res, 'Sign-in took too long, please try again');

    const flow = jwt.verify(flowCookie, process.env.NEXTAUTH_SECRET!) as { verifier: string; state: string; nonce: string };

    // The provider sent the browser to OIDC_REDIRECT_URI; rebuild that URL with
    // its query (behind the web proxy / ALB, req.host isn't the public host).
    const callbackUrl = new URL(process.env.OIDC_REDIRECT_URI!);
    callbackUrl.search = new URL(req.originalUrl, callbackUrl).search;

    const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
      pkceCodeVerifier: flow.verifier,
      expectedState: flow.state,
      expectedNonce: flow.nonce,
    });
    const claims = tokens.claims();
    if (!claims) return fail(res, 'The SSO provider returned no ID token');

    const user = await resolveUser(claims);
    await recordAudit(user.id, 'user.login', 'User', user.id, { user: user.displayName, method: 'sso' });

    res.redirect(`/login#token=${encodeURIComponent(signAccessToken(user))}`);
  } catch (err) {
    if (err instanceof SsoError) return fail(res, err.message);
    fail(res, 'SSO sign-in failed', err);
  }
});

// ─── Browser flow ────────────────────────────────────────────────────────────

// Holds the nonce between /browser/start and /browser/exchange.
const BROWSER_COOKIE = 'lms_sso_browser';

type ProviderKeys = { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> };
let keysPromise: Promise<ProviderKeys> | null = null;

export function browserSsoEnabled(): boolean {
  const { OIDC_FLOW, OIDC_ISSUER, OIDC_CLIENT_ID } = process.env;
  return OIDC_FLOW === 'browser' && Boolean(OIDC_ISSUER && OIDC_CLIENT_ID);
}

// The provider's issuer and signing keys, from its discovery document.
function getProviderKeys(): Promise<ProviderKeys> {
  keysPromise ??= (async () => {
    const issuer = process.env.OIDC_ISSUER!.replace(/\/$/, '');
    const res = await fetch(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Discovery failed with status ${res.status}`);
    const metadata = (await res.json()) as { issuer: string; jwks_uri: string };
    return { issuer: metadata.issuer, keys: createRemoteJWKSet(new URL(metadata.jwks_uri)) };
  })().catch((err: unknown) => {
    keysPromise = null; // retry discovery on the next request
    throw err;
  });
  return keysPromise;
}

function reject(res: Response, status: number, message: string, err?: unknown) {
  if (err) console.error('[sso]', err);
  res.status(status).json({ error: { message } });
}

// Called just before MSAL redirects to the provider. The nonce goes into the
// ID token, so /browser/exchange only accepts a token from this sign-in.
router.post('/browser/start', (_req, res) => {
  if (!browserSsoEnabled()) return reject(res, 404, 'SSO is not configured');

  const nonce = oidc.randomNonce();
  res.cookie(BROWSER_COOKIE, jwt.sign({ nonce }, process.env.NEXTAUTH_SECRET!, { expiresIn: '10m' }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: (process.env.FRONTEND_URL ?? '').startsWith('https://'),
    path: FLOW_COOKIE_PATH,
    maxAge: 10 * 60 * 1000,
  });
  res.json({ nonce });
});

router.post('/browser/exchange', async (req, res) => {
  const flowCookie = readCookie(req, BROWSER_COOKIE);
  res.clearCookie(BROWSER_COOKIE, { path: FLOW_COOKIE_PATH });

  try {
    if (!browserSsoEnabled()) return reject(res, 404, 'SSO is not configured');
    if (!flowCookie) return reject(res, 400, 'Sign-in took too long, please try again');

    const idToken: unknown = req.body?.idToken;
    if (typeof idToken !== 'string') return reject(res, 400, 'idToken is required');

    const flow = jwt.verify(flowCookie, process.env.NEXTAUTH_SECRET!) as { nonce: string };
    const { issuer, keys } = await getProviderKeys();

    // Signature, issuer, audience (this app) and expiry; then the nonce.
    const { payload } = await jwtVerify(idToken, keys, {
      issuer,
      audience: process.env.OIDC_CLIENT_ID!,
      algorithms: ['RS256'],
    });
    if (payload.nonce !== flow.nonce) return reject(res, 401, 'SSO sign-in failed');

    const user = await resolveUser(payload as oidc.IDToken);
    await recordAudit(user.id, 'user.login', 'User', user.id, { user: user.displayName, method: 'sso' });

    res.json({ accessToken: signAccessToken(user) });
  } catch (err) {
    if (err instanceof SsoError) return reject(res, 403, err.message);
    reject(res, 401, 'SSO sign-in failed', err);
  }
});

export default router;

/**
 * Keycloak OIDC PKCE SSO helper for Faculty Appraisal Analytics Portal.
 * Reads configuration from window.APP_CONFIG (Docker runtime) or Vite env vars.
 */

const PKCE_VERIFIER_KEY = 'analytics_sso_pkce_verifier'
const PKCE_STATE_KEY = 'analytics_sso_pkce_state'

export function getKeycloakConfig() {
  const runtime = (typeof window !== 'undefined' && window.APP_CONFIG) ? window.APP_CONFIG : {}
  const url = (runtime.VITE_KEYCLOAK_URL || import.meta.env.VITE_KEYCLOAK_URL || '').trim().replace(/\/+$/, '')
  const realm = (runtime.VITE_KEYCLOAK_REALM || import.meta.env.VITE_KEYCLOAK_REALM || 'dypiu').trim()
  const clientId = (runtime.VITE_KEYCLOAK_CLIENT_ID || import.meta.env.VITE_KEYCLOAK_CLIENT_ID || '').trim()
  const scopes = (runtime.VITE_KEYCLOAK_SCOPES || import.meta.env.VITE_KEYCLOAK_SCOPES || 'openid email profile').trim()
  const redirectUri = (
    runtime.VITE_KEYCLOAK_REDIRECT_URI
    || import.meta.env.VITE_KEYCLOAK_REDIRECT_URI
    || (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '')
  ).trim()

  const isConfigured = Boolean(url && realm && clientId)
  const issuer = isConfigured ? `${url}/realms/${realm}` : ''
  return {
    url,
    realm,
    clientId,
    scopes,
    redirectUri,
    isConfigured,
    authEndpoint: issuer ? `${issuer}/protocol/openid-connect/auth` : '',
    tokenEndpoint: issuer ? `${issuer}/protocol/openid-connect/token` : '',
    logoutEndpoint: issuer ? `${issuer}/protocol/openid-connect/logout` : '',
  }
}

function base64UrlEncode(bytes) {
  let str = ''
  bytes.forEach((b) => { str += String.fromCharCode(b) })
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function generatePkcePair() {
  const randomBytes = new Uint8Array(32)
  window.crypto.getRandomValues(randomBytes)
  const verifier = base64UrlEncode(randomBytes)
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = base64UrlEncode(new Uint8Array(digest))
  return { verifier, challenge }
}

function generateState() {
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  return base64UrlEncode(bytes)
}

export async function startKeycloakLogin() {
  const cfg = getKeycloakConfig()
  if (!cfg.isConfigured) {
    throw new Error('Keycloak SSO is not configured for this environment.')
  }
  const { verifier, challenge } = await generatePkcePair()
  const state = generateState()
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier)
  sessionStorage.setItem(PKCE_STATE_KEY, state)

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: cfg.scopes,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  window.location.assign(`${cfg.authEndpoint}?${params.toString()}`)
}

export async function consumeKeycloakCallbackIfPresent() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  const oauthError = params.get('error')
  const oauthErrorDesc = params.get('error_description')

  if (oauthError) {
    params.delete('error')
    params.delete('error_description')
    params.delete('state')
    window.history.replaceState({}, '', window.location.pathname + (params.toString() ? `?${params}` : ''))
    throw new Error(oauthErrorDesc || `SSO authentication failed (${oauthError}).`)
  }

  if (!code) {
    return null
  }

  const cfg = getKeycloakConfig()
  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY)
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY)

  // Clean URL immediately so code is never replayed on reload
  params.delete('code')
  params.delete('state')
  params.delete('session_state')
  params.delete('iss')
  window.history.replaceState({}, '', window.location.pathname + (params.toString() ? `?${params}` : ''))
  sessionStorage.removeItem(PKCE_STATE_KEY)
  sessionStorage.removeItem(PKCE_VERIFIER_KEY)

  if (!cfg.isConfigured) {
    throw new Error('SSO callback received, but Keycloak is not configured.')
  }
  if (!expectedState || state !== expectedState || !verifier) {
    throw new Error('SSO state verification failed. Please sign in again.')
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    code,
    code_verifier: verifier,
  })
  const res = await fetch(cfg.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error_description || data.error || `SSO token exchange failed (HTTP ${res.status})`)
  }
  const token = data.access_token || data.id_token
  if (!token) {
    throw new Error('SSO provider did not return an access token.')
  }
  localStorage.setItem('access_token', token)
  if (data.id_token) {
    sessionStorage.setItem('analytics_sso_id_token', data.id_token)
  }
  return token
}

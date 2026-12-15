import { useEffect, useState } from 'react'
import { hrAnalyticsApi } from '../services/hrAnalyticsApi'
import { getKeycloakConfig, startKeycloakLogin } from '../services/ssoService'

export default function AnalyticsLogin({ onLogin, initialError = '' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showTokenMode, setShowTokenMode] = useState(false)
  const [rawToken, setRawToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [ssoLoading, setSsoLoading] = useState(false)
  const [error, setError] = useState(initialError)

  const keycloak = getKeycloakConfig()

  useEffect(() => {
    if (initialError) setError(initialError)
  }, [initialError])

  async function handleCredentialSubmit(event) {
    event.preventDefault()
    setError('')
    if (!email.trim() || !password) {
      setError('Enter your institutional email and password.')
      return
    }
    setLoading(true)
    try {
      const res = await hrAnalyticsApi.login(email.trim(), password)
      onLogin(res.profile || { email: email.trim() })
    } catch (err) {
      setError(err.message || 'Sign in failed.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSsoClick() {
    setError('')
    setSsoLoading(true)
    try {
      await startKeycloakLogin()
    } catch (err) {
      setError(err.message || 'Unable to start Keycloak SSO.')
      setSsoLoading(false)
    }
  }

  async function handleTokenSubmit(event) {
    event.preventDefault()
    const clean = rawToken.trim().replace(/^Bearer\s+/i, '')
    if (!clean) {
      setError('Paste a valid Bearer JWT token.')
      return
    }
    setLoading(true)
    setError('')
    localStorage.setItem('access_token', clean)
    try {
      const me = await hrAnalyticsApi.me()
      onLogin(me)
    } catch (err) {
      hrAnalyticsApi.logout()
      setError(err.message || 'Invalid or unauthorized token.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24, background: 'radial-gradient(circle at top, #131f3a 0%, #060912 70%)',
    }}>
      <section style={{
        width: '100%', maxWidth: 420, padding: '32px 28px', borderRadius: 18,
        background: 'var(--surface)', border: '1px solid var(--border-2)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
      }}>
        <div style={{ marginBottom: 22 }}>
          <span style={{
            display: 'inline-block', fontSize: 10.5, fontWeight: 700, letterSpacing: 1.1,
            textTransform: 'uppercase', color: '#a5b4fc', background: 'var(--indigo-dim)',
            border: '1px solid var(--border-accent)', padding: '3px 9px', borderRadius: 999,
            marginBottom: 10,
          }}>
            PBAS HR &amp; Executive Analytics
          </span>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)', marginBottom: 6 }}>
            Sign in to Analytics Portal
          </h1>
          <p style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.5 }}>
            Confidential appraisal intelligence restricted to Super Admin–authorized leadership and HR accounts.
          </p>
        </div>

        {keycloak.isConfigured && (
          <div style={{ marginBottom: 18 }}>
            <button
              type="button"
              onClick={handleSsoClick}
              disabled={ssoLoading}
              style={{
                width: '100%', padding: '11px 16px', borderRadius: 10,
                border: '1px solid rgba(99,102,241,0.45)',
                background: 'rgba(99,102,241,0.16)', color: '#c7d2fe',
                fontSize: 13.5, fontWeight: 700, cursor: 'pointer',
                opacity: ssoLoading ? 0.65 : 1,
              }}
            >
              {ssoLoading ? 'Redirecting to DYPIU SSO…' : 'Sign in with DYPIU SSO (Keycloak)'}
            </button>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10, marginTop: 14,
              fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: 0.8,
            }}>
              <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              <span>or institutional credentials</span>
              <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            </div>
          </div>
        )}

        {!showTokenMode ? (
          <form onSubmit={handleCredentialSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
              Institutional Email
              <input
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError('') }}
                placeholder="hr@dypiu.ac.in or admin@demo.dypiu.ac.in"
                autoComplete="username"
                style={{
                  padding: '10px 12px', borderRadius: 9, fontSize: 13, color: 'var(--text-1)',
                  background: 'var(--bg-2)', border: '1px solid var(--border-2)', outline: 'none',
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError('') }}
                placeholder="Enter your password"
                autoComplete="current-password"
                style={{
                  padding: '10px 12px', borderRadius: 9, fontSize: 13, color: 'var(--text-1)',
                  background: 'var(--bg-2)', border: '1px solid var(--border-2)', outline: 'none',
                }}
              />
            </label>

            {error && (
              <div style={{
                padding: '9px 12px', borderRadius: 8, fontSize: 12, color: '#fca5a5',
                background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.3)',
              }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 4, padding: '11px 16px', borderRadius: 10, border: 'none',
                background: 'linear-gradient(135deg, #6366f1, #3b82f6)', color: '#fff',
                fontSize: 13.5, fontWeight: 700, opacity: loading ? 0.65 : 1,
                boxShadow: 'var(--shadow-indigo)',
              }}
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleTokenSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
              Access Token (JWT)
              <textarea
                value={rawToken}
                onChange={(e) => { setRawToken(e.target.value); setError('') }}
                placeholder="Bearer eyJhbGciOi..."
                rows={4}
                style={{
                  padding: '10px 12px', borderRadius: 9, fontSize: 12, color: 'var(--text-1)',
                  background: 'var(--bg-2)', border: '1px solid var(--border-2)', outline: 'none',
                  fontFamily: 'monospace', resize: 'vertical',
                }}
              />
            </label>
            {error && (
              <div style={{
                padding: '9px 12px', borderRadius: 8, fontSize: 12, color: '#fca5a5',
                background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.3)',
              }}>
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '11px 16px', borderRadius: 10, border: 'none',
                background: 'linear-gradient(135deg, #6366f1, #3b82f6)', color: '#fff',
                fontSize: 13.5, fontWeight: 700, opacity: loading ? 0.65 : 1,
              }}
            >
              {loading ? 'Verifying Token…' : 'Continue with Token'}
            </button>
          </form>
        )}

        <div style={{ marginTop: 18, textAlign: 'center' }}>
          <button
            type="button"
            onClick={() => { setShowTokenMode((v) => !v); setError('') }}
            style={{
              background: 'none', border: 'none', color: 'var(--text-2)',
              fontSize: 11.5, textDecoration: 'underline',
            }}
          >
            {showTokenMode ? 'Use Email & Password instead' : 'Advanced: Sign in with existing JWT token'}
          </button>
        </div>
      </section>
    </main>
  )
}

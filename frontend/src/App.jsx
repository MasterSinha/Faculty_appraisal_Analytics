import { useEffect, useState } from 'react'
import AnalyticsLogin from './pages/AnalyticsLogin'
import ResearchAnalyticsDashboard from './pages/ResearchAnalyticsDashboard'
import { hrAnalyticsApi } from './services/hrAnalyticsApi'
import './App.css'

function App() {
  const [authState, setAuthState] = useState({ checked: false, authenticated: false, profile: null })

  useEffect(() => {
    let cancelled = false

    // Support optional SSO / portal handoff via ?token=...
    const params = new URLSearchParams(window.location.search)
    const handoffToken = params.get('token')
    if (handoffToken) {
      localStorage.setItem('access_token', handoffToken.trim())
      params.delete('token')
      const cleanUrl = window.location.pathname + (params.toString() ? `?${params}` : '')
      window.history.replaceState({}, '', cleanUrl)
    }

    hrAnalyticsApi.me()
      .then((me) => {
        if (cancelled) return
        let saved = {}
        try { saved = JSON.parse(localStorage.getItem('analytics_profile') || '{}') } catch {}
        setAuthState({ checked: true, authenticated: true, profile: { ...saved, ...me } })
      })
      .catch(() => {
        if (cancelled) return
        setAuthState({ checked: true, authenticated: false, profile: null })
      })

    return () => { cancelled = true }
  }, [])

  function handleLogin(profile) {
    setAuthState({ checked: true, authenticated: true, profile })
  }

  function handleLogout() {
    hrAnalyticsApi.logout()
    setAuthState({ checked: true, authenticated: false, profile: null })
  }

  if (!authState.checked) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--bg)', color: 'var(--text-2)', fontSize: 13,
      }}>
        Verifying session…
      </div>
    )
  }

  if (!authState.authenticated) {
    return <AnalyticsLogin onLogin={handleLogin} />
  }

  return <ResearchAnalyticsDashboard user={authState.profile} onLogout={handleLogout} />
}

export default App

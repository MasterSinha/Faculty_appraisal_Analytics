const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || ''

function authHeaders(extra = {}) {
  const token = localStorage.getItem('access_token') || localStorage.getItem('token') || ''
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

async function handleJson(res, fallbackMsg) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((d) => d.msg || JSON.stringify(d)).join('; ')
      : data.detail
    throw new Error(detail || `${fallbackMsg} (HTTP ${res.status})`)
  }
  return data
}

export const customAnalyticsApi = {
  async getMetadata() {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/metadata`, {
      headers: authHeaders(),
    })
    return handleJson(res, 'Failed to load Custom Analytics metadata')
  },

  async preview(spec, academicYear = '') {
    const qs = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : ''
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/preview${qs}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(spec),
    })
    return handleJson(res, 'Failed to preview custom chart')
  },

  async listWidgets(academicYear = '') {
    const params = new URLSearchParams({ include_data: 'true' })
    if (academicYear) params.set('academic_year', academicYear)
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/widgets?${params.toString()}`, {
      headers: authHeaders(),
    })
    return handleJson(res, 'Failed to load custom dashboard widgets')
  },

  async createWidget(payload) {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/widgets`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    })
    return handleJson(res, 'Failed to save custom chart')
  },

  async updateWidget(id, payload) {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/widgets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    })
    return handleJson(res, 'Failed to update custom chart')
  },

  async deleteWidget(id) {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/widgets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    return handleJson(res, 'Failed to delete custom chart')
  },

  async reorderWidgets(orderedIds) {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/widgets/reorder`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ordered_ids: orderedIds }),
    })
    return handleJson(res, 'Failed to reorder widgets')
  },

  async exportCsv(title, spec, academicYear = '') {
    const qs = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : ''
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/export-csv${qs}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ title, spec }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.detail || `CSV export failed (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const slug = (title || 'custom_chart').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 50)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `PBAS_${slug}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },

  async getLlmStatus() {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/llm-status`, {
      headers: authHeaders(),
    })
    return handleJson(res, 'Failed to check Local LLM status')
  },

  async aiDraftChart(prompt) {
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/custom/ai-draft-chart`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prompt }),
    })
    return handleJson(res, 'Failed to draft chart from prompt')
  },
}

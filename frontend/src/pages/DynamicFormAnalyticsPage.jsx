import { useCallback, useEffect, useState } from 'react'
import { hrAnalyticsApi } from '../services/hrAnalyticsApi'
import HorizontalBarChart from '../components/research-analytics/charts/HorizontalBarChart'
import HrEmployeeDossierDrawer from '../components/hr-analytics/HrEmployeeDossierDrawer'

export default function DynamicFormAnalyticsPage() {
  const [filters, setFilters] = useState({ academic_year: '', form_family: '' })
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState('')
  const [error, setError] = useState('')
  const [drawerEmail, setDrawerEmail] = useState('')

  const loadReport = useCallback(async (f = filters) => {
    setLoading(true)
    setError('')
    try {
      const data = await hrAnalyticsApi.getDynamicFormsReport(f)
      setReport(data)
      if (!f.academic_year && data.academic_year) {
        setFilters((prev) => ({
          ...prev,
          academic_year: data.academic_year,
          form_family: prev.form_family || data.selected_form?.form_family || '',
        }))
      }
    } catch (err) {
      setError(err.message || 'Unable to load Dynamic Form Analytics.')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    const t = setTimeout(() => { loadReport(filters) }, 120)
    return () => clearTimeout(t)
  }, [filters.academic_year, filters.form_family])

  async function handleExport(fmt) {
    setExporting(fmt)
    try {
      await hrAnalyticsApi.exportDynamicFormsReport(fmt, {
        academic_year: filters.academic_year || report?.academic_year,
        form_family: filters.form_family || report?.selected_form?.form_family,
      })
    } catch (err) {
      setError(err.message || 'Export failed.')
    } finally {
      setExporting('')
    }
  }

  const kpis = report?.kpis || {}
  const catalog = report?.forms_catalog || []
  const sections = report?.sections_summary || []
  const parts = report?.parts_summary || []
  const matrix = report?.faculty_matrix || []
  const sel = report?.selected_form
  const years = report?.available_years || []

  const cardStyle = {
    background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 18,
  }
  const selectStyle = {
    padding: '7px 11px', borderRadius: 8, fontSize: 12, color: 'var(--text-1)',
    background: 'var(--surface-2)', border: '1px solid var(--border-2)', outline: 'none',
  }

  return (
    <main style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', color: 'var(--text-1)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#d8b4fe', marginBottom: 4 }}>
            Dynamic Form Builder Intelligence · Live Database
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Dynamic Form Analytics</h1>
          <p style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
            Section-by-section scoring, completion rates, and faculty score matrices for admin-created custom appraisal schemas
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => loadReport(filters)}
            disabled={loading}
            style={{
              padding: '8px 13px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)',
            }}
          >
            {loading ? 'Refreshing…' : '↻ Refresh'}
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            disabled={Boolean(exporting) || !sel}
            style={{
              padding: '8px 13px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)',
            }}
          >
            {exporting === 'csv' ? 'Exporting…' : '⬇ Export Matrix CSV'}
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            disabled={Boolean(exporting) || !sel}
            style={{
              padding: '8px 15px', borderRadius: 8, fontSize: 12, fontWeight: 700, border: 'none',
              background: 'linear-gradient(135deg, #8b5cf6, #6366f1)', color: '#fff',
              boxShadow: 'var(--shadow-indigo)',
            }}
          >
            {exporting === 'xlsx' ? 'Building Excel…' : '⬇ Dynamic Form Excel (2 Sheets)'}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ ...cardStyle, padding: '12px 14px', marginBottom: 18, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={filters.academic_year || report?.academic_year || ''}
          onChange={(e) => setFilters((p) => ({ ...p, academic_year: e.target.value }))}
          style={selectStyle}
        >
          {years.map((y) => <option key={y} value={y}>AY {y}</option>)}
        </select>

        <select
          value={filters.form_family || sel?.form_family || ''}
          onChange={(e) => setFilters((p) => ({ ...p, form_family: e.target.value }))}
          style={{ ...selectStyle, minWidth: 260 }}
        >
          {catalog.map((c) => (
            <option key={c.form_family} value={c.form_family}>
              {c.label} ({c.schools.join(', ') || 'Unassigned'} · {c.section_count} sections)
            </option>
          ))}
          {catalog.length === 0 && <option value="">No custom dynamic forms configured</option>}
        </select>

        {sel?.schools?.length > 0 && (
          <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
            Assigned Schools: <strong style={{ color: '#d8b4fe' }}>{sel.schools.join(', ')}</strong>
          </span>
        )}
      </div>

      {error && (
        <div style={{
          padding: '12px 16px', borderRadius: 10, marginBottom: 16, fontSize: 12.5,
          background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5',
        }}>
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          { label: 'Assigned Faculty', value: kpis.total_faculty ?? 0, sub: `${kpis.submitted ?? 0} submitted · ${kpis.drafts ?? 0} draft`, color: '#a855f7' },
          { label: 'Active Sections', value: kpis.section_count ?? 0, sub: `Across ${parts.length} parts`, color: '#6366f1' },
          { label: 'Schema Max Marks', value: kpis.total_max_marks ?? 0, sub: 'True dynamic ceiling', color: '#3b82f6' },
          { label: 'Avg Final Score %', value: `${kpis.avg_pct ?? 0}%`, sub: 'Normalized to schema max', color: '#22c55e' },
          { label: 'Total Entries Filled', value: kpis.total_entries ?? 0, sub: 'Custom rows & matrix items', color: '#06b6d4' },
        ].map((c) => (
          <div key={c.label} style={{ ...cardStyle, padding: '14px 16px', borderTop: `3px solid ${c.color}` }}>
            <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 6 }}>{c.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, fontFamily: 'monospace' }}>{c.value}</div>
            <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 4 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {!sel && !loading ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 36, color: 'var(--text-2)' }}>
          No custom dynamic forms exist for AY {report?.academic_year || '—'}. Create and assign a custom schema in the Admin Panel Form Builder to see analytics here.
        </div>
      ) : (
        <>
          {/* Section Visual Charts */}
          <div className="chart-grid" style={{ marginBottom: 18 }}>
            <HorizontalBarChart
              title="Average score percentage by dynamic section"
              subtitle="Section performance (% of max marks)"
              rows={sections.map((s) => ({ label: `${s.part}: ${s.title}`, value: s.avg_pct }))}
              formatter={(v) => `${Number(v).toFixed(1)}%`}
              emptyMessage="No section scores yet"
            />
            <HorizontalBarChart
              title="Faculty completion rate by dynamic section"
              subtitle="Percentage of assigned faculty with entries"
              rows={sections.map((s) => ({ label: `${s.part}: ${s.title}`, value: s.completion_pct }))}
              formatter={(v) => `${Number(v).toFixed(0)}%`}
              emptyMessage="No section entries yet"
            />
          </div>

          {/* Part Rollup Cards */}
          {parts.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 18 }}>
              {parts.map((p) => (
                <div key={p.part} style={{
                  ...cardStyle, padding: '13px 15px',
                  borderLeft: `3px solid ${p.registrar_part ? '#f59e0b' : '#a855f7'}`,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{p.part}</strong>
                    {p.registrar_part && (
                      <span style={{ fontSize: 9.5, fontWeight: 700, color: '#fbbf24', padding: '2px 6px', borderRadius: 4, background: 'var(--amber-dim)' }}>
                        Registrar Only
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 6, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{p.section_count} section(s) · Max {p.max_marks}</span>
                    <strong style={{ color: 'var(--text-1)', fontFamily: 'monospace' }}>Avg {p.avg_score} ({p.avg_pct}%)</strong>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Section-by-Section Table */}
          <div style={{ ...cardStyle, marginBottom: 18 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Section-by-Section Analytics ({sections.length})</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    {['Part', 'Section Title', 'Type', 'Max Marks', 'Faculty Filled', 'Completion %', 'Entries', 'Avg Score', 'Highest', 'Avg %'].map((h) => (
                      <th key={h} style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sections.map((s) => (
                    <tr key={s.code} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px', fontWeight: 700, color: '#d8b4fe', whiteSpace: 'nowrap' }}>{s.part}</td>
                      <td style={{ padding: '8px', fontWeight: 600 }}>
                        {s.title}
                        {s.registrar_part && <span style={{ marginLeft: 6, fontSize: 9.5, color: '#fbbf24' }}>[Registrar]</span>}
                      </td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontSize: 11, color: 'var(--text-2)' }}>{s.field_type}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.max_marks}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.faculty_filled} / {kpis.total_faculty ?? 0}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.completion_pct}%</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.total_rows}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: 700 }}>{s.avg_score}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', color: '#22c55e' }}>{s.max_score_seen}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: 700, color: '#60a5fa' }}>{s.avg_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Faculty x Section Score Matrix */}
          <div style={cardStyle}>
            <div style={{ marginBottom: 12 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700 }}>Faculty × Section Score Matrix ({matrix.length})</h3>
              <p style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
                Click any faculty member to open their full individual HR Appraisal Dossier
              </p>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    <th style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>Faculty</th>
                    <th style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>Status</th>
                    {sections.map((s) => (
                      <th key={s.code} style={{ padding: '8px', fontSize: 10, textTransform: 'uppercase', maxWidth: 140 }}>
                        {s.title} <span style={{ color: '#a5b4fc' }}>(/{s.max_marks})</span>
                      </th>
                    ))}
                    <th style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>Proofs</th>
                    <th style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>Self / Max</th>
                    <th style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>Final %</th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.map((r) => (
                    <tr
                      key={r.email}
                      onClick={() => setDrawerEmail(r.email)}
                      style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                      title="Click to inspect individual HR Dossier"
                    >
                      <td style={{ padding: '9px 8px' }}>
                        <div style={{ fontWeight: 700, color: '#93c5fd' }}>{r.full_name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontFamily: 'monospace' }}>{r.email}</div>
                      </td>
                      <td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>
                        <span style={{ fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 5, background: 'var(--surface-3)' }}>
                          {r.status}
                        </span>
                      </td>
                      {sections.map((s) => (
                        <td key={s.code} style={{ padding: '9px 8px', fontFamily: 'monospace' }}>
                          {Number(r.section_scores?.[s.code] || 0).toFixed(1)}
                        </td>
                      ))}
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{r.proof_count}</td>
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                        {r.self_score.toFixed(1)} <span style={{ color: 'var(--text-2)' }}>/ {r.self_max}</span>
                      </td>
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace', fontWeight: 800, color: '#60a5fa' }}>
                        {r.final_pct > 0 ? `${r.final_pct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                  {!loading && matrix.length === 0 && (
                    <tr><td colSpan={sections.length + 5} style={{ padding: 24, textAlign: 'center', color: 'var(--text-2)' }}>No faculty records for this dynamic form in AY {report?.academic_year}.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <HrEmployeeDossierDrawer
        email={drawerEmail}
        academicYear={filters.academic_year || report?.academic_year}
        onClose={() => setDrawerEmail('')}
      />
    </main>
  )
}

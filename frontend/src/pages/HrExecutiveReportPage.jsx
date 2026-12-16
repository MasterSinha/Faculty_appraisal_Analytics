import { useCallback, useEffect, useState } from 'react'
import { hrAnalyticsApi } from '../services/hrAnalyticsApi'
import DonutChart from '../components/research-analytics/charts/DonutChart'
import HorizontalBarChart from '../components/research-analytics/charts/HorizontalBarChart'
import ComparisonTiles from '../components/research-analytics/charts/ComparisonTiles'
import HrEmployeeDossierDrawer from '../components/hr-analytics/HrEmployeeDossierDrawer'

const BAND_COLORS = {
  'Outstanding': '#22c55e',
  'Exceeds Expectations': '#3b82f6',
  'Meets Expectations': '#f59e0b',
  'Needs Improvement': '#ef4444',
  'Pending': '#64748b',
}

function fmtNum(val) {
  if (val === null || val === undefined) return '—'
  const n = Number(val)
  return Number.isFinite(n) && n > 0 ? n.toFixed(1) : '—'
}

function safeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function openPrintExecutivePdf(report) {
  const win = window.open('', '_blank', 'width=1100,height=850')
  if (!win) {
    alert('Please allow popups to generate the printable HR Executive PDF report.')
    return
  }
  const k = report.kpis || {}
  const yr = report.academic_year || 'All'
  const prev = report.previous_year || 'N/A'
  const teaching = report.teaching_scoreboard || []
  const nt = report.non_teaching_scoreboard || []
  const schools = report.schools_summary || []

  const html = `<!doctype html>
<html>
<head>
  <title>PBAS HR Executive Appraisal Report — AY ${safeHtml(yr)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 11px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #0f2942; }
    h2 { font-size: 13px; margin: 18px 0 8px; color: #0f2942; border-bottom: 1.5px solid #0f2942; padding-bottom: 3px; }
    .sub { color: #475569; margin-bottom: 14px; font-size: 11px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .kpi .l { font-size: 9.5px; color: #475569; text-transform: uppercase; font-weight: 700; }
    .kpi .v { font-size: 16px; font-weight: 800; color: #0f2942; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }
    th { background: #0f2942; color: #fff; font-weight: 700; }
    tr:nth-child(even) { background: #f8fafc; }
    .c { text-align: center; }
    .r { text-align: right; }
    .page-break { page-break-before: always; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>D. Y. Patil International University — HR Executive Appraisal Report</h1>
  <div class="sub">Academic Year: <strong>${safeHtml(yr)}</strong> | Comparison Year: <strong>${safeHtml(prev)}</strong> | Generated: ${safeHtml(new Date().toLocaleString())}</div>

  <div class="kpis">
    <div class="kpi"><div class="l">Teaching Completion</div><div class="v">${k.teaching_submitted || 0} / ${k.total_teaching || 0} (${k.teaching_completion_pct || 0}%)</div></div>
    <div class="kpi"><div class="l">Teaching Finalized (VC)</div><div class="v">${k.teaching_finalized || 0}</div></div>
    <div class="kpi"><div class="l">Avg Teaching Final %</div><div class="v">${k.avg_teaching_pct || 0}%</div></div>
    <div class="kpi"><div class="l">Non-Teaching Submitted</div><div class="v">${k.non_teaching_submitted || 0} / ${k.total_non_teaching || 0}</div></div>
  </div>

  <h2>1. School-Wise Summary (Built-in &amp; Dynamic Forms)</h2>
  <table>
    <thead><tr><th>School</th><th>Assigned Form</th><th class="c">Type</th><th class="c">Faculty</th><th class="c">Submitted</th><th class="c">Finalized</th><th class="r">Completion %</th><th class="r">Avg Final %</th></tr></thead>
    <tbody>
      ${schools.map(s => `<tr>
        <td><strong>${safeHtml(s.school)}</strong></td>
        <td>${safeHtml(s.form_label)}</td>
        <td class="c">${s.is_dynamic_form ? 'Dynamic' : 'Built-in'}</td>
        <td class="c">${s.total_faculty}</td>
        <td class="c">${s.submitted}</td>
        <td class="c">${s.finalized}</td>
        <td class="r">${s.completion_rate}%</td>
        <td class="r">${s.avg_final_pct}%</td>
      </tr>`).join('')}
    </tbody>
  </table>

  <h2>2. Teaching Faculty Master Scoreboard (${teaching.length})</h2>
  <table>
    <thead><tr>
      <th>Faculty</th><th>School / Dept</th><th>Form</th><th>Status</th>
      <th class="r">Self / Max</th><th class="r">HOD</th><th class="r">Director</th><th class="r">Dean</th><th class="r">Reg D</th><th class="r">VC</th>
      <th class="r">Final %</th><th>Band</th><th class="r">YoY</th>
    </tr></thead>
    <tbody>
      ${teaching.map(r => `<tr>
        <td><strong>${safeHtml(r.full_name)}</strong><br/><span>${safeHtml(r.email)}</span></td>
        <td>${safeHtml(r.school)}<br/><span>${safeHtml(r.department)}</span></td>
        <td>${r.is_dynamic_form ? 'Dynamic' : 'Built-in'}</td>
        <td>${safeHtml(r.status)}</td>
        <td class="r">${r.self_score.toFixed(1)} / ${r.self_max}</td>
        <td class="r">${fmtNum(r.hod_score)}</td>
        <td class="r">${fmtNum(r.director_score)}</td>
        <td class="r">${fmtNum(r.dean_score)}</td>
        <td class="r">${fmtNum(r.registrar_score)}</td>
        <td class="r">${fmtNum(r.vc_score)}</td>
        <td class="r"><strong>${r.final_pct}%</strong></td>
        <td>${safeHtml(r.band)}</td>
        <td class="r">${r.yoy_delta !== null && r.yoy_delta !== undefined ? (r.yoy_delta >= 0 ? `+${r.yoy_delta}` : r.yoy_delta) : '—'}</td>
      </tr>`).join('')}
    </tbody>
  </table>

  ${nt.length ? `
  <div class="page-break"></div>
  <h2>3. Non-Teaching Staff Appraisal Scoreboard (${nt.length})</h2>
  <table>
    <thead><tr><th>Staff Name</th><th>Department</th><th>Designation</th><th>Status</th><th class="r">Self</th><th class="r">RO</th><th class="r">Registrar</th><th class="r">VC</th><th class="r">Final</th><th class="r">YoY</th></tr></thead>
    <tbody>
      ${nt.map(r => `<tr>
        <td><strong>${safeHtml(r.full_name)}</strong><br/><span>${safeHtml(r.email)}</span></td>
        <td>${safeHtml(r.department)}</td>
        <td>${safeHtml(r.designation)}</td>
        <td>${safeHtml(r.status)}</td>
        <td class="r">${r.self_total.toFixed(1)}</td>
        <td class="r">${fmtNum(r.ro_total)}</td>
        <td class="r">${fmtNum(r.registrar_total)}</td>
        <td class="r">${fmtNum(r.vc_total)}</td>
        <td class="r"><strong>${r.final_score.toFixed(1)}</strong></td>
        <td class="r">${r.yoy_delta !== null && r.yoy_delta !== undefined ? (r.yoy_delta >= 0 ? `+${r.yoy_delta}` : r.yoy_delta) : '—'}</td>
      </tr>`).join('')}
    </tbody>
  </table>` : ''}

  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); }</script>
</body>
</html>`
  win.document.write(html)
  win.document.close()
}

export default function HrExecutiveReportPage({ mode = 'executive' }) {
  const [filters, setFilters] = useState({
    academic_year: '',
    school: 'all',
    form_family: 'all',
    band: 'all',
    search: '',
  })
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState('')
  const [error, setError] = useState('')
  const [drawerEmail, setDrawerEmail] = useState('')

  const loadReport = useCallback(async (f = filters) => {
    setLoading(true)
    setError('')
    try {
      const data = await hrAnalyticsApi.getExecutiveReport(f)
      setReport(data)
      if (!f.academic_year && data.academic_year) {
        setFilters((prev) => ({ ...prev, academic_year: data.academic_year }))
      }
    } catch (err) {
      setError(err.message || 'Unable to load HR Executive Report.')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    const t = setTimeout(() => { loadReport(filters) }, 160)
    return () => clearTimeout(t)
  }, [filters.academic_year, filters.school, filters.form_family, filters.band, filters.search])

  async function handleExport(fmt) {
    setExporting(fmt)
    try {
      await hrAnalyticsApi.exportReport(fmt, filters)
    } catch (err) {
      setError(err.message || 'Export failed')
    } finally {
      setExporting('')
    }
  }

  const kpis = report?.kpis || {}
  const teaching = report?.teaching_scoreboard || []
  const nonTeaching = report?.non_teaching_scoreboard || []
  const schoolsSummary = report?.schools_summary || []
  const formsSummary = report?.forms_summary || []
  const bottlenecks = report?.bottlenecks || []
  const nonSubmitters = report?.non_submitters || []
  const bands = report?.band_distribution || {}
  const yoy = report?.yoy_comparison || {}
  const opts = report?.filter_options || {}
  const years = report?.available_years || []

  const pageTitle = mode === 'non-teaching'
    ? 'Non-Teaching Staff Analytics'
    : mode === 'bottlenecks'
      ? 'Reviewer Bottlenecks & Pending Follow-Ups'
      : 'HR Executive Appraisal Report'

  const pageSub = mode === 'non-teaching'
    ? 'Complete Self → Reporting Officer → Registrar → VC scoreboard for non-teaching staff with YoY progression'
    : mode === 'bottlenecks'
      ? 'Live SLA wait-time tracking across every pending review tier plus non-submitters follow-up list'
      : `Unified multi-tier scoreboard across Standard, Creative & Dynamic Forms + Non-Teaching Staff (AY ${report?.academic_year || '—'})`

  const selectStyle = {
    padding: '7px 11px', borderRadius: 8, fontSize: 12, color: 'var(--text-1)',
    background: 'var(--surface-2)', border: '1px solid var(--border-2)', outline: 'none',
  }

  const cardStyle = {
    background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 18,
  }

  return (
    <main style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', color: 'var(--text-1)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#a5b4fc' }}>
              HR Decision Intelligence · Live Database
            </span>
            {report?.access_scope?.scope && report.access_scope.scope !== 'all' && (
              <span style={{
                fontSize: 10.5, fontWeight: 700, color: '#fcd34d',
                background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.35)',
                padding: '2px 8px', borderRadius: 999,
              }}>
                Scope: {report.access_scope.scope_label || report.access_scope.scope}
              </span>
            )}
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)', marginBottom: 4 }}>{pageTitle}</h1>
          <p style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{pageSub}</p>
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
            onClick={() => report && openPrintExecutivePdf(report)}
            disabled={!report}
            style={{
              padding: '8px 13px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              background: 'var(--purple-dim)', border: '1px solid rgba(168,85,247,0.35)', color: '#d8b4fe',
            }}
          >
            🖨 Print / PDF Report
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            disabled={Boolean(exporting)}
            style={{
              padding: '8px 13px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)',
            }}
          >
            {exporting === 'csv' ? 'Exporting…' : '⬇ Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            disabled={Boolean(exporting)}
            style={{
              padding: '8px 15px', borderRadius: 8, fontSize: 12, fontWeight: 700, border: 'none',
              background: 'linear-gradient(135deg, #6366f1, #3b82f6)', color: '#fff',
              boxShadow: 'var(--shadow-indigo)',
            }}
          >
            {exporting === 'xlsx' ? 'Building Excel…' : '⬇ HR Excel Pack (4 Sheets)'}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{
        ...cardStyle, padding: '12px 14px', marginBottom: 18,
        display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center',
      }}>
        <select
          value={filters.academic_year}
          onChange={(e) => setFilters((p) => ({ ...p, academic_year: e.target.value }))}
          style={selectStyle}
        >
          {years.map((y) => <option key={y} value={y}>AY {y}</option>)}
        </select>

        <select
          value={filters.school}
          onChange={(e) => setFilters((p) => ({ ...p, school: e.target.value }))}
          style={selectStyle}
        >
          <option value="all">All Schools</option>
          {(opts.schools || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        {mode === 'executive' && (
          <>
            <select
              value={filters.form_family}
              onChange={(e) => setFilters((p) => ({ ...p, form_family: e.target.value }))}
              style={selectStyle}
            >
              <option value="all">All Forms (Built-in + Dynamic)</option>
              {(opts.form_families || []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.is_custom ? `[Dynamic] ${f.label}` : f.label}
                </option>
              ))}
            </select>

            <select
              value={filters.band}
              onChange={(e) => setFilters((p) => ({ ...p, band: e.target.value }))}
              style={selectStyle}
            >
              <option value="all">All Performance Bands</option>
              {Object.keys(BAND_COLORS).map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </>
        )}

        <input
          value={filters.search}
          onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
          placeholder="Search name, email, employee ID…"
          style={{ ...selectStyle, flex: 1, minWidth: 210 }}
        />

        {(filters.school !== 'all' || filters.form_family !== 'all' || filters.band !== 'all' || filters.search) && (
          <button
            type="button"
            onClick={() => setFilters((p) => ({ ...p, school: 'all', form_family: 'all', band: 'all', search: '' }))}
            style={{
              padding: '7px 11px', borderRadius: 8, fontSize: 11.5, fontWeight: 600,
              background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5',
            }}
          >
            Reset
          </button>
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          { label: 'Teaching Submitted', value: `${kpis.teaching_submitted ?? 0} / ${kpis.total_teaching ?? 0}`, sub: `${kpis.teaching_completion_pct ?? 0}% completion`, color: '#3b82f6' },
          { label: 'Finalized (VC Approved)', value: kpis.teaching_finalized ?? 0, sub: `Avg Final: ${kpis.avg_teaching_pct ?? 0}%`, color: '#22c55e' },
          { label: 'Dynamic Forms', value: `${kpis.dynamic_form_submitted ?? 0} / ${kpis.dynamic_form_count ?? 0}`, sub: 'Custom schema appraisals', color: '#a855f7' },
          { label: 'Non-Teaching Staff', value: `${kpis.non_teaching_submitted ?? 0} / ${kpis.total_non_teaching ?? 0}`, sub: `${kpis.non_teaching_finalized ?? 0} finalized`, color: '#06b6d4' },
          { label: 'Pending Bottlenecks', value: kpis.total_bottlenecks ?? 0, sub: `${kpis.total_non_submitters ?? 0} not yet submitted`, color: '#f59e0b' },
          { label: 'Score Variance Flags', value: kpis.variance_alerts ?? 0, sub: 'Self vs Reviewer gap >=15%', color: '#ef4444' },
        ].map((c) => (
          <div key={c.label} style={{ ...cardStyle, padding: '14px 16px', borderTop: `3px solid ${c.color}` }}>
            <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 6 }}>{c.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)', fontFamily: 'monospace' }}>{c.value}</div>
            <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 4 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* EXECUTIVE MODE */}
      {mode === 'executive' && (
        <>
          {/* Interactive Executive Visual Charts */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 14, marginBottom: 18 }}>
            <DonutChart
              title="Performance band distribution"
              subtitle="Teaching faculty rating split"
              rows={Object.keys(BAND_COLORS)
                .map((label) => ({ label, value: Number(bands[label] || 0) }))
                .filter((row) => row.value > 0)}
              emptyMessage="No scored appraisals yet"
            />
            <HorizontalBarChart
              title="School-wise average final score (%)"
              subtitle="Normalized across built-in & dynamic forms"
              rows={schoolsSummary
                .filter((s) => s.avg_final_pct > 0)
                .sort((a, b) => b.avg_final_pct - a.avg_final_pct)
                .map((s) => ({
                  label: s.is_dynamic_form ? `${s.school} [Dynamic]` : s.school,
                  value: s.avg_final_pct,
                }))}
              formatter={(v) => `${Number(v).toFixed(1)}%`}
              emptyMessage="No school scores recorded"
            />
            <HorizontalBarChart
              title="School-wise submission completion (%)"
              subtitle="Submitted vs total faculty per school"
              rows={schoolsSummary.map((s) => ({
                label: s.school,
                value: s.completion_rate,
              }))}
              formatter={(v) => `${Number(v).toFixed(0)}%`}
              emptyMessage="No school completion data"
            />
            <DonutChart
              title="Appraisals by form family"
              subtitle="Built-in vs Dynamic Form coverage"
              rows={formsSummary.map((f) => ({
                label: f.is_custom ? `[Dynamic] ${f.label}` : f.label,
                value: f.total_faculty,
              }))}
              emptyMessage="No form family data"
            />
          </div>

          {yoy.comparable_count > 0 && (
            <ComparisonTiles
              title={`Year-over-Year progression (${yoy.previous_year || 'Prev'} → ${yoy.current_year || 'Current'})`}
              subtitle={`Based on ${yoy.comparable_count} faculty with scores in both cycles`}
              items={[
                { label: 'Improved YoY', value: yoy.improved_count, subtext: 'Delta > +0.5 pts', color: '#22c55e' },
                { label: 'Steady YoY', value: yoy.steady_count, subtext: 'Within ±0.5 pts', color: '#3b82f6' },
                { label: 'Declined YoY', value: yoy.declined_count, subtext: 'Delta < -0.5 pts', color: '#ef4444' },
                {
                  label: 'Average YoY Delta',
                  value: yoy.avg_delta >= 0 ? `+${yoy.avg_delta}` : `${yoy.avg_delta}`,
                  subtext: `${yoy.avg_previous_score} → ${yoy.avg_current_score} avg pts`,
                  color: yoy.avg_delta >= 0 ? '#22c55e' : '#f59e0b',
                },
              ]}
              style={{ marginBottom: 18 }}
            />
          )}

          {/* Performance Bands + Dynamic Forms Summary */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
            <div style={cardStyle}>
              <h3 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 12 }}>Performance Band Distribution</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {Object.entries(BAND_COLORS).map(([bLabel, bCol]) => {
                  const cnt = bands[bLabel] || 0
                  const pct = teaching.length ? Math.round((cnt / teaching.length) * 100) : 0
                  return (
                    <div key={bLabel}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                        <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>{bLabel}</span>
                        <span style={{ color: 'var(--text-2)', fontFamily: 'monospace' }}>{cnt} ({pct}%)</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 99, background: 'var(--surface-3)', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: bCol, borderRadius: 99 }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={cardStyle}>
              <h3 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 12 }}>Form Families (Built-in &amp; Dynamic Forms)</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {formsSummary.map((f) => (
                  <div key={f.form_family} style={{
                    padding: '10px 12px', borderRadius: 10,
                    background: f.is_custom ? 'var(--purple-dim)' : 'var(--surface-2)',
                    border: `1px solid ${f.is_custom ? 'rgba(168,85,247,0.35)' : 'var(--border)'}`,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 12.5 }}>{f.label}</strong>
                      <span style={{
                        fontSize: 9.5, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                        background: f.is_custom ? 'rgba(168,85,247,0.22)' : 'rgba(59,130,246,0.18)',
                        color: f.is_custom ? '#e9d5ff' : '#93c5fd',
                        textTransform: 'uppercase', whiteSpace: 'nowrap', flexShrink: 0,
                      }}>
                        {f.is_custom ? 'Dynamic Form' : 'Built-in'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 4, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                      <span>Schools: {f.schools?.join(', ') || '—'}</span>
                      <span style={{ fontFamily: 'monospace', color: 'var(--text-1)' }}>
                        {f.submitted}/{f.total_faculty} submitted · Avg {f.avg_pct}%
                      </span>
                    </div>
                  </div>
                ))}
                {formsSummary.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-2)' }}>No form data for selected filters.</div>}
              </div>
            </div>
          </div>

          {/* Teaching Master Scoreboard */}
          <div style={{ ...cardStyle, marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ fontSize: 14, fontWeight: 700 }}>Teaching Appraisal Master Scoreboard ({teaching.length})</h3>
                <p style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
                  Multi-tier Self → HOD → Director → Dean → Registrar Part D → VC scores · Click any row to open full HR Employee Dossier
                </p>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    {['Faculty', 'School / Form', 'Status', 'Self / Max', 'HOD', 'Dir', 'Dean', 'Reg D', 'VC', 'Final %', 'Band', 'YoY'].map((h) => (
                      <th key={h} style={{ padding: '8px 8px', fontWeight: 700, fontSize: 10.5, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teaching.map((r) => {
                    const bCol = BAND_COLORS[r.band] || '#64748b'
                    return (
                      <tr
                        key={r.email}
                        onClick={() => setDrawerEmail(r.email)}
                        title="Click to inspect full individual HR Dossier & reviewer remarks"
                        style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                      >
                        <td style={{ padding: '9px 8px' }}>
                          <div style={{ fontWeight: 700, color: '#93c5fd' }}>{r.full_name}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontFamily: 'monospace' }}>{r.email}</div>
                        </td>
                        <td style={{ padding: '9px 8px' }}>
                          <div style={{ fontWeight: 600 }}>{r.school} <span style={{ color: 'var(--text-2)', fontWeight: 400 }}>· {r.department}</span></div>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                            <span style={{
                              fontSize: 9.5, fontWeight: 700, padding: '1px 6px', borderRadius: 4,
                              background: r.is_dynamic_form ? 'var(--purple-dim)' : 'var(--surface-3)',
                              color: r.is_dynamic_form ? '#d8b4fe' : 'var(--text-2)',
                            }}>
                              {r.is_dynamic_form ? `Dynamic: ${r.form_label}` : r.form_label}
                            </span>
                            {r.is_dynamic_form && r.dynamic_parts?.map((dp, idx) => (
                              <span key={idx} style={{
                                fontSize: 9, padding: '1px 5px', borderRadius: 4,
                                background: 'rgba(255,255,255,0.05)', color: 'var(--text-2)', fontFamily: 'monospace',
                              }}>
                                {dp.part}: {Number(dp.score || 0).toFixed(0)}/{dp.max}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 5,
                            background: 'var(--surface-3)', color: 'var(--text-1)',
                          }}>
                            {r.status}
                          </span>
                          {r.days_pending > 0 && (
                            <div style={{ fontSize: 10, color: '#fbbf24', marginTop: 2 }}>{r.days_pending}d pending</div>
                          )}
                        </td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                          {r.self_score.toFixed(1)} <span style={{ color: 'var(--text-2)' }}>/ {r.self_max}</span>
                        </td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.hod_score)}</td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.director_score)}</td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.dean_score)}</td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.registrar_score)}</td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace', fontWeight: 700, color: '#60a5fa' }}>{fmtNum(r.vc_score)}</td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace', fontWeight: 800 }}>
                          {r.final_pct > 0 ? `${r.final_pct}%` : '—'}
                          {r.variance_flag && (
                            <div style={{ fontSize: 9.5, color: '#f87171', fontWeight: 700 }}>⚠ Gap {r.variance}</div>
                          )}
                        </td>
                        <td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                            background: `${bCol}22`, border: `1px solid ${bCol}55`, color: bCol,
                          }}>
                            {r.band}
                          </span>
                        </td>
                        <td style={{ padding: '9px 8px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                          {r.yoy_delta !== null && r.yoy_delta !== undefined ? (
                            <span style={{ color: r.yoy_delta >= 0 ? '#22c55e' : '#f87171', fontWeight: 700 }}>
                              {r.yoy_delta >= 0 ? `▲ +${r.yoy_delta}` : `▼ ${r.yoy_delta}`}
                            </span>
                          ) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                  {!loading && teaching.length === 0 && (
                    <tr><td colSpan={12} style={{ padding: 24, textAlign: 'center', color: 'var(--text-2)' }}>No teaching records match the current filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* School-Wise Executive Rollup */}
          <div style={cardStyle}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>School-Wise Executive Rollup</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    {['School', 'Assigned Form', 'Faculty', 'Submitted', 'Finalized', 'Completion %', 'Avg Self', 'Avg Final', 'Avg %'].map((h) => (
                      <th key={h} style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {schoolsSummary.map((s) => (
                    <tr key={s.school} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px', fontWeight: 700 }}>{s.school}</td>
                      <td style={{ padding: '8px' }}>
                        {s.form_label}{' '}
                        {s.is_dynamic_form && <span style={{ fontSize: 9.5, color: '#d8b4fe', fontWeight: 700 }}>[Dynamic]</span>}
                      </td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.total_faculty}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.submitted}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', color: '#22c55e' }}>{s.finalized}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.completion_rate}%</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace' }}>{s.avg_self_score}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: 700 }}>{s.avg_final_score}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: 700, color: '#60a5fa' }}>{s.avg_final_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* NON-TEACHING MODE */}
      {mode === 'non-teaching' && (
        <div style={cardStyle}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
            Non-Teaching Staff Scoreboard ({nonTeaching.length})
          </h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                  {['Staff Member', 'Department / Designation', 'Status', 'Self', 'RO', 'Registrar', 'VC', 'Final', 'YoY', 'Wait Days'].map((h) => (
                    <th key={h} style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {nonTeaching.map((r) => (
                  <tr
                    key={r.email}
                    onClick={() => setDrawerEmail(r.email)}
                    title="Click to inspect full Non-Teaching HR Dossier & remarks"
                    style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                  >
                    <td style={{ padding: '9px 8px' }}>
                      <div style={{ fontWeight: 700, color: '#93c5fd' }}>{r.full_name}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontFamily: 'monospace' }}>{r.email}</div>
                    </td>
                    <td style={{ padding: '9px 8px' }}>
                      <div>{r.department}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-2)' }}>{r.designation}</div>
                    </td>
                    <td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 5, background: 'var(--surface-3)', whiteSpace: 'nowrap' }}>
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{r.self_total.toFixed(1)}</td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.ro_total)}</td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.registrar_total)}</td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{fmtNum(r.vc_total)}</td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace', fontWeight: 800, color: '#60a5fa' }}>{r.final_score.toFixed(1)}</td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>
                      {r.yoy_delta !== null && r.yoy_delta !== undefined ? (
                        <span style={{ color: r.yoy_delta >= 0 ? '#22c55e' : '#f87171', fontWeight: 700 }}>
                          {r.yoy_delta >= 0 ? `▲ +${r.yoy_delta}` : `▼ ${r.yoy_delta}`}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ padding: '9px 8px', fontFamily: 'monospace', color: r.days_pending > 7 ? '#f87171' : 'var(--text-2)' }}>
                      {r.days_pending > 0 ? `${r.days_pending}d` : '—'}
                    </td>
                  </tr>
                ))}
                {!loading && nonTeaching.length === 0 && (
                  <tr><td colSpan={10} style={{ padding: 24, textAlign: 'center', color: 'var(--text-2)' }}>No non-teaching staff records found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BOTTLENECKS & PENDING MODE */}
      {mode === 'bottlenecks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={cardStyle}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
              Pending Review Bottlenecks ({kpis.total_bottlenecks ?? 0} appraisals waiting)
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    {['Review Stage', 'School / Track', 'Pending Count', 'Avg Wait', 'Max Wait', 'Waiting Appraisees'].map((h) => (
                      <th key={h} style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bottlenecks.map((b, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '9px 8px', fontWeight: 700, color: '#fbbf24' }}>{b.stage}</td>
                      <td style={{ padding: '9px 8px' }}>{b.school}</td>
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace', fontWeight: 800 }}>{b.pending_count}</td>
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace' }}>{b.avg_days_waiting}d</td>
                      <td style={{ padding: '9px 8px', fontFamily: 'monospace', color: b.max_days_waiting >= 7 ? '#f87171' : 'var(--text-1)' }}>{b.max_days_waiting}d</td>
                      <td style={{ padding: '9px 8px', fontSize: 11, color: 'var(--text-2)' }}>
                        {b.members.map((m) => `${m.full_name} (${m.days_waiting}d)`).join(', ')}
                      </td>
                    </tr>
                  ))}
                  {!loading && bottlenecks.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#22c55e' }}>Zero pending review bottlenecks!</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div style={cardStyle}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
              Not Yet Submitted / Still in Draft ({nonSubmitters.length})
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                    {['Name', 'Email', 'School / Track', 'Department', 'Form', 'Status'].map((h) => (
                      <th key={h} style={{ padding: '8px', fontSize: 10.5, textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {nonSubmitters.map((ns) => (
                    <tr key={ns.email} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px', fontWeight: 700 }}>{ns.full_name}</td>
                      <td style={{ padding: '8px', fontFamily: 'monospace', fontSize: 11, color: 'var(--text-2)' }}>{ns.email}</td>
                      <td style={{ padding: '8px' }}>{ns.school}</td>
                      <td style={{ padding: '8px' }}>{ns.department}</td>
                      <td style={{ padding: '8px', fontSize: 11 }}>{ns.form_label}</td>
                      <td style={{ padding: '8px' }}>
                        <span style={{
                          fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                          background: ns.status === 'Draft' ? 'var(--amber-dim)' : 'var(--red-dim)',
                          color: ns.status === 'Draft' ? '#fbbf24' : '#f87171',
                        }}>
                          {ns.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!loading && nonSubmitters.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#22c55e' }}>100% submission completion!</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      <HrEmployeeDossierDrawer
        email={drawerEmail}
        academicYear={filters.academic_year || report?.academic_year}
        onClose={() => setDrawerEmail('')}
      />
    </main>
  )
}

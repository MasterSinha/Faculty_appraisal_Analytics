import { useEffect, useState } from 'react'
import { hrAnalyticsApi } from '../../services/hrAnalyticsApi'

function safeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function printIndividualDossier(dossier) {
  const win = window.open('', '_blank', 'width=900,height=780')
  if (!win) {
    alert('Please allow popups to print the HR Employee Dossier.')
    return
  }
  const p = dossier.profile || {}
  const sc = dossier.scores || {}
  const reviews = dossier.reviews || []
  const dynSecs = dossier.dynamic_sections || []
  const history = dossier.year_history || []

  const html = `<!doctype html>
<html>
<head>
  <title>HR Appraisal Dossier — ${safeHtml(p.full_name)} (AY ${safeHtml(dossier.academic_year)})</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #0f2942; }
    h2 { font-size: 13px; margin: 18px 0 8px; color: #0f2942; border-bottom: 1.5px solid #0f2942; padding-bottom: 3px; }
    .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin: 12px 0; }
    .meta div span { display: block; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; }
    .kpi .l { font-size: 10px; color: #475569; text-transform: uppercase; font-weight: 700; }
    .kpi .v { font-size: 16px; font-weight: 800; color: #0f2942; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #0f2942; color: #fff; }
    .r { text-align: right; }
  </style>
</head>
<body>
  <h1>D. Y. Patil International University — Individual HR Appraisal Dossier</h1>
  <div style="color:#475569">Academic Year: <strong>${safeHtml(dossier.academic_year)}</strong> | Form: <strong>${safeHtml(dossier.form_label)}</strong> | Status: <strong>${safeHtml(dossier.status)}</strong></div>

  <div class="meta">
    <div><span>Employee Name</span><strong>${safeHtml(p.full_name)}</strong></div>
    <div><span>Email</span>${safeHtml(p.email)}</div>
    <div><span>Employee ID</span>${safeHtml(p.employee_id || '—')}</div>
    <div><span>School / Track</span>${safeHtml(p.school)}</div>
    <div><span>Department</span>${safeHtml(p.department)}</div>
    <div><span>Designation</span>${safeHtml(p.designation)}</div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="l">Self Score</div><div class="v">${Number(sc.self_score || 0).toFixed(1)} / ${sc.self_max || 0}</div></div>
    <div class="kpi"><div class="l">Final Score</div><div class="v">${Number(sc.final_score || 0).toFixed(1)}</div></div>
    <div class="kpi"><div class="l">Final %</div><div class="v">${sc.final_pct || 0}%</div></div>
    <div class="kpi"><div class="l">Proof Files</div><div class="v">${dossier.proof_count || 0}</div></div>
  </div>

  ${dossier.is_dynamic_form && dynSecs.length ? `
    <h2>Dynamic Form Section Breakdown</h2>
    <table>
      <thead><tr><th>Part</th><th>Section</th><th>Type</th><th class="r">Entries</th><th class="r">Score</th><th class="r">Max</th></tr></thead>
      <tbody>
        ${dynSecs.map((s) => `<tr>
          <td>${safeHtml(s.part)}</td>
          <td>${safeHtml(s.title)}${s.registrar_part ? ' <em>(Registrar Only)</em>' : ''}</td>
          <td>${safeHtml(s.field_type)}</td>
          <td class="r">${s.row_count}</td>
          <td class="r"><strong>${Number(s.score || 0).toFixed(1)}</strong></td>
          <td class="r">${s.max_marks}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  ` : (p.staff_type === 'Teaching' ? `
    <h2>Part-Wise Score Summary</h2>
    <table>
      <thead><tr><th>Part A (Teaching)</th><th>Part B (Research)</th><th>Part C (Administration)</th><th>Part D (Registrar)</th></tr></thead>
      <tbody><tr>
        <td>${sc.part_a ?? '—'}</td><td>${sc.part_b ?? '—'}</td><td>${sc.part_c ?? '—'}</td><td>${sc.part_d ?? '—'}</td>
      </tr></tbody>
    </table>
  ` : '')}

  <h2>Reviewer Evaluations &amp; Remarks</h2>
  ${reviews.length ? `
    <table>
      <thead><tr><th>Reviewer Tier</th><th>Reviewer</th><th class="r">Score</th><th>Remarks</th></tr></thead>
      <tbody>
        ${reviews.map((rv) => `<tr>
          <td><strong>${safeHtml(rv.reviewer_role)}</strong></td>
          <td>${safeHtml(rv.reviewer_email || '—')}</td>
          <td class="r">${rv.total_score !== null && rv.total_score !== undefined ? Number(rv.total_score).toFixed(1) : '—'}</td>
          <td>${safeHtml(rv.remarks || 'No remarks recorded.')}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  ` : '<p>No reviewer evaluations recorded yet for this cycle.</p>'}

  ${history.length ? `
    <h2>Multi-Year Appraisal History</h2>
    <table>
      <thead><tr><th>Academic Year</th><th>Form</th><th>Status</th><th class="r">Self Score</th><th class="r">Final Score</th></tr></thead>
      <tbody>
        ${history.map((h) => `<tr>
          <td><strong>${safeHtml(h.academic_year)}</strong></td>
          <td>${safeHtml(h.form_label)}</td>
          <td>${safeHtml(h.status)}</td>
          <td class="r">${Number(h.self_score || 0).toFixed(1)}</td>
          <td class="r"><strong>${Number(h.final_score || 0).toFixed(1)}</strong></td>
        </tr>`).join('')}
      </tbody>
    </table>
  ` : ''}

  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); }</script>
</body>
</html>`
  win.document.write(html)
  win.document.close()
}

export default function HrEmployeeDossierDrawer({ email, academicYear, onClose }) {
  const [selectedYear, setSelectedYear] = useState(academicYear || '')
  const [dossier, setDossier] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setSelectedYear(academicYear || '')
  }, [email, academicYear])

  useEffect(() => {
    if (!email) return
    let active = true
    setLoading(true)
    setError('')
    hrAnalyticsApi.getEmployeeDossier(email, selectedYear)
      .then((data) => {
        if (!active) return
        setDossier(data)
      })
      .catch((err) => {
        if (!active) return
        setError(err.message || 'Unable to load HR dossier.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [email, selectedYear])

  if (!email) return null

  const p = dossier?.profile || {}
  const sc = dossier?.scores || {}
  const initials = (p.full_name || email).split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(2, 6, 23, 0.72)', backdropFilter: 'blur(4px)',
        display: 'flex', justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(620px, 95vw)', height: '100vh', overflowY: 'auto',
          background: 'var(--bg-1, #0b1120)', borderLeft: '1px solid var(--border-2)',
          padding: '22px 24px', color: 'var(--text-1)', boxShadow: '-12px 0 36px rgba(0,0,0,0.45)',
          display: 'flex', flexDirection: 'column', gap: 16,
        }}
      >
        {/* Top bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12, flexShrink: 0,
              background: 'linear-gradient(135deg, #6366f1, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 800, fontSize: 15, color: '#fff',
            }}>
              {initials}
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{p.full_name || email}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-2)', fontFamily: 'monospace' }}>{email}</div>
              <div style={{ fontSize: 11, color: '#a5b4fc', marginTop: 2 }}>
                {p.school || '—'} · {p.department || '—'} · {p.designation || '—'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dossier"
            style={{
              padding: '6px 10px', borderRadius: 8, fontSize: 13, fontWeight: 700,
              background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)',
            }}
          >
            ✕
          </button>
        </div>

        {/* Action & Year Switcher Strip */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {dossier?.available_years?.length > 0 && (
              <select
                value={selectedYear || dossier.academic_year}
                onChange={(e) => setSelectedYear(e.target.value)}
                style={{
                  padding: '6px 10px', borderRadius: 8, fontSize: 11.5,
                  background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)',
                }}
              >
                {dossier.available_years.map((y) => <option key={y} value={y}>AY {y}</option>)}
              </select>
            )}
            {dossier?.form_label && (
              <span style={{
                fontSize: 10.5, fontWeight: 700, padding: '4px 8px', borderRadius: 6,
                background: dossier.is_dynamic_form ? 'var(--purple-dim)' : 'var(--surface-3)',
                color: dossier.is_dynamic_form ? '#d8b4fe' : 'var(--text-2)',
              }}>
                {dossier.is_dynamic_form ? `Dynamic: ${dossier.form_label}` : dossier.form_label}
              </span>
            )}
            {dossier?.status && (
              <span style={{
                fontSize: 10.5, fontWeight: 700, padding: '4px 8px', borderRadius: 6,
                background: 'rgba(59,130,246,0.16)', color: '#93c5fd',
              }}>
                {dossier.status}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!dossier}
            onClick={() => dossier && printIndividualDossier(dossier)}
            style={{
              padding: '6px 12px', borderRadius: 8, fontSize: 11.5, fontWeight: 700,
              background: 'linear-gradient(135deg, #6366f1, #3b82f6)', border: 'none', color: '#fff',
            }}
          >
            🖨 Print HR Dossier
          </button>
        </div>

        {loading && <div style={{ padding: 20, color: 'var(--text-2)', fontSize: 12.5 }}>Loading employee HR dossier…</div>}
        {error && (
          <div style={{
            padding: 12, borderRadius: 8, fontSize: 12,
            background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5',
          }}>
            {error}
          </div>
        )}

        {dossier && !loading && (
          <>
            {/* Score KPI Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[
                { l: 'Self Score', v: `${Number(sc.self_score || 0).toFixed(1)} / ${sc.self_max || 0}` },
                { l: 'Final Score', v: Number(sc.final_score || 0).toFixed(1) },
                { l: 'Final %', v: `${sc.final_pct || 0}%` },
                { l: 'Proof Docs', v: dossier.proof_count ?? 0 },
              ].map((k) => (
                <div key={k.l} style={{
                  padding: '10px 12px', borderRadius: 10,
                  background: 'var(--surface)', border: '1px solid var(--border)',
                }}>
                  <div style={{ fontSize: 10, color: 'var(--text-2)', textTransform: 'uppercase', fontWeight: 700 }}>{k.l}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, fontFamily: 'monospace', marginTop: 3 }}>{k.v}</div>
                </div>
              ))}
            </div>

            {/* Dynamic Form Sections OR Standard Parts */}
            {dossier.is_dynamic_form && dossier.dynamic_sections?.length > 0 ? (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
                  Dynamic Form Section Breakdown ({dossier.dynamic_sections.length} sections)
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 6px' }}>Part</th>
                      <th style={{ padding: '6px 6px' }}>Section</th>
                      <th style={{ padding: '6px 6px', textAlign: 'right' }}>Rows</th>
                      <th style={{ padding: '6px 6px', textAlign: 'right' }}>Score / Max</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dossier.dynamic_sections.map((s) => (
                      <tr key={s.code} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '7px 6px', fontWeight: 700, color: '#d8b4fe' }}>{s.part}</td>
                        <td style={{ padding: '7px 6px' }}>
                          {s.title}
                          {s.registrar_part && (
                            <span style={{ marginLeft: 5, fontSize: 9.5, color: '#fbbf24' }}>[Registrar]</span>
                          )}
                        </td>
                        <td style={{ padding: '7px 6px', textAlign: 'right', fontFamily: 'monospace' }}>{s.row_count}</td>
                        <td style={{ padding: '7px 6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                          {Number(s.score || 0).toFixed(1)} <span style={{ color: 'var(--text-2)', fontWeight: 400 }}>/ {s.max_marks}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : p.staff_type === 'Teaching' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {[
                  { l: 'Part A (Teaching)', v: sc.part_a },
                  { l: 'Part B (Research)', v: sc.part_b },
                  { l: 'Part C (Admin)', v: sc.part_c },
                  { l: 'Part D (Registrar)', v: sc.part_d },
                ].map((pt) => (
                  <div key={pt.l} style={{
                    padding: '9px 10px', borderRadius: 10,
                    background: 'var(--surface)', border: '1px solid var(--border)',
                  }}>
                    <div style={{ fontSize: 9.5, color: 'var(--text-2)', fontWeight: 700 }}>{pt.l}</div>
                    <div style={{ fontSize: 15, fontWeight: 800, fontFamily: 'monospace', marginTop: 2 }}>
                      {pt.v !== null && pt.v !== undefined ? Number(pt.v).toFixed(1) : '—'}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Reviewer Evaluations & Remarks */}
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
                Reviewer Chain &amp; Remarks ({dossier.reviews?.length || 0})
              </div>
              {dossier.reviews?.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {dossier.reviews.map((rv, idx) => (
                    <div key={idx} style={{
                      padding: '10px 12px', borderRadius: 9,
                      background: 'var(--surface-2)', border: '1px solid var(--border)',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <strong style={{ fontSize: 12, color: '#93c5fd' }}>{rv.reviewer_role}</strong>
                        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 12.5 }}>
                          {rv.total_score !== null && rv.total_score !== undefined ? `${Number(rv.total_score).toFixed(1)} pts` : '—'}
                        </span>
                      </div>
                      {rv.reviewer_email && (
                        <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontFamily: 'monospace', marginBottom: 4 }}>{rv.reviewer_email}</div>
                      )}
                      <div style={{ fontSize: 11.5, color: 'var(--text-1)', lineHeight: 1.45 }}>
                        {rv.remarks || <span style={{ color: 'var(--text-2)', fontStyle: 'italic' }}>No remarks entered.</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-2)' }}>No reviewer evaluations submitted yet for AY {dossier.academic_year}.</div>
              )}
            </div>

            {/* Multi-Year History */}
            {dossier.year_history?.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>Multi-Year Appraisal History</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                      <th style={{ padding: '6px' }}>Academic Year</th>
                      <th style={{ padding: '6px' }}>Status</th>
                      <th style={{ padding: '6px', textAlign: 'right' }}>Self</th>
                      <th style={{ padding: '6px', textAlign: 'right' }}>Final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dossier.year_history.map((h) => (
                      <tr key={h.academic_year} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '7px 6px', fontWeight: 700 }}>{h.academic_year}</td>
                        <td style={{ padding: '7px 6px' }}>{h.status}</td>
                        <td style={{ padding: '7px 6px', textAlign: 'right', fontFamily: 'monospace' }}>{Number(h.self_score || 0).toFixed(1)}</td>
                        <td style={{ padding: '7px 6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#60a5fa' }}>{Number(h.final_score || 0).toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { customAnalyticsApi } from '../../services/customAnalyticsApi'
import CustomWidgetRenderer, { formatMetricValue } from './CustomWidgetRenderer'

const DEFAULT_SPEC = {
  dataset: 'teaching_appraisals',
  chart_type: 'bar',
  group_by: 'school',
  metric: 'avg_final_pct',
  filters: {
    academic_year: '',
    school: '',
    department: '',
    form_family: '',
    band: '',
    status: '',
  },
  sort_by: 'value_desc',
  limit: 12,
}

export default function ChartBuilderModal({
  open,
  metadata,
  editingWidget,
  initialTemplate,
  onClose,
  onSaved,
}) {
  const datasets = metadata?.datasets || []
  const chartTypes = metadata?.chart_types || []
  const sortOptions = metadata?.sort_options || []
  const filterOpts = metadata?.filter_options || {}
  const canPublishShared = Boolean(metadata?.permissions?.can_publish_shared)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState(canPublishShared ? 'shared' : 'private')
  const [layoutWidth, setLayoutWidth] = useState('half')
  const [spec, setSpec] = useState(DEFAULT_SPEC)

  const [previewData, setPreviewData] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    if (!open) return
    setSaveError('')
    setPreviewError('')
    if (editingWidget) {
      setTitle(editingWidget.title || '')
      setDescription(editingWidget.description || '')
      setVisibility(editingWidget.visibility || (canPublishShared ? 'shared' : 'private'))
      setLayoutWidth(editingWidget.layout_width || 'half')
      setSpec({
        ...DEFAULT_SPEC,
        ...(editingWidget.spec || {}),
        filters: { ...DEFAULT_SPEC.filters, ...((editingWidget.spec || {}).filters || {}) },
      })
    } else if (initialTemplate) {
      setTitle(initialTemplate.title || '')
      setDescription(initialTemplate.description || '')
      setVisibility(canPublishShared ? 'shared' : 'private')
      setLayoutWidth(initialTemplate.layout_width || 'half')
      setSpec({
        ...DEFAULT_SPEC,
        ...(initialTemplate.spec || {}),
        filters: { ...DEFAULT_SPEC.filters, ...((initialTemplate.spec || {}).filters || {}) },
      })
    } else {
      setTitle('Custom Appraisal Graph')
      setDescription('')
      setVisibility(canPublishShared ? 'shared' : 'private')
      setLayoutWidth('half')
      setSpec({
        ...DEFAULT_SPEC,
        filters: { ...DEFAULT_SPEC.filters, academic_year: filterOpts.default_year || '' },
      })
    }
  }, [open, editingWidget, initialTemplate, canPublishShared, filterOpts.default_year])

  const activeDataset = useMemo(
    () => datasets.find((d) => d.key === spec.dataset) || datasets[0] || null,
    [datasets, spec.dataset],
  )

  function handleDatasetChange(newDsKey) {
    const ds = datasets.find((d) => d.key === newDsKey)
    if (!ds) return
    const nextGroup = ds.dimensions[0]?.key || 'school'
    const nextMetric = ds.metrics[0]?.key || 'count'
    setSpec((prev) => ({
      ...prev,
      dataset: newDsKey,
      group_by: nextGroup,
      metric: nextMetric,
      filters: { ...DEFAULT_SPEC.filters, academic_year: prev.filters.academic_year || '' },
    }))
  }

  // Real-time debounced live preview whenever spec changes
  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setPreviewLoading(true)
      setPreviewError('')
      try {
        const res = await customAnalyticsApi.preview(spec)
        if (!cancelled) setPreviewData(res)
      } catch (err) {
        if (!cancelled) {
          setPreviewData(null)
          setPreviewError(err.message || 'Unable to generate chart preview.')
        }
      } finally {
        if (!cancelled) setPreviewLoading(false)
      }
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, spec])

  if (!open) return null

  async function handleSave(e) {
    e.preventDefault()
    setSaveError('')
    if (!title.trim() || title.trim().length < 2) {
      setSaveError('Please enter a chart title (at least 2 characters).')
      return
    }
    setSaving(true)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        spec,
        visibility: canPublishShared ? visibility : 'private',
        layout_width: layoutWidth,
        is_pinned: true,
      }
      const saved = editingWidget
        ? await customAnalyticsApi.updateWidget(editingWidget.id, payload)
        : await customAnalyticsApi.createWidget(payload)
      onSaved(saved, Boolean(editingWidget))
      onClose()
    } catch (err) {
      setSaveError(err.message || 'Failed to save widget.')
    } finally {
      setSaving(false)
    }
  }

  const inputStyle = {
    width: '100%', padding: '8px 10px', borderRadius: 8, fontSize: 12.5,
    color: 'var(--text-1)', background: 'var(--bg-2)',
    border: '1px solid var(--border-2)', outline: 'none', boxSizing: 'border-box',
  }

  const labelStyle = {
    display: 'flex', flexDirection: 'column', gap: 5,
    fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)',
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Custom Chart Builder"
      style={{
        position: 'fixed', inset: 0, zIndex: 1200,
        background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        width: '100%', maxWidth: 1080, maxHeight: '92vh', overflow: 'hidden',
        borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--border-2)',
        boxShadow: '0 24px 80px rgba(0,0,0,0.65)',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Modal Header */}
        <div style={{
          padding: '16px 22px', borderBottom: '1px solid var(--border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
        }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#22d3ee' }}>
              PowerBI-Lite Chart Studio
            </div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-1)', marginTop: 2 }}>
              {editingWidget ? 'Edit Custom Graph' : 'Create Custom Graph'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-2)',
              cursor: 'pointer',
            }}
          >
            ✕ Close
          </button>
        </div>

        {/* Split Body */}
        <form
          onSubmit={handleSave}
          style={{
            display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(360px, 1.15fr)',
            overflowY: 'auto', flex: 1,
          }}
        >
          {/* Left Controls */}
          <div style={{
            padding: '18px 20px', borderRight: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column', gap: 13, overflowY: 'auto',
          }}>
            <label style={labelStyle}>
              Graph Title *
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Average Final % by School (2026-27)"
                maxLength={160}
                style={inputStyle}
                required
              />
            </label>

            <label style={labelStyle}>
              Subtitle / Description
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional context shown under the graph title"
                maxLength={400}
                style={inputStyle}
              />
            </label>

            <label style={labelStyle}>
              Data Source (Dataset)
              <select
                value={spec.dataset}
                onChange={(e) => handleDatasetChange(e.target.value)}
                style={inputStyle}
              >
                {datasets.map((d) => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
              </select>
            </label>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>
                Visualization Type
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {chartTypes.map((ct) => {
                  const active = spec.chart_type === ct.key
                  return (
                    <button
                      key={ct.key}
                      type="button"
                      onClick={() => setSpec((p) => ({ ...p, chart_type: ct.key }))}
                      style={{
                        padding: '7px 8px', borderRadius: 8, fontSize: 11.5, fontWeight: 700,
                        cursor: 'pointer',
                        background: active ? 'rgba(34,211,238,0.18)' : 'var(--bg-2)',
                        border: `1px solid ${active ? 'rgba(34,211,238,0.6)' : 'var(--border-2)'}`,
                        color: active ? '#22d3ee' : 'var(--text-2)',
                      }}
                    >
                      {ct.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                Group By (X-Axis)
                <select
                  value={spec.group_by}
                  onChange={(e) => setSpec((p) => ({ ...p, group_by: e.target.value }))}
                  style={inputStyle}
                >
                  {(activeDataset?.dimensions || []).map((dim) => (
                    <option key={dim.key} value={dim.key}>{dim.label}</option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Metric (Y-Axis)
                <select
                  value={spec.metric}
                  onChange={(e) => setSpec((p) => ({ ...p, metric: e.target.value }))}
                  style={inputStyle}
                >
                  {(activeDataset?.metrics || []).map((m) => (
                    <option key={m.key} value={m.key}>{m.label}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Filters */}
            <div style={{
              padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.025)',
              border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10,
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-3)' }}>
                Filters &amp; Ordering
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label style={labelStyle}>
                  Academic Year
                  <select
                    value={spec.filters.academic_year || ''}
                    disabled={spec.group_by === 'academic_year'}
                    onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, academic_year: e.target.value } }))}
                    style={inputStyle}
                  >
                    <option value="">Latest / All</option>
                    {(filterOpts.academic_years || []).map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </label>

                <label style={labelStyle}>
                  School Filter
                  <select
                    value={spec.filters.school || ''}
                    disabled={spec.dataset === 'non_teaching_appraisals'}
                    onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, school: e.target.value } }))}
                    style={inputStyle}
                  >
                    <option value="">All Allowed Schools</option>
                    {(filterOpts.schools || []).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 10 }}>
                <label style={labelStyle}>
                  Sort Order
                  <select
                    value={spec.sort_by}
                    onChange={(e) => setSpec((p) => ({ ...p, sort_by: e.target.value }))}
                    style={inputStyle}
                  >
                    {sortOptions.map((o) => (
                      <option key={o.key} value={o.key}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label style={labelStyle}>
                  Max Bars
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={spec.limit}
                    onChange={(e) => setSpec((p) => ({ ...p, limit: Math.max(1, Math.min(50, Number(e.target.value) || 12)) }))}
                    style={inputStyle}
                  />
                </label>
              </div>
            </div>

            {/* Layout & Visibility */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                Card Width
                <select value={layoutWidth} onChange={(e) => setLayoutWidth(e.target.value)} style={inputStyle}>
                  <option value="half">Half Width (2 per row)</option>
                  <option value="full">Full Width (Wide)</option>
                </select>
              </label>

              <label style={labelStyle}>
                Visibility
                <select
                  value={canPublishShared ? visibility : 'private'}
                  disabled={!canPublishShared}
                  onChange={(e) => setVisibility(e.target.value)}
                  style={inputStyle}
                >
                  {canPublishShared && <option value="shared">Shared (All Analytics Users)</option>}
                  <option value="private">Private (Only Me)</option>
                </select>
              </label>
            </div>

            {saveError && (
              <div style={{
                padding: '9px 12px', borderRadius: 8, fontSize: 12, color: '#fca5a5',
                background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.35)',
              }}>
                {saveError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '9px 14px', borderRadius: 9, fontSize: 12.5, fontWeight: 600,
                  background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-2)',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{
                  padding: '9px 18px', borderRadius: 9, border: 'none', fontSize: 12.5, fontWeight: 700,
                  background: 'linear-gradient(135deg, #06b6d4, #6366f1)', color: '#fff',
                  cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.65 : 1,
                }}
              >
                {saving ? 'Saving…' : (editingWidget ? 'Save Changes' : 'Save & Pin to Dashboard')}
              </button>
            </div>
          </div>

          {/* Right Live Preview */}
          <div style={{
            padding: '18px 22px', background: 'rgba(6, 9, 18, 0.45)',
            display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#a5b4fc' }}>
                  Live Database Preview
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)', marginTop: 2 }}>
                  {title.trim() || 'Untitled Graph'}
                </div>
                {description.trim() && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>{description.trim()}</div>
                )}
              </div>
              <button
                type="button"
                disabled={!previewData || previewLoading}
                onClick={() => customAnalyticsApi.exportCsv(title || 'Custom_Chart', spec)}
                style={{
                  padding: '6px 11px', borderRadius: 7, fontSize: 11.5, fontWeight: 700,
                  background: 'rgba(34,211,238,0.12)', border: '1px solid rgba(34,211,238,0.35)',
                  color: '#22d3ee', cursor: 'pointer',
                }}
              >
                ⬇ Export CSV
              </button>
            </div>

            <div style={{
              padding: 18, borderRadius: 14, background: 'var(--surface)',
              border: '1px solid var(--border-2)', minHeight: 250,
              display: 'flex', flexDirection: 'column', justifyContent: 'center',
            }}>
              {previewLoading ? (
                <div style={{ textAlign: 'center', color: 'var(--text-2)', fontSize: 12.5 }}>Running scoped query…</div>
              ) : previewError ? (
                <div style={{
                  padding: '12px 14px', borderRadius: 9, fontSize: 12, color: '#fca5a5',
                  background: 'var(--red-dim)', border: '1px solid rgba(239,68,68,0.3)',
                }}>
                  {previewError}
                </div>
              ) : (
                <CustomWidgetRenderer data={previewData} chartType={spec.chart_type} />
              )}
            </div>

            {previewData?.summary && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', fontWeight: 700 }}>Overall</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#22d3ee', marginTop: 2 }}>
                    {formatMetricValue(previewData.summary.overall_value, previewData.unit)}
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', fontWeight: 700 }}>Records</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-1)', marginTop: 2 }}>
                    {previewData.summary.total_records}
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', fontWeight: 700 }}>Cycle / Scope</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#a5b4fc', marginTop: 5 }}>
                    {previewData.academic_year || '—'} · {previewData.access_scope?.scope_label || 'All'}
                  </div>
                </div>
              </div>
            )}

            {/* Starter Templates Quick-Load */}
            {!editingWidget && (metadata?.templates || []).length > 0 && (
              <div style={{ marginTop: 2 }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-3)', marginBottom: 8 }}>
                  Quick-Start Templates
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(metadata.templates || []).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setTitle(tpl.title)
                        setDescription(tpl.description)
                        setLayoutWidth(tpl.layout_width || 'half')
                        setSpec({
                          ...DEFAULT_SPEC,
                          ...tpl.spec,
                          filters: { ...DEFAULT_SPEC.filters, ...(tpl.spec.filters || {}) },
                        })
                      }}
                      style={{
                        padding: '5px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600,
                        background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.3)',
                        color: '#c7d2fe', cursor: 'pointer',
                      }}
                    >
                      + {tpl.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

import { useState } from 'react'

const PALETTE = [
  '#6366f1', '#06b6d4', '#22c55e', '#f59e0b',
  '#a855f7', '#ec4899', '#14b8a6', '#3b82f6',
  '#ef4444', '#84cc16', '#f97316', '#8b5cf6',
]

export function formatMetricValue(val, unit = 'count') {
  const n = Number(val || 0)
  if (!Number.isFinite(n)) return '0'
  if (unit === '%') return `${n.toFixed(1)}%`
  if (unit === 'currency') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
      notation: n >= 100000 ? 'compact' : 'standard',
    }).format(n)
  }
  if (unit === 'days') return `${n.toFixed(1)}d`
  if (unit === 'score') return n.toFixed(1)
  return Number.isInteger(n) ? new Intl.NumberFormat('en-IN').format(n) : n.toFixed(1)
}

function VerticalBarView({ series, unit }) {
  const [hovered, setHovered] = useState(null)
  const maxVal = Math.max(...series.map((s) => Number(s.value || 0)), 1)
  const height = 190
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{
        display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around',
        gap: 8, height: height + 36, padding: '20px 6px 6px',
        borderBottom: '1px solid var(--border)',
      }}>
        {series.map((item, i) => {
          const val = Number(item.value || 0)
          const pct = Math.max(4, Math.round((val / maxVal) * 100))
          const color = PALETTE[i % PALETTE.length]
          const isHov = hovered === i
          return (
            <div
              key={`${item.label}-${i}`}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              style={{
                flex: 1, minWidth: 32, maxWidth: 82, height: '100%',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end',
                cursor: 'pointer',
              }}
              title={`${item.label}: ${formatMetricValue(val, unit)} (${item.count} records)`}
            >
              <span style={{
                fontSize: 10.5, fontWeight: 700, marginBottom: 4,
                color: isHov ? '#fff' : 'var(--text-2)', whiteSpace: 'nowrap',
              }}>
                {formatMetricValue(val, unit)}
              </span>
              <div style={{
                width: '72%', height: `${pct}%`, minHeight: 6,
                borderRadius: '6px 6px 2px 2px',
                background: `linear-gradient(180deg, ${color}, ${color}99)`,
                boxShadow: isHov ? `0 0 16px ${color}66` : 'none',
                opacity: hovered === null || isHov ? 1 : 0.45,
                transition: 'all 0.18s ease',
              }} />
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-around', gap: 6 }}>
        {series.map((item, i) => (
          <div
            key={`${item.label}-lbl-${i}`}
            style={{
              flex: 1, minWidth: 32, maxWidth: 82, textAlign: 'center',
              fontSize: 10.5, color: hovered === i ? 'var(--text-1)' : 'var(--text-3)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              fontWeight: hovered === i ? 700 : 500,
            }}
            title={item.label}
          >
            {item.label}
          </div>
        ))}
      </div>
    </div>
  )
}

function HorizontalBarView({ series, unit }) {
  const maxVal = Math.max(...series.map((s) => Number(s.value || 0)), 1)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {series.map((item, i) => {
        const val = Number(item.value || 0)
        const pct = Math.max(2, Math.round((val / maxVal) * 100))
        const color = PALETTE[i % PALETTE.length]
        return (
          <div key={`${item.label}-${i}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 12 }}>
              <span style={{
                color: 'var(--text-1)', fontWeight: 600,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }} title={item.label}>
                {item.label}
              </span>
              <span style={{ color: 'var(--text-2)', fontWeight: 700, whiteSpace: 'nowrap', fontSize: 11.5 }}>
                {formatMetricValue(val, unit)}{' '}
                <span style={{ color: 'var(--text-3)', fontWeight: 500, fontSize: 10.5 }}>({item.count})</span>
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
              <div style={{
                width: `${pct}%`, height: '100%', borderRadius: 999,
                background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                transition: 'width 0.35s ease',
              }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function DonutView({ series, unit }) {
  const [hovered, setHovered] = useState(null)
  const positive = series.filter((s) => Number(s.value || 0) > 0)
  if (positive.length === 0) {
    return <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 12 }}>No positive values to chart.</div>
  }
  const total = positive.reduce((acc, s) => acc + Number(s.value || 0), 0) || 1
  const R = 60
  const r = 36
  const cx = 76
  const cy = 76
  const TAU = 2 * Math.PI

  let accAngle = -Math.PI / 2
  const arcs = positive.map((item, i) => {
    const val = Number(item.value || 0)
    const frac = val / total
    const start = accAngle
    const end = start + Math.min(frac * TAU, TAU - 0.0001)
    accAngle = end
    const x1 = cx + R * Math.cos(start)
    const y1 = cy + R * Math.sin(start)
    const x2 = cx + R * Math.cos(end)
    const y2 = cy + R * Math.sin(end)
    const ix1 = cx + r * Math.cos(end)
    const iy1 = cy + r * Math.sin(end)
    const ix2 = cx + r * Math.cos(start)
    const iy2 = cy + r * Math.sin(start)
    const large = frac > 0.5 ? 1 : 0
    const d = `M ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${r} ${r} 0 ${large} 0 ${ix2} ${iy2} Z`
    return { d, color: PALETTE[i % PALETTE.length], item, frac }
  })

  const active = hovered !== null ? arcs[hovered] : null

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width="152" height="152" viewBox="0 0 152 152" style={{ flexShrink: 0 }}>
        {arcs.map((a, i) => (
          <path
            key={i}
            d={a.d}
            fill={a.color}
            opacity={hovered === null || hovered === i ? 1 : 0.35}
            style={{ cursor: 'pointer', transition: 'opacity 0.15s' }}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fill="var(--text-1)" fontSize="13.5" fontWeight="800">
          {active ? formatMetricValue(active.item.value, unit) : formatMetricValue(total, unit)}
        </text>
        <text x={cx} y={cy + 13} textAnchor="middle" fill="var(--text-3)" fontSize="9.5" fontWeight="600">
          {active ? `${Math.round(active.frac * 100)}%` : `${positive.length} groups`}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {arcs.map((a, i) => (
          <div
            key={i}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
              padding: '4px 8px', borderRadius: 6, cursor: 'pointer',
              background: hovered === i ? 'rgba(255,255,255,0.06)' : 'transparent',
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: a.color, flexShrink: 0 }} />
              <span style={{ color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {a.item.label}
              </span>
            </div>
            <span style={{ color: 'var(--text-2)', fontWeight: 700, whiteSpace: 'nowrap', fontSize: 11.5 }}>
              {formatMetricValue(a.item.value, unit)} · {Math.round(a.frac * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function LineTrendView({ series, unit }) {
  const [hovered, setHovered] = useState(null)
  const W = 460
  const H = 190
  const padL = 52
  const padR = 24
  const padT = 26
  const padB = 34
  const innerPadX = 28
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const usableW = Math.max(plotW - innerPadX * 2, 1)

  const vals = series.map((s) => Number(s.value || 0))
  const maxVal = Math.max(...vals, 1)
  const minVal = Math.min(...vals, 0)
  const span = Math.max(maxVal - minVal, 1)

  const points = series.map((s, i) => {
    const x = series.length === 1
      ? padL + plotW / 2
      : padL + innerPadX + (i / (series.length - 1)) * usableW
    const y = padT + plotH - ((Number(s.value || 0) - minVal) / span) * plotH
    return { x, y, item: s }
  })

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaD = points.length > 1
    ? `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
    : ''

  return (
    <div style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 210, overflow: 'visible' }}>
        <defs>
          <linearGradient id="customLineArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((frac) => {
          const y = padT + plotH - frac * plotH
          const tickVal = minVal + frac * span
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="var(--text-3)" fontSize="9.5">
                {formatMetricValue(tickVal, unit)}
              </text>
            </g>
          )
        })}

        {areaD && <path d={areaD} fill="url(#customLineArea)" />}
        {points.length > 1 && (
          <path d={pathD} fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {points.map((p, i) => {
          const isHov = hovered === i
          return (
            <g
              key={i}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            >
              <circle cx={p.x} cy={p.y} r={isHov ? 6 : 4.5} fill="#22d3ee" stroke="#0f172a" strokeWidth="2" />
              <text x={p.x} y={p.y - 10} textAnchor="middle" fill={isHov ? '#fff' : '#a5f3fc'} fontSize="10" fontWeight="700">
                {formatMetricValue(p.item.value, unit)}
              </text>
              <text x={p.x} y={H - 10} textAnchor="middle" fill="var(--text-3)" fontSize="10">
                {String(p.item.label).slice(0, 14)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function KpiView({ data }) {
  const summary = data?.summary || {}
  const series = data?.series || []
  const top = series[0]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '8px 4px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.7, color: 'var(--text-3)' }}>
            {data?.metric_label || 'Overall Metric'}
          </div>
          <div style={{ fontSize: 38, fontWeight: 900, color: '#22d3ee', lineHeight: 1.1, marginTop: 4 }}>
            {formatMetricValue(summary.overall_value, data?.unit)}
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 11.5, color: 'var(--text-2)' }}>
          <div><strong>{summary.total_records || 0}</strong> records analyzed</div>
          <div><strong>{summary.group_count || 0}</strong> groups · AY {data?.academic_year || '—'}</div>
        </div>
      </div>

      {top && (
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8,
        }}>
          {series.slice(0, 4).map((s, idx) => (
            <div key={idx} style={{
              padding: '9px 11px', borderRadius: 9,
              background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border)',
            }}>
              <div style={{ fontSize: 10.5, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {s.label}
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE[idx % PALETTE.length], marginTop: 3 }}>
                {formatMetricValue(s.value, data?.unit)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function TableView({ series, data }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border-2)', color: 'var(--text-3)', textAlign: 'left' }}>
            <th style={{ padding: '7px 8px', fontWeight: 700, textTransform: 'uppercase', fontSize: 10.5 }}>
              {(data?.group_by || 'Group').replace(/_/g, ' ')}
            </th>
            <th style={{ padding: '7px 8px', fontWeight: 700, textTransform: 'uppercase', fontSize: 10.5, textAlign: 'right' }}>
              {data?.metric_label || 'Value'}
            </th>
            <th style={{ padding: '7px 8px', fontWeight: 700, textTransform: 'uppercase', fontSize: 10.5, textAlign: 'right' }}>
              Records
            </th>
          </tr>
        </thead>
        <tbody>
          {series.map((s, i) => (
            <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '7px 8px', color: 'var(--text-1)', fontWeight: 600 }}>{s.label}</td>
              <td style={{ padding: '7px 8px', color: '#a5f3fc', fontWeight: 700, textAlign: 'right' }}>
                {formatMetricValue(s.value, data?.unit)}
              </td>
              <td style={{ padding: '7px 8px', color: 'var(--text-2)', textAlign: 'right' }}>{s.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function CustomWidgetRenderer({ data, chartType }) {
  const series = data?.series || []
  const effectiveType = chartType || data?.chart_type || 'bar'
  const unit = data?.unit || 'count'

  if (!data) {
    return <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 12.5 }}>No chart data loaded yet.</div>
  }

  if (series.length === 0) {
    return (
      <div style={{ padding: '32px 12px', textAlign: 'center', color: 'var(--text-3)', fontSize: 12.5 }}>
        No matching records found for the current filters &amp; scope.
      </div>
    )
  }

  if (effectiveType === 'horizontal_bar') return <HorizontalBarView series={series} unit={unit} />
  if (effectiveType === 'donut') return <DonutView series={series} unit={unit} />
  if (effectiveType === 'line') return <LineTrendView series={series} unit={unit} />
  if (effectiveType === 'kpi') return <KpiView data={data} />
  if (effectiveType === 'table') return <TableView series={series} data={data} />
  return <VerticalBarView series={series} unit={unit} />
}

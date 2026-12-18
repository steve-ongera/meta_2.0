// Draws the analysis on top of the uploaded chart. Coordinates are in screenshot pixels (SVG viewBox),
// so the drawing always lines up with the picture at any size. Elements appear step by step.
const C = { bull: '#0E7C66', bear: '#BF3A30', amber: '#C98A10', ink: '#16212C' }
const seg = (x1, y1, x2, y2) => `M${x1} ${y1}L${x2} ${y2}`
const money = (v) => (v == null ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 5 }))

export default function ChartOverlay({ image, data, step }) {
  if (!data) return null
  const { width: W, height: H } = data
  const fs = Math.max(11, W / 70)
  const sw = Math.max(1.5, W / 520)
  const trade = data.trade
  const dim = (used) => (trade && !used ? 0.4 : 1)
  const cls = (n) => `ov ${step >= n ? 'on' : ''}`

  return (
    <div className="chart-wrap">
      <img src={image} alt="Chart screenshot" />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="chart-svg">
        {/* 1. liquidity */}
        <g className={cls(1)}>
          {data.liquidity.map((l, i) => (
            <g key={`l${i}`} opacity={dim(l.used)}>
              <path className="draw" d={seg(l.x1, l.y, l.x2, l.y)} stroke={C.amber} strokeWidth={l.used ? sw * 1.6 : sw}
                fill="none" pathLength="1" style={{ transitionDelay: `${i * 90}ms` }} />
              <text x={l.x1} y={l.y - fs * 0.35} fontSize={fs} fill={C.amber} fontWeight="700">
                {l.role === 'target' ? 'target liquidity' : `${l.side === 'buy' ? 'BSL' : 'SSL'}${l.eq ? ' (equal)' : ''}`}
              </text>
              {l.sx != null && (
                <g>
                  <circle className="pulse" cx={l.sx} cy={l.sy} r={fs * 0.6} fill="none" stroke={C.amber} strokeWidth={sw} />
                  <circle cx={l.sx} cy={l.sy} r={fs * 0.22} fill={C.amber} />
                  {l.used && <text x={l.sx + fs * 0.8} y={l.sy + (l.side === 'buy' ? -fs * 0.6 : fs * 1.3)} fontSize={fs} fill={C.amber} fontWeight="700">sweep</text>}
                </g>
              )}
            </g>
          ))}
        </g>

        {/* 2. break of structure */}
        <g className={cls(2)}>
          {data.bos.map((b, i) => {
            const col = b.dir === 'bull' ? C.bull : C.bear
            return (
              <g key={`b${i}`} opacity={dim(b.used)}>
                <path className="draw" d={seg(b.x1, b.y, b.x2, b.y)} stroke={col} strokeWidth={b.used ? sw * 1.8 : sw}
                  fill="none" pathLength="1" style={{ transitionDelay: `${i * 90}ms` }} />
                <text x={(b.x1 + b.x2) / 2} y={b.y + (b.dir === 'bull' ? -fs * 0.4 : fs * 1.1)} fontSize={fs} fill={col}
                  textAnchor="middle" fontWeight="700">BOS</text>
              </g>
            )
          })}
        </g>

        {/* 3. fair value gaps */}
        <g className={cls(3)}>
          {data.fvg.map((f, i) => {
            const col = f.dir === 'bull' ? C.bull : C.bear
            return (
              <g key={`f${i}`} opacity={dim(f.used)} className="fvg">
                <rect x={f.x1} y={Math.min(f.y1, f.y2)} width={Math.max(f.x2 - f.x1, 4)}
                  height={Math.max(Math.abs(f.y2 - f.y1), 2)} fill={col} fillOpacity={f.used ? 0.34 : 0.2}
                  stroke={col} strokeWidth={f.used ? sw * 1.6 : sw * 0.8} />
                <text x={f.x1 + 4} y={Math.min(f.y1, f.y2) - fs * 0.25} fontSize={fs} fill={col} fontWeight="700">
                  FVG{f.state === 'tapped' ? ' (tapped)' : ''}{f.used ? ' - entry zone' : ''}
                </text>
              </g>
            )
          })}
        </g>

        {/* 4. entry, stop, target + the plan with its reasons */}
        {trade && (
          <g className={cls(4)}>
            {(() => {
              const col = trade.direction === 'buy' ? C.bull : C.bear
              const w = trade.x2 - trade.x1
              const p = trade.prices
              const sell = trade.direction === 'sell'

              const lines = [
                { t: `${trade.label}${p ? '  ' + money(p.entry) : ''}`, c: C.amber, b: true },
                { t: `Stop loss${p ? '  ' + money(p.stop) : ''}`, c: C.bear, b: true },
                { t: `Take profit${p ? '  ' + money(p.tp) : ''}`, c: C.bull, b: true },
                ...(trade.notes || []).map((t) => ({ t: `- ${t}`, c: C.ink, b: false })),
              ]
              const lh = fs * 1.5
              const bw = Math.max(W * 0.34, fs * 24)
              const bh = lines.length * lh + fs
              const bx = W * 0.02
              const by = sell ? Math.min(H * 0.62, H - bh - fs) : H * 0.1

              return (
                <>
                  <rect className="reveal" x={trade.x1} y={Math.min(trade.entry_y, trade.tp_y)} width={w}
                    height={Math.abs(trade.tp_y - trade.entry_y)} fill={C.bull} fillOpacity="0.12" />
                  <rect className="reveal" x={trade.x1} y={Math.min(trade.entry_y, trade.stop_y)} width={w}
                    height={Math.abs(trade.stop_y - trade.entry_y)} fill={C.bear} fillOpacity="0.14" />
                  <path className="draw" d={seg(trade.x1, trade.tp_y, trade.x2, trade.tp_y)} stroke={C.bull} strokeWidth={sw * 1.8} fill="none" pathLength="1" />
                  <path className="draw" d={seg(trade.x1, trade.stop_y, trade.x2, trade.stop_y)} stroke={C.bear} strokeWidth={sw * 1.8} fill="none" pathLength="1" style={{ transitionDelay: '200ms' }} />
                  <path className="draw" d={seg(trade.x1, trade.entry_y, trade.x2, trade.entry_y)} stroke={C.amber} strokeWidth={sw * 2.2} fill="none" pathLength="1" style={{ transitionDelay: '400ms' }} />

                  <text x={trade.x2} y={trade.tp_y - fs * 0.4} fontSize={fs * 1.1} fill={C.bull} textAnchor="end" fontWeight="800">
                    TAKE PROFIT{p ? `  ${money(p.tp)}` : ''}
                  </text>
                  <text x={trade.x2} y={trade.stop_y + (sell ? -fs * 0.4 : fs * 1.3)} fontSize={fs * 1.1} fill={C.bear} textAnchor="end" fontWeight="800">
                    STOP LOSS{p ? `  ${money(p.stop)}` : ''}
                  </text>
                  <text x={trade.x2} y={trade.entry_y + (sell ? fs * 1.3 : -fs * 0.4)} fontSize={fs * 1.1} fill={C.amber} textAnchor="end" fontWeight="800">
                    {trade.label}{p ? `  ${money(p.entry)}` : ''}
                  </text>

                  {/* numbered entry marker */}
                  <circle cx={trade.x1} cy={trade.entry_y} r={fs * 0.9} fill={C.amber} stroke="#fff" strokeWidth={sw} />
                  <text x={trade.x1} y={trade.entry_y + fs * 0.35} fontSize={fs * 1.1} fill="#fff" textAnchor="middle" fontWeight="800">1</text>
                  <circle cx={trade.last_x} cy={trade.entry_y} r={fs * 0.55} fill={col} stroke="#fff" strokeWidth={sw} className="pulse-dot" />

                  {/* the plan and why */}
                  <g>
                    <rect x={bx} y={by} width={bw} height={bh} rx={fs * 0.5} fill="#fff" fillOpacity="0.93"
                      stroke={col} strokeWidth={sw} />
                    <text x={bx + fs * 0.7} y={by + fs * 1.1} fontSize={fs * 0.8} fill={C.ink} fontWeight="700" opacity="0.6">
                      TRADE PLAN (1 = entry point)
                    </text>
                    {lines.map((l, i) => (
                      <text key={i} x={bx + fs * 0.7} y={by + fs * 1.1 + (i + 1) * lh} fontSize={fs * 0.95}
                        fill={l.c} fontWeight={l.b ? 800 : 500}>{l.t}</text>
                    ))}
                  </g>
                </>
              )
            })()}
          </g>
        )}
      </svg>
    </div>
  )
}
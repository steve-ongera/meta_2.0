import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getReports, listAnalyses, updateAnalysis } from '../services/api'

function Curve({ points }) {
  if (points.length < 2) return <p className="empty">Mark at least two outcomes to see your R curve.</p>
  const W = 640, H = 170, pad = 24
  const ys = points.map((p) => p.r)
  const min = Math.min(0, ...ys), max = Math.max(0, ...ys), span = max - min || 1
  const X = (i) => pad + (i / (points.length - 1)) * (W - pad * 2)
  const Y = (v) => H - pad - ((v - min) / span) * (H - pad * 2)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(p.r)}`).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="curve" role="img" aria-label="Cumulative R">
      <line x1={pad} x2={W - pad} y1={Y(0)} y2={Y(0)} stroke="#C5CCD3" strokeDasharray="4 4" />
      <path d={d} fill="none" stroke="#1F4E79" strokeWidth="2.5" />
      <text x={W - pad} y={Y(points.at(-1).r) - 8} textAnchor="end" fontSize="13" fontWeight="700" fill="#1F4E79">
        {points.at(-1).r > 0 ? '+' : ''}{points.at(-1).r}R
      </text>
    </svg>
  )
}

export default function Reports() {
  const [rep, setRep] = useState(null)
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const load = () => {
    getReports().then(setRep).catch((e) => setError(e.message))
    listAnalyses().then(setRows).catch(() => {})
  }
  useEffect(load, [])

  const setOutcome = async (a, outcome) => { await updateAnalysis(a.id, { outcome }); load() }
  const fmt = (v, s = '') => (v == null ? 'n/a' : `${v}${s}`)

  return (
    <div className="page">
      <h1 className="page-title">Reports</h1>
      {error && <p className="error">{error}</p>}
      {rep && (
        <>
          <div className="tiles">
            <div className="tile"><b>{fmt(rep.win_rate, '%')}</b><span>Win rate ({rep.wins}W / {rep.losses}L)</span></div>
            <div className="tile"><b>{fmt(rep.profit_factor)}</b><span>Profit factor</span></div>
            <div className="tile"><b>{rep.net_r > 0 ? '+' : ''}{rep.net_r}R</b><span>Net result</span></div>
            <div className="tile"><b>{rep.signals} / {rep.analyses}</b><span>Plans / analyses</span></div>
            <div className="tile"><b>{rep.avg_confidence}%</b><span>Average confidence</span></div>
            <div className="tile"><b>{rep.avg_ms} ms</b><span>Average analysis time</span></div>
          </div>
          <section className="card"><h2>Cumulative result (R)</h2><Curve points={rep.curve} /></section>
          {rep.by_symbol.length > 0 && (
            <section className="card">
              <h2>By symbol</h2>
              <table className="table"><thead><tr><th>Symbol</th><th>Closed</th><th>Win rate</th></tr></thead>
                <tbody>{rep.by_symbol.map((s) => <tr key={s.symbol}><td>{s.symbol}</td><td>{s.n}</td><td>{fmt(s.win_rate, '%')}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </>
      )}
      <section className="card">
        <h2>History</h2>
        {rows.length === 0 ? <p className="empty">Nothing here yet.</p> : (
          <div className="scroll-x">
            <table className="table">
              <thead><tr><th>When</th><th>Symbol</th><th>Signal</th><th>Entry</th><th>SL</th><th>TP</th><th>R:R</th><th>Conf.</th><th>Outcome</th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/analysis/${a.id}`}>{new Date(a.created).toLocaleString()}</Link></td>
                    <td>{a.symbol || 'n/a'}</td>
                    <td><span className={`sig ${a.signal.toLowerCase()}`}>{a.signal}</span></td>
                    <td>{fmt(a.entry)}</td><td>{fmt(a.stop_loss)}</td><td>{fmt(a.take_profit)}</td>
                    <td>{fmt(a.rr)}</td><td>{a.confidence}%</td>
                    <td>
                      {a.signal === 'WAIT' ? 'n/a' : (
                        <select value={a.outcome} onChange={(e) => setOutcome(a, e.target.value)}>
                          {['pending', 'win', 'loss', 'breakeven', 'skipped'].map((o) => <option key={o}>{o}</option>)}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  deleteBacktest, getBacktest, getBacktestStats, getKnowledgeStatus, listBacktests, runBacktest, updateBacktest,
} from '../services/api'
import KnowledgeMeter from '../components/KnowledgeMeter.jsx'
import UploadSlot from '../components/UploadSlot.jsx'
import ChartOverlay from '../components/ChartOverlay.jsx'
import ZoomPane from '../components/ZoomPane.jsx'
import Lightbox from '../components/Lightbox.jsx'
import DragStack from '../components/DragStack.jsx'
import usePreviews from '../hooks/usePreviews.js'

const ALL = [
  ['H4', 'Trend: up or down'],
  ['H1', 'Structure'],
  ['M15', 'Entry area'],
  ['M5', 'Entry, with the long/short tool'],
]
const MODES = [['2', '2 charts', 'H1 + M15'], ['4', '4 charts', 'H4, H1, M15, M5']]
// With 2 charts H1 gives the trend and M15 is the entry chart; with 4 charts M5 is the entry chart.
const HINTS_2 = { H1: 'Trend: up or down', M15: 'Entry, with the long/short tool' }
const entryOf = (mode) => (mode === '2' ? 'M15' : 'M5')
const OUT = { win: 'Win', loss: 'Loss', breakeven: 'Breakeven', open: 'Still open', unknown: 'Unknown' }
const OUT_CLASS = { win: 'bull', loss: 'bear', breakeven: 'amber', open: 'blue', unknown: '' }
const VIEW = { agreed: ['bull', 'Engine agreed'], waited: ['amber', 'Engine waited'], opposed: ['bear', 'Engine opposed'] }
const BIAS = { bull: 'Bullish', bear: 'Bearish', neutral: 'Neutral' }
const FILTERS = [['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['agreed', 'Engine agreed']]

const fmtR = (r) => (r == null ? 'n/a' : `${r > 0 ? '+' : ''}${r}R`)
const viewOf = (row) => (row.engine_agrees === true ? 'agreed'
  : row.engine_agrees === false ? (row.engine_signal === 'WAIT' ? 'waited' : 'opposed') : null)

export default function Backtest() {
  const { id } = useParams()
  return id ? <BacktestResult id={id} /> : <BacktestHome />
}

// ================================================================== upload + history
function BacktestHome() {
  const navigate = useNavigate()
  const [mode, setMode] = useState('2')
  const [files, setFiles] = useState({})
  const [symbol, setSymbol] = useState('')
  const [m5High, setM5High] = useState('')
  const [m5Low, setM5Low] = useState('')
  const [notes, setNotes] = useState('')
  const [side, setSide] = useState('')
  const [outcome, setOutcome] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const [stats, setStats] = useState(null)
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('all')
  const [viewer, setViewer] = useState(null)

  const entryTf = entryOf(mode)
  const slots = mode === '2'
    ? ALL.filter(([tf]) => tf === 'H1' || tf === 'M15').map(([tf]) => [tf, HINTS_2[tf]])
    : ALL
  const missing = slots.map(([tf]) => tf).filter((tf) => !files[tf])
  const previews = usePreviews(files)

  const refresh = () => {
    getKnowledgeStatus().then(setStatus).catch(() => {})
    getBacktestStats().then(setStats).catch(() => {})
    listBacktests().then(setRows).catch(() => {})
  }
  useEffect(() => { refresh() }, [])

  const run = async () => {
    setBusy(true); setError('')
    try {
      const use = Object.fromEntries(slots.map(([tf]) => [tf, files[tf]]))
      const rec = await runBacktest({ files: use, symbol, m5High, m5Low, notes, side, outcome })
      navigate(`/backtest/${rec.id}`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (e, row) => {
    e.stopPropagation()
    if (!window.confirm('Delete this backtest?')) return
    await deleteBacktest(row.id)
    refresh()
  }

  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'agreed' ? r.engine_agrees === true : r.outcome === filter))

  return (
    <div className="page">
      <h1 className="page-title">Backtesting</h1>
      <KnowledgeMeter status={status} compact />

      {stats && stats.total > 0 && (
        <div className="tiles">
          <div className="tile"><span>Backtests</span><b>{stats.total}</b></div>
          <div className="tile bull"><span>Win rate</span><b>{stats.win_rate != null ? `${stats.win_rate}%` : 'n/a'}</b></div>
          <div className={`tile ${stats.net_r >= 0 ? 'bull' : 'bear'}`}><span>Net result</span><b>{fmtR(stats.net_r)}</b></div>
          <div className="tile blue"><span>Engine agreed</span><b>{stats.engine_agree_rate != null ? `${stats.engine_agree_rate}%` : 'n/a'}</b></div>
          <div className="tile"><span>Engine win rate when agreed</span><b>{stats.engine_win_rate != null ? `${stats.engine_win_rate}%` : 'n/a'}</b></div>
        </div>
      )}

      <section className="card">
        <h2>Replay a past trade</h2>
        <p className="muted">
          Upload screenshots from a past moment. On the {entryTf} chart, keep the TradingView long or short tool so the engine
          can see your entry, stop and target. It replays the candles after your entry to find the result, then reads
          the chart as it looked before your entry and compares.
        </p>

        <div className="tabs spaced">
          {MODES.map(([k, label, sub]) => (
            <button key={k} type="button" className={`tab ${mode === k ? 'active' : ''}`} onClick={() => setMode(k)}>
              {label}<i>{sub}</i>
            </button>
          ))}
        </div>

        <div className="slots">
          {slots.map(([tf, hint]) => (
            <div key={tf} className="slot-wrap">
              <UploadSlot tf={tf} hint={hint} file={files[tf]} onFile={(f) => setFiles((p) => ({ ...p, [tf]: f }))} />
              {previews[tf] && (
                <button type="button" className="btn small slot-view" aria-label={`View the ${tf} chart you uploaded`}
                  onClick={() => setViewer({ src: previews[tf], title: `${tf} chart` })}>
                  <i className="bi bi-eye" /> View
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="form-row">
          <label>Symbol<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="GBPUSD" /></label>
          <label>Highest price on {entryTf} chart (optional)<input type="number" step="any" value={m5High} onChange={(e) => setM5High(e.target.value)} placeholder="1.27850" /></label>
          <label>Lowest price on {entryTf} chart (optional)<input type="number" step="any" value={m5Low} onChange={(e) => setM5Low(e.target.value)} placeholder="1.26900" /></label>
        </div>
        <label>Notes (optional)
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why you took this trade, what you would change" maxLength={2000} />
        </label>

        <details className="manual">
          <summary>The long/short tool is not on the chart, or was not read?</summary>
          <div className="form-row">
            <label>Trade side
              <select value={side} onChange={(e) => setSide(e.target.value)}>
                <option value="">Read it from the chart</option>
                <option value="long">Long (buy)</option>
                <option value="short">Short (sell)</option>
              </select>
            </label>
            <label>Result
              <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="">Work it out from the candles</option>
                <option value="win">Win</option>
                <option value="loss">Loss</option>
                <option value="breakeven">Breakeven</option>
                <option value="open">Still open</option>
              </select>
            </label>
          </div>
        </details>

        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button className="btn primary big" disabled={busy || missing.length > 0} onClick={run}>
            {busy ? 'Replaying the trade' : 'Run backtest'}
          </button>
          {missing.length > 0 && <span className="muted">Still needed: {missing.join(', ')}</span>}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Saved backtests</h2>
          <div className="tabs" style={{ margin: 0 }}>
            {FILTERS.map(([k, label]) => (
              <button key={k} type="button" className={`tab ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>{label}</button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="empty">{rows.length === 0 ? 'No backtests yet. Run your first one above.' : 'Nothing matches this filter.'}</p>
        ) : (
          <div className="scroll-x">
            <table className="table compact">
              <thead>
                <tr><th>Date</th><th>Symbol</th><th>Trade</th><th>Result</th><th className="num">R</th><th>Engine</th><th className="num">Confidence</th><th /></tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const v = viewOf(r)
                  return (
                    <tr key={r.id} className="row-link" onClick={() => navigate(`/backtest/${r.id}`)}>
                      <td>{new Date(r.created).toLocaleDateString()}</td>
                      <td>{r.symbol || 'n/a'}</td>
                      <td>{r.side ? <span className={`badge ${r.side === 'long' ? 'bull' : 'bear'}`}>{r.side.toUpperCase()}</span> : 'n/a'}</td>
                      <td><span className={`badge ${OUT_CLASS[r.outcome]}`}>{OUT[r.outcome]}</span></td>
                      <td className="num">{fmtR(r.r_multiple)}</td>
                      <td>{v ? <span className={`badge ${VIEW[v][0]}`}>{r.engine_signal === 'WAIT' ? 'Waited' : VIEW[v][1].replace('Engine ', '')}</span> : 'n/a'}</td>
                      <td className="num">{r.confidence}%</td>
                      <td className="actions-cell"><button type="button" className="link-btn danger" onClick={(e) => remove(e, r)}>Delete</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {viewer && <Lightbox src={viewer.src} title={viewer.title} onClose={() => setViewer(null)} />}
    </div>
  )
}

// ================================================================== one backtest
function BacktestResult({ id }) {
  const navigate = useNavigate()
  const [rec, setRec] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('M5')
  const [side, setSide] = useState('chat')
  const [step, setStep] = useState(0)
  const [viewer, setViewer] = useState(null)
  const [notes, setNotes] = useState('')
  const [lesson, setLesson] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const timer = useRef(null)

  useEffect(() => {
    setRec(null); setError('')
    getBacktest(id).then((a) => {
      setRec(a); setNotes(a.notes || ''); setLesson(a.lesson || ''); setTab(a.result?.backtest?.entry_tf || 'M5')
    }).catch((e) => setError(e.message))
  }, [id])
  useEffect(() => () => clearInterval(timer.current), [])

  const replay = () => {
    clearInterval(timer.current)
    setStep(0)
    let s = 0
    timer.current = setInterval(() => {
      s += 1
      setStep(s)
      if (s >= 4) clearInterval(timer.current)
    }, 1300)
  }
  useEffect(() => { if (rec) { const t = setTimeout(replay, 350); return () => clearTimeout(t) } }, [rec?.id])

  if (!rec) {
    return (
      <div className="page">
        <h1 className="page-title">Backtest</h1>
        {error ? <p className="error">{error}</p> : <p className="muted">Loading</p>}
        <div className="actions"><button className="btn ghost" onClick={() => navigate('/backtest')}>All backtests</button></div>
      </div>
    )
  }

  const r = rec.result
  const bt = r.backtest
  const trade = bt.trade
  const entryTf = bt.entry_tf || 'M5'
  const isSignal = r.signal !== 'WAIT'
  const present = ALL.map(([tf]) => tf).filter((tf) => rec.images[tf])
  const level = (k) => (r[k] != null ? r[k] : 'n/a')
  const v = bt.engine_view
  const sideTabs = [['chat', 'Chat'], ['tables', 'Tables'], ['notes', 'Notes']]

  const save = async (patch) => {
    setSaving(true); setMsg(''); setError('')
    try {
      const updated = await updateBacktest(rec.id, patch)
      setRec(updated)
      setMsg('Saved.')
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('Delete this backtest?')) return
    await deleteBacktest(rec.id)
    navigate('/backtest')
  }

  const verdictCard = (
    <section className="card">
      <div className="cmp-head">
        <h3>Your trade</h3>
        <span>
          {trade.side
            ? <span className={`badge ${trade.side === 'long' ? 'bull' : 'bear'}`}>{trade.side.toUpperCase()}</span>
            : <span className="badge">Not read</span>}{' '}
          <span className={`badge ${OUT_CLASS[rec.outcome]}`}>{OUT[rec.outcome]}</span>
        </span>
      </div>
      {trade.side ? (
        <dl className="levels">
          <div className="entry"><dt>Entry</dt><dd>{trade.prices?.entry ?? 'n/a'}</dd></div>
          <div className="stop"><dt>Stop loss</dt><dd>{trade.prices?.stop ?? 'n/a'}</dd></div>
          <div className="tp"><dt>Take profit</dt><dd>{trade.prices?.tp ?? 'n/a'}</dd></div>
          <div><dt>Risk to reward</dt><dd>{trade.rr ? `1 : ${trade.rr}` : 'n/a'}</dd></div>
          <div><dt>Result</dt><dd>{fmtR(rec.r_multiple)}</dd></div>
        </dl>
      ) : (
        <p className="muted">The long/short tool was not read. Set the side and result in the Notes tab.</p>
      )}

      <div className="cmp-head cmp-gap">
        <h3>Engine</h3>
        {v && <span className={`badge ${VIEW[v][0]}`}>{VIEW[v][1]}</span>}
      </div>
      <div className="signal-top">
        <span className={`signal-word ${isSignal ? (r.signal === 'BUY' ? 'text-bull' : 'text-bear') : ''}`}>{r.signal}</span>
        <span className="signal-status">{r.status}</span>
      </div>
      <div className="conf">
        <div className="conf-row"><span>Confidence</span><b>{r.confidence}%</b></div>
        <div className="conf-bar"><i style={{ width: `${r.confidence}%` }} /></div>
      </div>
      <p className="fine">Computed in {r.elapsed_ms} ms using a knowledge level of {r.knowledge}%</p>
    </section>
  )

  const threadCard = (
    <section className="card thread-card">
      <h3>Review</h3>
      <div className="tabs">
        {sideTabs.map(([k, label]) => (
          <button key={k} type="button" className={`tab ${side === k ? 'active' : ''}`} onClick={() => setSide(k)}>{label}</button>
        ))}
      </div>

      {side === 'chat' && (
        <div className="thread">
          <div className="msg me">
            <div className="bubble">
              <p>Backtest{rec.symbol ? ` ${rec.symbol}` : ''}{trade.side ? `, ${trade.side} trade` : ''}.</p>
              <div className="thumbs">
                {present.map((tf) => (
                  <button key={tf} type="button" className="thumb" onClick={() => setViewer({ src: rec.images[tf], title: `${tf} chart` })} aria-label={`View the ${tf} chart`}>
                    <img src={rec.images[tf]} alt={`${tf} chart`} /><span>{tf}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {ALL.map(([tf]) => bt.advice[tf] && (
            <div className="msg bot" key={tf}>
              <span className="avatar">{tf}</span>
              <div className="bubble"><h4>{bt.advice[tf].role}</h4><p>{bt.advice[tf].text}</p></div>
            </div>
          ))}
          <div className="msg bot">
            <span className="avatar">M</span>
            <div className="bubble">
              <h4>Review</h4>
              <ul className="reasons">{bt.review.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          </div>
          {isSignal && r.trade_notes?.length > 0 && (
            <div className="msg bot">
              <span className="avatar">M</span>
              <div className="bubble">
                <h4>Engine entry</h4>
                <ul className="reasons">{r.trade_notes.map((t, i) => <li key={i}>{t}</li>)}</ul>
                <p className="fine">Drawn on the {entryTf} chart. Your own tool is still visible in the screenshot.</p>
              </div>
            </div>
          )}
        </div>
      )}

      {side === 'tables' && (
        <div className="stack">
          <div className="scroll-x">
            <table className="table compact">
              <thead><tr><th>Timeframe</th><th>Role</th><th>Bias</th><th className="num">Candles</th></tr></thead>
              <tbody>
                {present.map((tf) => {
                  const dir = r.per_timeframe?.[tf]?.dir
                  return (
                    <tr key={tf}>
                      <td>{tf}</td>
                      <td>{bt.advice[tf]?.role || ''}</td>
                      <td><span className={`chip bias-${dir || 'neutral'}`}>{BIAS[dir] || 'Neutral'}</span></td>
                      <td className="num">{r.timeframes[tf]?.candles ?? 0}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="scroll-x">
            <table className="table compact">
              <thead><tr><th /><th className="num">You</th><th className="num">Engine</th></tr></thead>
              <tbody>
                <tr><td>Direction</td><td className="num">{trade.side ? trade.side.toUpperCase() : 'n/a'}</td><td className="num">{r.signal}</td></tr>
                <tr><td>Entry</td><td className="num">{trade.prices?.entry ?? 'n/a'}</td><td className="num">{level('entry')}</td></tr>
                <tr><td>Stop loss</td><td className="num">{trade.prices?.stop ?? 'n/a'}</td><td className="num">{level('stop_loss')}</td></tr>
                <tr><td>Take profit</td><td className="num">{trade.prices?.tp ?? 'n/a'}</td><td className="num">{level('take_profit')}</td></tr>
                <tr><td>Risk to reward</td><td className="num">{trade.rr ? `1 : ${trade.rr}` : 'n/a'}</td><td className="num">{r.rr ? `1 : ${r.rr}` : 'n/a'}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {side === 'notes' && (
        <div className="form-stack">
          <label>Result
            <div className="outcomes">
              {[['win', 'Won'], ['loss', 'Lost'], ['breakeven', 'Breakeven'], ['open', 'Still open']].map(([k, label]) => (
                <button key={k} type="button" disabled={saving} className={`btn ghost small ${rec.outcome === k ? 'picked' : ''}`} onClick={() => save({ outcome: k })}>{label}</button>
              ))}
            </div>
          </label>
          {!trade.side && (
            <label>Trade side
              <div className="outcomes">
                {[['long', 'Long'], ['short', 'Short']].map(([k, label]) => (
                  <button key={k} type="button" disabled={saving} className={`btn ghost small ${rec.side === k ? 'picked' : ''}`} onClick={() => save({ side: k })}>{label}</button>
                ))}
              </div>
            </label>
          )}
          <label>Your notes
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="What did you see? What would you do differently?" />
          </label>
          <label>Lesson
            <textarea value={lesson} onChange={(e) => setLesson(e.target.value)} placeholder="Short takeaway to remember" />
          </label>
          <div className="actions" style={{ marginTop: 0 }}>
            <button type="button" className="btn primary small" disabled={saving} onClick={() => save({ notes, lesson })}>{saving ? 'Saving' : 'Save notes'}</button>
            {msg && <span className="muted">{msg}</span>}
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </section>
  )

  const blocks = [{ id: 'verdict', node: verdictCard }, { id: 'review', node: threadCard }]

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{rec.symbol || 'Backtest'} <small>{new Date(rec.created).toLocaleString()}</small></h1>
        <div className="actions">
          <button className="btn ghost" onClick={() => navigate('/backtest')}>All backtests</button>
          <button className="btn ghost danger" onClick={remove}>Delete</button>
        </div>
      </div>

      <div className="result-grid">
        <section className="card chart-card">
          <div className="tabs">
            {present.map((tf) => (
              <button key={tf} className={`tab ${tab === tf ? 'active' : ''}`} onClick={() => setTab(tf)}>
                {tf}<i>{r.timeframes[tf]?.candles ?? 0} candles</i>
              </button>
            ))}
          </div>
          {!r.timeframes[tab] || r.timeframes[tab].readable === false ? (
            <p className="error">This chart could not be read well enough to draw on. Use green and red candles with gaps between them.</p>
          ) : (
            <ZoomPane key={tab}>
              <ChartOverlay image={rec.images[tab]} data={r.timeframes[tab]} step={step} />
            </ZoomPane>
          )}
          <div className="stepper">
            {r.steps.map((s, i) => (
              <button key={s} className={`step ${step >= i + 1 ? 'done' : ''} ${step === i + 1 ? 'now' : ''}`} onClick={() => { clearInterval(timer.current); setStep(i + 1) }}>
                {s}
              </button>
            ))}
            <button className="btn ghost small" onClick={replay}>Replay</button>
          </div>
          <p className="fine">Scroll or use the zoom buttons to zoom, drag to move around, double-click to reset.</p>
          {isSignal && tab !== entryTf && <p className="fine">The engine entry, stop and target are drawn on the {entryTf} tab.</p>}
        </section>

        <aside className="side-col">
          <DragStack items={blocks} storageKey="meta2.backtest.layout" />
          {r.warnings.map((w, i) => <p key={i} className="warn">{w}</p>)}
        </aside>
      </div>
      {viewer && <Lightbox src={viewer.src} title={viewer.title} onClose={() => setViewer(null)} />}
    </div>
  )
}
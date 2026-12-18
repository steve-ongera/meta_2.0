import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { deleteAnalysis, getAnalysis, getKnowledgeStatus, runAnalysis, updateAnalysis } from '../services/api'
import KnowledgeMeter from '../components/KnowledgeMeter.jsx'
import UploadSlot from '../components/UploadSlot.jsx'
import ChartOverlay from '../components/ChartOverlay.jsx'
import ZoomPane from '../components/ZoomPane.jsx'
import Lightbox from '../components/Lightbox.jsx'
import DragStack from '../components/DragStack.jsx'

const SLOTS = [
  ['H4', 'Big picture trend'],
  ['H1', 'Structure'],
  ['M15', 'Confirmation'],
  ['M5', 'Entry timing'],
]
const OUTCOMES = [['win', 'Won'], ['loss', 'Lost'], ['breakeven', 'Breakeven'], ['skipped', 'Skipped']]
const KIND = { pdf: 'PDF', image: 'Image', svg: 'SVG' }
const BIAS = { bull: 'Bullish', bear: 'Bearish', neutral: 'Neutral' }

// Temporary preview addresses for the files picked in the upload slots
function usePreviews(files) {
  const [urls, setUrls] = useState({})
  useEffect(() => {
    const next = {}
    Object.entries(files).forEach(([tf, f]) => { if (f instanceof Blob) next[tf] = URL.createObjectURL(f) })
    setUrls(next)
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u))
  }, [files])
  return urls
}

export default function Analysis() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState(null)
  const [files, setFiles] = useState({})
  const [symbol, setSymbol] = useState('')
  const [m5High, setM5High] = useState('')
  const [m5Low, setM5Low] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [record, setRecord] = useState(null)
  const [tab, setTab] = useState('M5')
  const [side, setSide] = useState('chat')
  const [viewer, setViewer] = useState(null)
  const [step, setStep] = useState(0)
  const timer = useRef(null)

  const previews = usePreviews(files)
  const result = record?.result

  useEffect(() => { getKnowledgeStatus().then(setStatus).catch(() => {}) }, [])
  useEffect(() => {
    if (!id) { setRecord(null); return }
    getAnalysis(id).then((a) => { setRecord(a); setTab('M5') }).catch((e) => setError(e.message))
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
  useEffect(() => { if (result) { const t = setTimeout(replay, 350); return () => clearTimeout(t) } }, [record?.id])

  const missing = SLOTS.map(([tf]) => tf).filter((tf) => !files[tf])

  const analyze = async () => {
    setBusy(true); setError('')
    try {
      const rec = await runAnalysis({ files, symbol, m5High, m5Low })
      setRecord(rec); setTab('M5'); setSide('chat')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const reset = () => { setRecord(null); setFiles({}); setStep(0); setViewer(null); navigate('/analysis') }

  const setOutcome = async (outcome) => {
    const updated = await updateAnalysis(record.id, { outcome })
    setRecord({ ...record, outcome: updated.outcome })
    getKnowledgeStatus().then(setStatus).catch(() => {})
  }

  const remove = async () => {
    if (!window.confirm('Delete this analysis?')) return
    await deleteAnalysis(record.id)
    navigate('/reports')
  }

  const lightbox = viewer && <Lightbox src={viewer.src} title={viewer.title} onClose={() => setViewer(null)} />

  // ------------------------------------------------------------ upload view
  if (!record) {
    return (
      <div className="page">
        <h1 className="page-title">Analysis</h1>
        <KnowledgeMeter status={status} compact />
        <section className="card">
          <h2>Upload these 4 charts</h2>
          <p className="muted">Same pair, same moment: H4, H1, M15 and M5. PNG, JPG, WebP, GIF or SVG all work. Use
            green and red candles, leave gaps between candles, and hide your own drawings.</p>
          <div className="slots">
            {SLOTS.map(([tf, hint]) => (
              <div key={tf} className="slot-wrap">
                <UploadSlot tf={tf} hint={hint} file={files[tf]} onFile={(f) => setFiles((p) => ({ ...p, [tf]: f }))} />
                {previews[tf] && (
                  <button
                    type="button"
                    className="btn small slot-view"
                    onClick={() => setViewer({ src: previews[tf], title: `${tf} chart, ${files[tf]?.name || ''}`.replace(/, $/, '') })}
                    aria-label={`View the ${tf} chart you uploaded`}
                  >
                    <i className="bi bi-eye" /> View
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="form-row">
            <label>Symbol<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="GBPUSD" /></label>
            <label>Highest price on M5 chart (optional)<input type="number" step="any" value={m5High} onChange={(e) => setM5High(e.target.value)} placeholder="1.27850" /></label>
            <label>Lowest price on M5 chart (optional)<input type="number" step="any" value={m5Low} onChange={(e) => setM5Low(e.target.value)} placeholder="1.26900" /></label>
          </div>
          <p className="fine">Leave the two prices empty and the system reads the price axis on your M5 chart to give exact
            entry, stop and target prices. If it cannot read the axis, it will say so and you can type the two prices.</p>

          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button className="btn primary big" disabled={busy || missing.length > 0} onClick={analyze}>
              {busy ? 'Reading charts' : 'Run analysis'}
            </button>
            {missing.length > 0 && <span className="muted">Still needed: {missing.join(', ')}</span>}
          </div>
        </section>
        {lightbox}
      </div>
    )
  }

  // ------------------------------------------------------------ result view
  const r = result
  const isSignal = r.signal !== 'WAIT'
  const pctOf = (k) => r.levels_pct?.[k]
  const level = (k) => (r[k] != null ? r[k] : pctOf(k) != null ? `${pctOf(k)}% of chart range` : 'n/a')
  const hasNotes = r.notes.length > 0

  const sideTabs = [
    ['chat', 'Chat'],
    ['tables', 'Tables'],
    ...(hasNotes ? [['knowledge', `Knowledge (${r.notes.length})`]] : []),
  ]
  const activeSide = sideTabs.some(([k]) => k === side) ? side : 'chat'

  const signalCard = (
    <section className={`card signal ${r.signal.toLowerCase()}`}>
      <div className="signal-top">
        <span className="signal-word">{r.signal}</span>
        <span className="signal-status">{r.status}</span>
      </div>
      {isSignal ? (
        <dl className="levels">
          <div className="entry"><dt>Entry</dt><dd>{level('entry')}</dd></div>
          <div className="stop"><dt>Stop loss</dt><dd>{level('stop_loss')}</dd></div>
          <div className="tp"><dt>Take profit</dt><dd>{level('take_profit')}</dd></div>
          <div><dt>Risk to reward</dt><dd>1 : {r.rr}</dd></div>
        </dl>
      ) : (
        <p className="muted">No trade. The conditions below were not all met.</p>
      )}
      <div className="conf">
        <div className="conf-row"><span>Confidence</span><b>{r.confidence}%</b></div>
        <div className="conf-bar"><i style={{ width: `${r.confidence}%` }} /></div>
      </div>
      <p className="fine">
        Computed in {r.elapsed_ms} ms
        {r.knowledge != null && <> using a knowledge level of {r.knowledge}%</>}
      </p>
    </section>
  )

  const threadCard = (
    <section className="card thread-card">
      <h3>Analyst</h3>
      <div className="tabs">
        {sideTabs.map(([k, label]) => (
          <button key={k} type="button" className={`tab ${activeSide === k ? 'active' : ''}`} onClick={() => setSide(k)}>{label}</button>
        ))}
      </div>

      {activeSide === 'chat' && (
        <div className="thread">
          <div className="msg me">
            <div className="bubble">
              <p>Read these 4 charts{record.symbol ? ` for ${record.symbol}` : ''}.</p>
              <div className="thumbs">
                {SLOTS.map(([tf]) => record.images?.[tf] && (
                  <button key={tf} type="button" className="thumb" onClick={() => setViewer({ src: record.images[tf], title: `${tf} chart` })} aria-label={`View the ${tf} chart`}>
                    <img src={record.images[tf]} alt={`${tf} chart`} />
                    <span>{tf}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="msg bot">
            <span className="avatar">M</span>
            <div className="bubble">
              {isSignal ? (
                <p><b>{r.signal}</b>, {r.status}. Entry {level('entry')}, stop {level('stop_loss')}, target {level('take_profit')}.
                  Risk to reward 1 : {r.rr}, confidence {r.confidence}%.</p>
              ) : (
                <p><b>No trade.</b> {r.status}. The conditions below were not all met.</p>
              )}
            </div>
          </div>

          {isSignal && r.trade_notes?.length > 0 && (
            <div className="msg bot">
              <span className="avatar">M</span>
              <div className="bubble">
                <h4>Why this entry</h4>
                <ul className="reasons">{r.trade_notes.map((t, i) => <li key={i}>{t}</li>)}</ul>
                <p className="fine">Marked on the M5 chart: the numbered 1 is the entry point.</p>
              </div>
            </div>
          )}

          <div className="msg bot">
            <span className="avatar">M</span>
            <div className="bubble">
              <h4>Why</h4>
              <ul className="reasons">{r.reasoning.map((t, i) => <li key={i}>{t}</li>)}</ul>
              <div className="tf-bias">
                {Object.entries(r.per_timeframe).map(([tf, v]) => (
                  <span key={tf} className={`chip bias-${v.dir}`}>{tf}: {v.dir === 'bull' ? 'bullish' : v.dir === 'bear' ? 'bearish' : 'neutral'}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSide === 'tables' && (
        <div className="stack">
          {isSignal && (
            <div className="scroll-x">
              <table className="table compact">
                <thead><tr><th>Level</th><th className="num">Price</th></tr></thead>
                <tbody>
                  <tr><td>Entry</td><td className="num">{level('entry')}</td></tr>
                  <tr><td>Stop loss</td><td className="num">{level('stop_loss')}</td></tr>
                  <tr><td>Take profit</td><td className="num">{level('take_profit')}</td></tr>
                  <tr><td>Risk to reward</td><td className="num">1 : {r.rr}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          <div className="scroll-x">
            <table className="table compact">
              <thead><tr><th>Timeframe</th><th>Bias</th><th className="num">Candles</th></tr></thead>
              <tbody>
                {SLOTS.map(([tf]) => {
                  const dir = r.per_timeframe?.[tf]?.dir
                  return (
                    <tr key={tf}>
                      <td>{tf}</td>
                      <td><span className={`chip bias-${dir || 'neutral'}`}>{BIAS[dir] || 'Neutral'}</span></td>
                      <td className="num">{r.timeframes[tf]?.candles ?? 0}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSide === 'knowledge' && (
        <div className="thread">
          {r.notes.map((n) => (
            <blockquote key={n.concept}>
              <b>{n.concept}</b> {n.text}
              <cite>
                <span className="chip">{KIND[n.kind] || 'Note'}</span>{' '}
                {n.url ? <a href={n.url} target="_blank" rel="noreferrer">{n.doc}</a> : n.doc}
              </cite>
            </blockquote>
          ))}
        </div>
      )}
    </section>
  )

  const outcomeCard = (
    <section className="card">
      <h3>How did it go on demo?</h3>
      <div className="outcomes">
        {OUTCOMES.map(([v, label]) => (
          <button key={v} className={`btn ghost small ${record.outcome === v ? 'picked' : ''}`} onClick={() => setOutcome(v)}>{label}</button>
        ))}
      </div>
      <p className="fine">Your outcomes feed the confidence score and the Reports page.</p>
    </section>
  )

  const blocks = [
    { id: 'signal', node: signalCard },
    { id: 'analyst', node: threadCard },
    ...(isSignal ? [{ id: 'outcome', node: outcomeCard }] : []),
  ]

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{record.symbol || 'Analysis'} <small>{new Date(record.created).toLocaleString()}</small></h1>
        <div className="actions">
          <button className="btn ghost" onClick={reset}>New analysis</button>
          <button className="btn ghost danger" onClick={remove}>Delete</button>
        </div>
      </div>

      <div className="result-grid">
        <section className="card chart-card">
          <div className="tabs">
            {SLOTS.map(([tf]) => (
              <button key={tf} className={`tab ${tab === tf ? 'active' : ''}`} onClick={() => setTab(tf)}>
                {tf}<i>{r.timeframes[tf]?.candles ?? 0} candles</i>
              </button>
            ))}
          </div>
          {r.timeframes[tab]?.readable === false ? (
            <p className="error">This chart could not be read well enough to draw on. Use green and red candles with gaps between them.</p>
          ) : (
            <ZoomPane key={tab}>
              <ChartOverlay image={record.images[tab]} data={r.timeframes[tab]} step={step} />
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
          {isSignal && tab !== 'M5' && <p className="fine">The entry, stop and target are drawn on the M5 tab.</p>}
        </section>

        <aside className="side-col">
          <DragStack items={blocks} storageKey="meta2.analysis.layout" />
          {r.warnings.map((w, i) => <p key={i} className="warn">{w}</p>)}
        </aside>
      </div>
      {lightbox}
    </div>
  )
}
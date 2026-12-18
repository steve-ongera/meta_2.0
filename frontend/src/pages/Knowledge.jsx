import { useCallback, useEffect, useState } from 'react'
import {
  deleteDocument, deleteScreenshot, getKnowledgeStatus, listDocuments, listScreenshots,
  updateScreenshot, uploadDocuments, uploadScreenshots,
} from '../services/api'
import KnowledgeMeter from '../components/KnowledgeMeter.jsx'

const TFS = ['H4', 'H1', 'M15', 'M5']
const LABELS = [['', 'No label'], ['bull', 'Went up'], ['bear', 'Went down'], ['range', 'Ranged']]

export default function Knowledge() {
  const [status, setStatus] = useState(null)
  const [docs, setDocs] = useState([])
  const [shots, setShots] = useState([])
  const [filter, setFilter] = useState('H4')
  const [tf, setTf] = useState('H4')
  const [symbol, setSymbol] = useState('')
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ ok: '', err: '' })

  const refresh = useCallback(() => {
    getKnowledgeStatus().then(setStatus).catch(() => {})
    listDocuments().then(setDocs).catch(() => {})
    listScreenshots(filter).then(setShots).catch(() => {})
  }, [filter])
  useEffect(refresh, [refresh])

  const report = (res, what) => setMsg({
    ok: res.created.length ? `Added ${res.created.length} ${what}.` : '',
    err: res.errors.join(' '),
  })

  const onPdfs = async (e) => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setBusy(true); setMsg({ ok: '', err: '' })
    try { report(await uploadDocuments(files), 'PDF note(s)') } catch (err) { setMsg({ ok: '', err: err.message }) }
    setBusy(false); refresh()
  }

  const onShots = async (e) => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setBusy(true); setMsg({ ok: '', err: '' })
    try { report(await uploadScreenshots({ timeframe: tf, files, symbol, label, note }), `${tf} screenshot(s)`) }
    catch (err) { setMsg({ ok: '', err: err.message }) }
    setBusy(false); setFilter(tf); refresh()
  }

  const setShotLabel = async (s, value) => {
    const u = await updateScreenshot(s.id, { label: value })
    setShots((list) => list.map((x) => (x.id === s.id ? u : x)))
    getKnowledgeStatus().then(setStatus)
  }

  return (
    <div className="page">
      <h1 className="page-title">Knowledge</h1>
      <KnowledgeMeter status={status} />
      {msg.ok && <p className="ok">{msg.ok}</p>}
      {msg.err && <p className="error">{msg.err}</p>}

      <section className="card">
        <div className="card-head">
          <h2>PDF notes</h2>
          <label className="btn primary">
            {busy ? 'Uploading' : 'Add PDFs'}
            <input type="file" accept="application/pdf" multiple hidden onChange={onPdfs} disabled={busy} />
          </label>
        </div>
        <p className="muted">Short notes on FVG, BOS, liquidity and entries. Relevant passages are shown next to each analysis.</p>
        {docs.length === 0 ? <p className="empty">No notes yet.</p> : (
          <ul className="doc-list">
            {docs.map((d) => (
              <li key={d.id}>
                <a href={d.url} target="_blank" rel="noreferrer">{d.title}</a>
                <span>{d.pages} pages, {d.chars.toLocaleString()} characters</span>
                <button className="link-btn danger" onClick={() => deleteDocument(d.id).then(refresh)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Training screenshots</h2>
        <p className="muted">Add many charts per timeframe. If you know what price did next, set the label: the system
          compares it with what it detected and weights that timeframe accordingly.</p>
        <div className="form-row">
          <label>Timeframe
            <select value={tf} onChange={(e) => setTf(e.target.value)}>{TFS.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label>Symbol<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="optional" /></label>
          <label>What happened next
            <select value={label} onChange={(e) => setLabel(e.target.value)}>
              {LABELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" /></label>
        </div>
        <label className="btn primary">
          {busy ? 'Reading charts' : `Add ${tf} screenshots`}
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={onShots} disabled={busy} />
        </label>

        <div className="tabs spaced">
          {TFS.map((t) => (
            <button key={t} className={`tab ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
              {t}<i>{status?.counts.screenshots[t] ?? 0}</i>
            </button>
          ))}
        </div>
        {shots.length === 0 ? <p className="empty">No {filter} screenshots yet.</p> : (
          <div className="shot-grid">
            {shots.map((s) => (
              <figure key={s.id} className="shot">
                <img src={s.url} alt={`${s.timeframe} training screenshot`} loading="lazy" />
                <figcaption>
                  <span>{s.candles_detected} candles, read as {s.detected_bias || 'n/a'}</span>
                  <select value={s.label} onChange={(e) => setShotLabel(s, e.target.value)}>
                    {LABELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                  <button className="link-btn danger" onClick={() => deleteScreenshot(s.id).then(refresh)}>Remove</button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import {
  deleteDocument, deleteNote, deleteScreenshot, getKnowledgeStatus, listDocuments, listNotes,
  listScreenshots, uploadDocuments, uploadImages,
} from '../services/api'
import KnowledgeMeter from '../components/KnowledgeMeter.jsx'
import Lightbox from '../components/Lightbox.jsx'

const TFS = ['H4', 'H1', 'M15', 'M5']
const NEXT = { bull: 'Went up', bear: 'Went down', range: 'Ranged' }
const NEXT_FROM = { hindsight: 'from the last candles of the chart', text: 'from the notes written on the image', backtest: 'from your backtest trade' }
const isPdf = (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')

export default function Knowledge() {
  const [status, setStatus] = useState(null)
  const [docs, setDocs] = useState([])
  const [notes, setNotes] = useState([])
  const [shots, setShots] = useState([])
  const [filter, setFilter] = useState('H4')
  const [tf, setTf] = useState('auto')
  const [symbol, setSymbol] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const [msg, setMsg] = useState({ ok: '', err: '' })
  const [viewer, setViewer] = useState(null)

  const refresh = useCallback(() => {
    getKnowledgeStatus().then(setStatus).catch(() => {})
    listDocuments().then(setDocs).catch(() => {})
    listNotes().then(setNotes).catch(() => {})
    listScreenshots(filter).then(setShots).catch(() => {})
  }, [filter])
  useEffect(refresh, [refresh])

  // One door for everything: PDFs go to the PDF reader, images and SVGs go to the image reader.
  const addFiles = async (all) => {
    if (!all.length) return
    const pdfs = all.filter(isPdf)
    const images = all.filter((f) => !isPdf(f))
    setBusy(true); setMsg({ ok: '', err: '' })
    const added = []; const errors = []
    if (pdfs.length) {
      try {
        const r = await uploadDocuments(pdfs)
        if (r.created.length) added.push(`${r.created.length} PDF note(s)`)
        errors.push(...r.errors)
      } catch (e) { errors.push(e.message) }
    }
    if (images.length) {
      try {
        const r = await uploadImages({ files: images, timeframe: tf, symbol })
        if (r.charts.length) {
          added.push(`${r.charts.length} chart(s)`)
          const first = r.charts[0].timeframe
          if (TFS.includes(first)) setFilter(first)
        }
        if (r.notes.length) added.push(`${r.notes.length} image note(s)`)
        errors.push(...r.errors)
      } catch (e) { errors.push(e.message) }
    }
    setMsg({ ok: added.length ? `Added ${added.join(', ')}.` : '', err: errors.join(' ') })
    setBusy(false); refresh()
  }

  const onPick = (e) => { const files = [...e.target.files]; e.target.value = ''; addFiles(files) }
  const onDrop = (e) => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]) }

  return (
    <div className="page">
      <h1 className="page-title">Knowledge</h1>
      <KnowledgeMeter status={status} />
      {msg.ok && <p className="ok">{msg.ok}</p>}
      {msg.err && <p className="error">{msg.err}</p>}

      <section className="card">
        <h2>Add knowledge</h2>
        <p className="muted">
          Drop anything here: PDF notes, chart screenshots, SVG files, or images that already have analysis written on
          them. The system works out what each file is, reads any text in it, and for charts decides by itself what
          price did next. You do not need to label anything.
        </p>

        <div className="form-row">
          <label>Timeframe for charts
            <select value={tf} onChange={(e) => setTf(e.target.value)}>
              <option value="auto">Auto-detect</option>
              {TFS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>Symbol<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="optional" /></label>
        </div>

        <label
          className={`dropzone ${drag ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          <strong>{busy ? 'Reading files' : 'Drop files here or click to choose'}</strong>
          <span>PDF, PNG, JPG, WebP, GIF, BMP, TIFF, SVG</span>
          <input type="file" hidden multiple disabled={busy} onChange={onPick}
            accept="application/pdf,.pdf,image/*,.svg,image/svg+xml" />
        </label>
        <p className="fine">
          With Auto-detect, the timeframe is read from the file name (for example GBPUSD_M15.png) or the text in the
          image. If it cannot be found, you will be asked to pick one.
        </p>
      </section>

      <section className="card">
        <h2>PDF notes</h2>
        {docs.length === 0 ? <p className="empty">No PDF notes yet.</p> : (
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
        <h2>Image and SVG notes</h2>
        <p className="muted">Text the system read out of your images. It is searched next to every analysis, just like PDF notes.</p>
        {notes.length === 0 ? <p className="empty">No image notes yet.</p> : (
          <ul className="doc-list">
            {notes.map((n) => (
              <li key={n.id}>
                <a href={n.url} target="_blank" rel="noreferrer">{n.title}</a>
                <span><span className="chip">{n.source.toUpperCase()}</span> {n.chars.toLocaleString()} characters. {n.preview}</span>
                <button className="link-btn danger" onClick={() => deleteNote(n.id).then(refresh)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Training charts</h2>
        <p className="muted">
          For charts with 40 or more candles, the system studies the first part, then checks itself against what the
          last part actually did. Timeframes it reads well get more weight.
        </p>
        <div className="tabs spaced">
          {TFS.map((t) => (
            <button key={t} className={`tab ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
              {t}<i>{status?.counts.screenshots[t] ?? 0}</i>
            </button>
          ))}
        </div>
        {shots.length === 0 ? <p className="empty">No {filter} charts yet.</p> : (
          <div className="shot-grid">
            {shots.map((s) => (
              <figure key={s.id} className="shot">
                <button type="button" className="shot-open" onClick={() => setViewer({ src: s.url, title: `${s.timeframe} training chart` })} aria-label={`View ${s.timeframe} training chart`}>
                  <img src={s.url} alt={`${s.timeframe} training chart`} loading="lazy" />
                </button>
                <figcaption>
                  <span>{s.candles_detected} candles, read as {s.detected_bias || 'n/a'}</span>
                  <span>
                    {s.label
                      ? `Price then: ${NEXT[s.label]} (${NEXT_FROM[s.label_source] || 'system'})`
                      : 'No outcome visible in this chart'}
                  </span>
                  <span className="shot-actions">
                    <button type="button" className="link-btn" onClick={() => setViewer({ src: s.url, title: `${s.timeframe} training chart` })}>
                      <i className="bi bi-eye" /> View
                    </button>
                    <button className="link-btn danger" onClick={() => deleteScreenshot(s.id).then(refresh)}>Remove</button>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      {viewer && <Lightbox src={viewer.src} title={viewer.title} onClose={() => setViewer(null)} />}
    </div>
  )
}
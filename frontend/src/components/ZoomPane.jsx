import { useCallback, useEffect, useRef, useState } from 'react'

const STEP = 1.25

/**
 * Wraps any content (image, SVG chart overlay, etc.) and lets the person
 * zoom in / out, drag to pan, double-click to reset and go full screen.
 * It never touches what is inside, so the content keeps working as before.
 */
export default function ZoomPane({ children, maxScale = 8, expandable = true }) {
  const viewRef = useRef(null)
  const contentRef = useRef(null)
  const drag = useRef(null)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const [full, setFull] = useState(false)
  const [grabbing, setGrabbing] = useState(false)

  const clamp = useCallback((s, x, y) => {
    const v = viewRef.current
    const c = contentRef.current
    if (!v || !c) return { s, x, y }
    const minX = Math.min(0, v.clientWidth - c.offsetWidth * s)
    const minY = Math.min(0, v.clientHeight - c.offsetHeight * s)
    return { s, x: Math.min(0, Math.max(minX, x)), y: Math.min(0, Math.max(minY, y)) }
  }, [])

  // next(prevScale) -> wanted scale, zoomed around the point (px, py) inside the view
  const zoomAt = useCallback((next, px, py) => {
    setT((p) => {
      const s = Math.min(maxScale, Math.max(1, next(p.s)))
      if (s === p.s) return p
      const k = s / p.s
      return clamp(s, px - (px - p.x) * k, py - (py - p.y) * k)
    })
  }, [clamp, maxScale])

  const centre = () => {
    const v = viewRef.current
    return v ? [v.clientWidth / 2, v.clientHeight / 2] : [0, 0]
  }
  const zoomBy = (f) => { const [x, y] = centre(); zoomAt((s) => s * f, x, y) }
  const reset = () => setT({ s: 1, x: 0, y: 0 })

  // Wheel needs a non-passive listener so the page does not scroll while zooming
  useEffect(() => {
    const el = viewRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt((s) => s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  useEffect(() => {
    if (!full) return
    const onKey = (e) => { if (e.key === 'Escape') { setFull(false); reset() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])

  const onPointerDown = (e) => {
    if (t.s <= 1 || e.button > 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, ox: t.x, oy: t.y }
    setGrabbing(true)
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    setT((p) => clamp(p.s, d.ox + e.clientX - d.x, d.oy + e.clientY - d.y))
  }
  const endDrag = () => { drag.current = null; setGrabbing(false) }

  const onDoubleClick = (e) => {
    if (t.s > 1) return reset()
    const r = e.currentTarget.getBoundingClientRect()
    zoomAt(() => 2.5, e.clientX - r.left, e.clientY - r.top)
  }

  const toggleFull = () => { setFull((f) => !f); reset() }

  return (
    <div className={`zoom-pane ${full ? 'full' : ''}`}>
      <div className="zoom-bar" role="toolbar" aria-label="Zoom controls">
        <button type="button" className="icon-btn sm" onClick={() => zoomBy(1 / STEP)} disabled={t.s <= 1} aria-label="Zoom out" title="Zoom out">
          <i className="bi bi-zoom-out" />
        </button>
        <span className="zoom-pct">{Math.round(t.s * 100)}%</span>
        <button type="button" className="icon-btn sm" onClick={() => zoomBy(STEP)} disabled={t.s >= maxScale} aria-label="Zoom in" title="Zoom in">
          <i className="bi bi-zoom-in" />
        </button>
        <button type="button" className="icon-btn sm" onClick={reset} disabled={t.s === 1} aria-label="Reset zoom" title="Reset zoom">
          <i className="bi bi-arrow-counterclockwise" />
        </button>
        {expandable && (
          <button type="button" className="icon-btn sm" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'}>
            <i className={`bi ${full ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'}`} />
          </button>
        )}
      </div>
      <div
        ref={viewRef}
        className="zoom-view"
        style={{ cursor: t.s > 1 ? (grabbing ? 'grabbing' : 'grab') : 'zoom-in' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={onDoubleClick}
      >
        <div ref={contentRef} className="zoom-content" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}>
          {children}
        </div>
      </div>
    </div>
  )
}
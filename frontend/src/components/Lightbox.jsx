import { useEffect } from 'react'
import ZoomPane from './ZoomPane.jsx'

/** Full image viewer: opens over the page, zoom + pan, closes with Esc, the X or a click outside. */
export default function Lightbox({ src, title = 'Image', onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="lightbox-box" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-head">
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button type="button" className="icon-btn dark" onClick={onClose} aria-label="Close"><i className="bi bi-x-lg" /></button>
        </div>
        <div className="lightbox-body">
          <ZoomPane expandable={false}>
            <img src={src} alt={title} draggable={false} />
          </ZoomPane>
        </div>
      </div>
    </div>
  )
}

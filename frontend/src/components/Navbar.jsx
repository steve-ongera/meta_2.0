//src/components/Navbar.jsx
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import logo from '../assets/logo.png'
import { NAV_LINKS } from './navLinks'

export default function Navbar({ onMenu }) {
  const { pathname } = useLocation()
  const current = NAV_LINKS.find((l) => (l.end ? pathname === l.to : pathname.startsWith(l.to)))
  const title = current?.label || 'meta_2.0'

  const [menuOpen, setMenuOpen] = useState(false)
  const [showPill, setShowPill] = useState(true)
  const [copied, setCopied] = useState(false)
  const moreRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <header className="navbar">
      {/* Three-line button: slides the drawer on phones, shrinks or widens the sidebar on desktop */}
      <button type="button" className="icon-btn menu-btn" onClick={onMenu} aria-label="Toggle sidebar" title="Toggle sidebar">
        <i className="bi bi-list" aria-hidden="true" />
      </button>

      {/* Mobile only; on desktop the brand lives in the sidebar */}
      <div className="brand">
        <img className="brand-logo" src={logo} alt="meta_2.0" />
      </div>

      <div className="nav-more" ref={moreRef}>
        <span className="nav-title">{title}</span>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Page options"
          aria-expanded={menuOpen}
        >
          <i className="bi bi-three-dots" aria-hidden="true" />
        </button>
        {menuOpen && (
          <div className="pop nav-pop" role="menu">
            <button
              type="button"
              className="pop-item"
              role="menuitem"
              onClick={() => { setMenuOpen(false); window.location.reload() }}
            >
              <i className="bi bi-arrow-clockwise" aria-hidden="true" />
              Refresh page
            </button>
            <button
              type="button"
              className="pop-item"
              role="menuitem"
              onClick={() => { copyLink(); setMenuOpen(false) }}
            >
              <i className="bi bi-link-45deg" aria-hidden="true" />
              Copy link
            </button>
          </div>
        )}
      </div>

      <span className="nav-spacer" />

      {showPill && (
        <div className="nav-pill">
          <span>Demo account</span>
          <i className="nav-pill-dot" aria-hidden="true" />
          <span className="nav-pill-link">Trading only</span>
          <button
            type="button"
            className="nav-pill-x"
            onClick={() => setShowPill(false)}
            aria-label="Dismiss"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>
      )}

      <span className="nav-spacer" />

      <div className="nav-actions">
        <Link to="/reports" className="icon-btn" aria-label="Reports" title="Reports">
          <i className="bi bi-file-earmark-text" aria-hidden="true" />
        </Link>
        <button type="button" className="nav-share" onClick={copyLink}>
          <i className={`bi ${copied ? 'bi-check2' : 'bi-box-arrow-up'}`} aria-hidden="true" />
          <span>{copied ? 'Copied' : 'Share'}</span>
        </button>
      </div>
    </header>
  )
}
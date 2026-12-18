//src/components/Sidebar.jsx
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { NAV_LINKS } from './navLinks'

/* Future pages. Set ready: true once the route and page exist. */
const MORE_LINKS = [
  { to: '/watchlist', label: 'Watchlist', icon: 'bi-star', ready: false },
  { to: '/journal', label: 'Trade journal', icon: 'bi-journal-text', ready: false },
  { to: '/backtest', label: 'Backtesting', icon: 'bi-clock-history', ready: false },
  { to: '/calendar', label: 'Economic calendar', icon: 'bi-calendar-event', ready: false },
  { to: '/alerts', label: 'Alerts', icon: 'bi-bell', ready: false },
  { to: '/strategies', label: 'Strategies', icon: 'bi-lightbulb', ready: false },
]

/* Profile menu items. Set ready: true once the page exists. */
const MENU_LINKS = [
  { to: '/profile', label: 'Profile', icon: 'bi-person', ready: false },
  { to: '/settings', label: 'Settings', icon: 'bi-gear', ready: false },
  { to: '/help', label: 'Help & support', icon: 'bi-question-circle', ready: false },
]

const THEMES = [
  { id: 'light', label: 'Light', icon: 'bi-sun' },
  { id: 'dark', label: 'Dark', icon: 'bi-moon' },
  { id: 'system', label: 'System', icon: 'bi-display' },
]

const THEME_KEY = 'meta-theme'

function applyTheme(mode) {
  const dark =
    mode === 'dark' ||
    (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

function useTheme() {
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'light' } catch { return 'light' }
  })

  useEffect(() => {
    applyTheme(mode)
    try { localStorage.setItem(THEME_KEY, mode) } catch { /* ignore */ }
    if (mode !== 'system') return undefined
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [mode])

  return [mode, setMode]
}

function SideItem({ item, onNavigate }) {
  if (item.ready) {
    return (
      <NavLink
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        title={item.label}
        className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}
      >
        <i className={`bi ${item.icon}`} aria-hidden="true" />
        <span className="side-label">{item.label}</span>
      </NavLink>
    )
  }
  return (
    <button type="button" className="side-link is-soon" aria-disabled="true" aria-label={`${item.label}, coming soon`} title={`${item.label} (coming soon)`}>
      <i className={`bi ${item.icon}`} aria-hidden="true" />
      <span className="side-label">{item.label}</span>
      <span className="side-badge">Soon</span>
    </button>
  )
}

export default function Sidebar({ open, collapsed = false, onNavigate, onLogout, user }) {
  const name = user?.username || 'Account'
  const email = user?.email || ''
  const [moreOpen, setMoreOpen] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [theme, setTheme] = useTheme()
  const footRef = useRef(null)

  // The icon rail has no room for the "More" heading, so its links always show
  const showMore = moreOpen || collapsed

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => {
      if (footRef.current && !footRef.current.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  return (
    <>
      <aside className={`sidebar ${open ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}>
        <div className="side-brand">
          <span className="side-brand-name">meta_2.0</span>
        </div>

        <div className="side-scroll">
          <nav aria-label="Main">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                onClick={onNavigate}
                title={l.label}
                className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}
              >
                <i className={`bi ${l.icon}`} aria-hidden="true" />
                <span className="side-label">{l.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="side-group">
            <button
              type="button"
              className="side-group-head"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
            >
              <span>More</span>
              <i className={`bi bi-chevron-down ${moreOpen ? '' : 'collapsed'}`} aria-hidden="true" />
            </button>
            {showMore && (
              <nav aria-label="More">
                {MORE_LINKS.map((l) => (
                  <SideItem key={l.to} item={l} onNavigate={onNavigate} />
                ))}
              </nav>
            )}
          </div>
        </div>

        <div className="side-foot" ref={footRef}>
          {menuOpen && (
            <div className="pop profile-pop" role="menu">
              <div className="pop-head">
                <b>{name}</b>
                {email && <span>{email}</span>}
              </div>

              {MENU_LINKS.map((m) =>
                m.ready ? (
                  <Link
                    key={m.to}
                    to={m.to}
                    className="pop-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); onNavigate?.() }}
                  >
                    <i className={`bi ${m.icon}`} aria-hidden="true" />
                    {m.label}
                  </Link>
                ) : (
                  <button
                    key={m.to}
                    type="button"
                    className="pop-item is-soon"
                    role="menuitem"
                    aria-disabled="true"
                    title="Coming soon"
                  >
                    <i className={`bi ${m.icon}`} aria-hidden="true" />
                    {m.label}
                    <span className="side-badge">Soon</span>
                  </button>
                )
              )}

              <div className="pop-row">
                <span><i className="bi bi-palette" aria-hidden="true" />Theme</span>
                <div className="theme-seg" role="group" aria-label="Theme">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={theme === t.id ? 'on' : ''}
                      onClick={() => setTheme(t.id)}
                      aria-label={t.label}
                      title={t.label}
                    >
                      <i className={`bi ${t.icon}`} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="pop-sep" />
              <button
                type="button"
                className="pop-item danger"
                role="menuitem"
                onClick={() => { setMenuOpen(false); onLogout?.() }}
              >
                <i className="bi bi-box-arrow-right" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}

          <button
            type="button"
            className={`profile-btn ${menuOpen ? 'open' : ''}`}
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={collapsed ? name : undefined}
          >
            <span className="profile-avatar" aria-hidden="true">{name.charAt(0) || '?'}</span>
            <span className="profile-text">
              <b>{name}</b>
              <span> · Demo</span>
            </span>
            <i className="bi bi-chevron-expand" aria-hidden="true" />
          </button>
        </div>
      </aside>
      {open && <div className="sidebar-backdrop" onClick={onNavigate} aria-hidden="true" />}
    </>
  )
}
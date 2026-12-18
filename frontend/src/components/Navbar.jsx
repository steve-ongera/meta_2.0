export default function Navbar({ user, onLogout, onMenu }) {
  return (
    <header className="navbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Toggle menu">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 5h14M3 10h14M3 15h14" />
        </svg>
      </button>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <i style={{ height: 10 }} /><i style={{ height: 16 }} className="down" /><i style={{ height: 13 }} />
        </span>
        meta_2.0
      </div>
      <span className="demo-pill">Demo account trading only</span>
      <div className="nav-spacer" />
      <span className="nav-user">{user?.username}</span>
      <button className="btn ghost small" onClick={onLogout}>Sign out</button>
    </header>
  )
}

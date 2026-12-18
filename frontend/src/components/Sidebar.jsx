import { NavLink } from 'react-router-dom'

const LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/analysis', label: 'Analysis' },
  { to: '/knowledge', label: 'Knowledge' },
  { to: '/reports', label: 'Reports' },
]

export default function Sidebar({ open, onNavigate }) {
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <nav>
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} onClick={onNavigate}
            className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <p className="side-note">
        Reads FVG, BOS and liquidity from your screenshots, then proposes an entry, stop and target.
      </p>
    </aside>
  )
}

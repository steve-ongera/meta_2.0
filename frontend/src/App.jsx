import { useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { auth } from './services/api'
import Navbar from './components/Navbar.jsx'
import Sidebar from './components/Sidebar.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import Backtest from './pages/Backtest.jsx'
import Knowledge from './pages/Knowledge.jsx'
import Reports from './pages/Reports.jsx'

const COLLAPSE_KEY = 'meta-sidebar-collapsed'

function Shell({ user, onLogout, children }) {
  const [open, setOpen] = useState(false) // phone drawer
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
  }) // desktop rail
  const { pathname } = useLocation()

  // Phones slide the drawer in and out; larger screens shrink to an icon rail and back.
  const toggleMenu = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setOpen((o) => !o)
      return
    }
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0') } catch { /* ignore */ }
  }

  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      <Navbar user={user} onMenu={toggleMenu} />
      <Sidebar
        open={open}
        collapsed={collapsed}
        user={user}
        onNavigate={() => setOpen(false)}
        onLogout={onLogout}
        current={pathname}
      />
      <main className="main">{children}</main>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(auth.user)

  const handleLogin = (data) => { auth.save(data); setUser(data.user) }
  const handleLogout = () => { auth.clear(); setUser(null) }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login onLogin={handleLogin} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  return (
    <Shell user={user} onLogout={handleLogout}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/analysis" element={<Analysis />} />
        <Route path="/analysis/:id" element={<Analysis />} />
        <Route path="/backtest" element={<Backtest />} />
        <Route path="/backtest/:id" element={<Backtest />} />
        <Route path="/knowledge" element={<Knowledge />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}
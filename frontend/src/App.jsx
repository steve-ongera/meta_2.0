import { useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { auth } from './services/api'
import Navbar from './components/Navbar.jsx'
import Sidebar from './components/Sidebar.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import Knowledge from './pages/Knowledge.jsx'
import Reports from './pages/Reports.jsx'

function Shell({ user, onLogout, children }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  return (
    <div className="shell">
      <Navbar user={user} onLogout={onLogout} onMenu={() => setOpen((o) => !o)} />
      <Sidebar open={open} onNavigate={() => setOpen(false)} current={pathname} />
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
        <Route path="/knowledge" element={<Knowledge />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}

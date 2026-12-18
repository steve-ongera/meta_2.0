import { useState } from 'react'
import { login, register } from '../services/api'

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const data = mode === 'login' ? await login(username, password) : await register(username, password)
      onLogin(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-art" aria-hidden="true">
        <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
          <rect x="60" y="80" width="300" height="46" fill="#0E7C66" fillOpacity=".18" stroke="#0E7C66" />
          <path d="M20 215L90 190L150 205L215 120L275 132L380 60" fill="none" stroke="#C98A10" strokeWidth="3" />
          <line x1="60" y1="103" x2="360" y2="103" stroke="#C98A10" strokeWidth="2" />
          {[40, 80, 120, 160, 200, 240, 280, 320, 360].map((x, i) => (
            <g key={x}>
              <line x1={x} x2={x} y1={150 - i * 9} y2={235 - i * 9} stroke={i % 3 === 1 ? '#BF3A30' : '#0E7C66'} strokeWidth="2" />
              <rect x={x - 7} y={175 - i * 9} width="14" height={30 + (i % 3) * 10} fill={i % 3 === 1 ? '#BF3A30' : '#0E7C66'} />
            </g>
          ))}
        </svg>
        <h2>Upload four charts.<br />Get one clear plan.</h2>
        <p>H4, H1, M15 and M5 in. Liquidity, structure, gap and entry out, drawn on your own screenshot.</p>
      </div>
      <form className="login-card" onSubmit={submit}>
        <h1>{mode === 'login' ? 'Sign in' : 'Create account'}</h1>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required minLength={3} /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Please wait' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="link-btn" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
          {mode === 'login' ? 'No account yet? Create one' : 'Have an account? Sign in'}
        </button>
      </form>
    </div>
  )
}

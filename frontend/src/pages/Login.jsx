//src/pages/Login.jsx
import { useState } from 'react'
import { login, register } from '../services/api'
import logo from '../assets/logo.png'
import '../styles/login.css'

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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

  const switchMode = () => {
    setMode(mode === 'login' ? 'register' : 'login')
    setError('')
  }

  return (
    <div className="login-page">
      <header className="login-top">
        <span className="login-wordmark">meta_2.0</span>
      </header>

      <main className="login-main">
        <img className="login-mark" src={logo} alt="" />

        <h1 className="login-headline">Partner for big ambitions</h1>
        <p className="login-sub">
          Loading your ai markets 
        </p>

        <form className="login-card" onSubmit={submit}>
          <label>
            Username
            <span className="input-group">
              <i className="bi bi-person" aria-hidden="true" />
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                autoComplete="username"
                autoFocus
                required
                minLength={3}
              />
            </span>
          </label>

          <label>
            Password
            <span className="input-group has-action">
              <i className="bi bi-lock" aria-hidden="true" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
              />
              <button
                type="button"
                className="input-action"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
              </button>
            </span>
          </label>

          {error && (
            <p className="error">
              <i className="bi bi-exclamation-circle" aria-hidden="true" />
              {error}
            </p>
          )}

          <button className="btn primary big" disabled={busy}>
            {busy ? 'Please wait' : mode === 'login' ? 'Continue' : 'Create account'}
          </button>

          <div className="login-or" aria-hidden="true"><span>OR</span></div>

          <button type="button" className="btn big" onClick={switchMode}>
            {mode === 'login' ? 'Create a new account' : 'I already have an account'}
          </button>
        </form>

        <p className="login-foot">
          <i className="bi bi-shield-check" aria-hidden="true" />
          Demo environment — no live trades
        </p>
      </main>
    </div>
  )
}
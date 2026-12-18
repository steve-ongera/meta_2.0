//src/main.jsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

// Fonts (self-hosted via npm)
import '@fontsource-variable/inter'
import '@fontsource-variable/source-serif-4'

// Styles: order matters. Base, then Claude-style shell, then typography.
import './styles/main.css'
import './styles/shell.css'
import './styles/fonts.css'

import App from './App.jsx'

// Apply the saved theme before the first paint so the login page and
// every route use it too (the profile menu changes it later).
;(function initTheme() {
  let mode = 'light'
  try { mode = localStorage.getItem('meta-theme') || 'light' } catch { /* ignore */ }
  const dark =
    mode === 'dark' ||
    (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
})()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
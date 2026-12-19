// Every backend call lives here. Vite proxies /api and /media to Django (127.0.0.1:8000).
const BASE = '/api'

export const auth = {
  get token() { return localStorage.getItem('meta_token') },
  get user() { try { return JSON.parse(localStorage.getItem('meta_user')) } catch { return null } },
  save(data) {
    localStorage.setItem('meta_token', data.token)
    localStorage.setItem('meta_user', JSON.stringify(data.user))
  },
  clear() {
    localStorage.removeItem('meta_token')
    localStorage.removeItem('meta_user')
  },
}

async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  if (auth.token) headers.Authorization = `Token ${auth.token}`
  let payload
  if (form) payload = form
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }

  let res
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload })
  } catch {
    throw new Error('Cannot reach the backend. Is "python manage.py runserver" running?')
  }
  if (res.status === 401) {
    auth.clear()
    if (!location.pathname.startsWith('/login')) location.href = '/login'
    throw new Error('Please sign in again.')
  }
  if (res.status === 204) return null
  let data = null
  try { data = await res.json() } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.detail || data?.errors?.join(' ') || `Request failed (${res.status})`)
    err.data = data
    throw err
  }
  return data
}

// ---- auth
export const login = (username, password) => request('/auth/login/', { method: 'POST', body: { username, password } })
export const register = (username, password, email = '') =>
  request('/auth/register/', { method: 'POST', body: { username, password, email } })
export const me = () => request('/auth/me/')

// ---- dashboard + reports
export const getDashboard = () => request('/dashboard/')
export const getReports = () => request('/reports/')

// ---- knowledge
export const getKnowledgeStatus = () => request('/knowledge/status/')
export const listDocuments = () => request('/knowledge/documents/')
export const uploadDocuments = (files) => {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  return request('/knowledge/documents/', { method: 'POST', form })
}
export const deleteDocument = (id) => request(`/knowledge/documents/${id}/`, { method: 'DELETE' })

export const uploadImages = ({ files, timeframe = 'auto', symbol = '' }) => {
  const form = new FormData()
  form.append('timeframe', timeframe)
  form.append('symbol', symbol)
  files.forEach((f) => form.append('images', f))
  return request('/knowledge/images/', { method: 'POST', form })
}
export const listNotes = () => request('/knowledge/notes/')
export const deleteNote = (id) => request(`/knowledge/notes/${id}/`, { method: 'DELETE' })

export const listScreenshots = (timeframe) =>
  request(`/knowledge/screenshots/${timeframe ? `?timeframe=${timeframe}` : ''}`)
export const deleteScreenshot = (id) => request(`/knowledge/screenshots/${id}/`, { method: 'DELETE' })

// ---- analysis
export const runAnalysis = ({ files, symbol = '', m5High = '', m5Low = '' }) => {
  const form = new FormData()
  Object.entries(files).forEach(([tf, f]) => form.append(tf, f))
  form.append('symbol', symbol)
  if (m5High !== '') form.append('m5_high', m5High)
  if (m5Low !== '') form.append('m5_low', m5Low)
  return request('/analysis/run/', { method: 'POST', form })
}
export const listAnalyses = () => request('/analysis/')
export const getAnalysis = (id) => request(`/analysis/${id}/`)
export const updateAnalysis = (id, patch) => request(`/analysis/${id}/`, { method: 'PATCH', body: patch })
export const deleteAnalysis = (id) => request(`/analysis/${id}/`, { method: 'DELETE' })

// ---- backtesting (2 charts: H4 + M5, or all 4)
export const runBacktest = ({ files, symbol = '', m5High = '', m5Low = '', notes = '', side = '', outcome = '' }) => {
  const form = new FormData()
  Object.entries(files).forEach(([tf, f]) => { if (f) form.append(tf, f) })
  form.append('symbol', symbol)
  if (m5High !== '') form.append('m5_high', m5High)
  if (m5Low !== '') form.append('m5_low', m5Low)
  if (notes) form.append('notes', notes)
  if (side) form.append('side', side)
  if (outcome) form.append('outcome', outcome)
  return request('/backtests/run/', { method: 'POST', form })
}
export const listBacktests = () => request('/backtests/')
export const getBacktest = (id) => request(`/backtests/${id}/`)
export const updateBacktest = (id, patch) => request(`/backtests/${id}/`, { method: 'PATCH', body: patch })
export const deleteBacktest = (id) => request(`/backtests/${id}/`, { method: 'DELETE' })
export const getBacktestStats = () => request('/backtests/stats/')
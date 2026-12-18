import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getDashboard } from '../services/api'
import KnowledgeMeter from '../components/KnowledgeMeter.jsx'

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => { getDashboard().then(setData).catch((e) => setError(e.message)) }, [])

  return (
    <div className="page">
      <h1 className="page-title">Dashboard</h1>
      {error && <p className="error">{error}</p>}
      <KnowledgeMeter status={data?.knowledge} onAnalyze={() => navigate('/analysis')} />

      {data && (
        <>
          <div className="tiles">
            <div className="tile"><b>{data.totals.analyses}</b><span>Analyses run</span></div>
            <div className="tile"><b>{data.totals.signals}</b><span>Buy or sell plans</span></div>
            <div className="tile"><b>{data.totals.pending}</b><span>Waiting for an outcome</span></div>
          </div>

          <section className="card">
            <div className="card-head"><h2>Recent analyses</h2><Link to="/reports">All reports</Link></div>
            {data.recent.length === 0 ? (
              <p className="empty">No analyses yet. Press "Analyze the market" and upload your four screenshots.</p>
            ) : (
              <table className="table">
                <thead><tr><th>When</th><th>Symbol</th><th>Signal</th><th>Confidence</th><th>Outcome</th></tr></thead>
                <tbody>
                  {data.recent.map((a) => (
                    <tr key={a.id}>
                      <td><Link to={`/analysis/${a.id}`}>{new Date(a.created).toLocaleString()}</Link></td>
                      <td>{a.symbol || 'n/a'}</td>
                      <td><span className={`sig ${a.signal.toLowerCase()}`}>{a.signal}</span></td>
                      <td>{a.confidence}%</td>
                      <td>{a.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  )
}

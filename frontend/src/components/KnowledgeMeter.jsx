// The battery: how much material the system has been given. It is NOT an accuracy score.
export default function KnowledgeMeter({ status, onAnalyze, compact = false }) {
  const pct = status?.percent ?? 0
  const tone = pct < 30 ? 'low' : pct < 60 ? 'mid' : 'high'
  const noteCount = (status?.counts.documents ?? 0) + (status?.counts.image_notes ?? 0)
  return (
    <section className={`meter ${compact ? 'compact' : ''}`}>
      <div className="meter-head">
        <div>
          <div className="meter-pct">{pct.toFixed(1)}<span>%</span></div>
          <div className="meter-level">{status?.level ?? 'Loading'} knowledge</div>
        </div>
        {onAnalyze && <button className="btn primary big" onClick={onAnalyze}>Analyze the market</button>}
      </div>

      <div className={`battery ${tone}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="battery-body">
          <div className="battery-fill" style={{ width: `${Math.max(pct, 0.8)}%` }} />
          {[25, 50, 75].map((m) => <span key={m} className="battery-tick" style={{ left: `${m}%` }} />)}
        </div>
        <div className="battery-cap" />
      </div>

      {!compact && status && (
        <>
          <div className="meter-parts">
            <div><b>{status.parts.notes}</b> / 25<span>Notes: PDFs and images ({noteCount})</span></div>
            <div><b>{status.parts.screenshots}</b> / 50<span>Training charts</span></div>
            <div><b>{status.parts.teaching}</b> / 25<span>Self-checks and outcomes ({status.counts.checked + status.counts.reviewed})</span></div>
          </div>
          <div className="tf-counts">
            {Object.entries(status.counts.screenshots).map(([tf, n]) => (
              <span key={tf} className="chip">{tf}: {n}</span>
            ))}
          </div>
          {status.tips.length > 0 && (
            <ul className="tips">{status.tips.map((t) => <li key={t}>{t}</li>)}</ul>
          )}
          <p className="fine">
            This shows how much material the system has been given, not how accurate it is.
            Check Reports for real results.
          </p>
        </>
      )}
    </section>
  )
}
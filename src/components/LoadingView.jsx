export default function LoadingView({ postcode, steps, onCancel }) {
  return (
    <div className="loading-wrap">
      <div className="loading-gauge">
        <svg viewBox="0 0 300 300" width="300" height="300">
          <circle cx="150" cy="150" r="118" fill="none" stroke="rgba(236,233,226,0.07)" strokeWidth="10" />
          <circle cx="150" cy="150" r="118" fill="none" stroke="#e8b33d" strokeWidth="10"
            strokeLinecap="round" strokeDasharray="160 600"
            style={{ filter: "drop-shadow(0 0 10px #e8b33d)" }} />
        </svg>
        <div className="loading-center">
          <div className="phase">Reading {postcode}…</div>
          <div className="elapsed">live ABS open data · no API key</div>
        </div>
      </div>

      <div className="activity">
        <div className="activity-head">
          <span>Fetching</span>
          <span>{steps.filter((s) => s.done).length}/{steps.length}</span>
        </div>
        <div className="activity-body">
          {steps.map((s) => (
            <div className="activity-row" key={s.id}>
              <span className={s.done ? "tick" : "pending"}>{s.done ? "✓" : "◌"}</span>
              <span className="q">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      <button type="button" className="ghost-btn cancel" onClick={onCancel}>Cancel</button>
    </div>
  );
}

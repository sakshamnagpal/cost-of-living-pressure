import { scoreColor } from "../lib/ui.js";

export default function HistoryStrip({ history, activeId, onSelect, onDelete }) {
  if (!history.length) return null;
  return (
    <div className="history-strip">
      <span className="strip-label">Saved readings</span>
      {history.map((h) => (
        <span key={h.id} className={`history-chip${h.id === activeId ? " active" : ""}`}>
          <button
            type="button"
            className="history-load"
            title={`${h.data.region_name}, ${h.data.state} — ${new Date(h.ts).toLocaleString("en-AU")}`}
            onClick={() => onSelect(h)}
          >
            <span className="dot" style={{ background: scoreColor(h.data.overall_score) }} />
            {h.data.postcode}
            <strong>{h.data.overall_score}</strong>
          </button>
          <button type="button" className="history-del" aria-label={`Delete ${h.data.postcode}`} onClick={() => onDelete(h.id)}>×</button>
        </span>
      ))}
    </div>
  );
}

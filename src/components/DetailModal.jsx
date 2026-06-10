import { useEffect } from "react";
import { scoreColor, severityLabel, TREND_META } from "../lib/ui.js";
import Sparkline from "./Sparkline.jsx";

export default function DetailModal({ def, data, weight, onWeight, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!def || !data) return null;
  const col = scoreColor(data.score);
  const trend = TREND_META[data.trend] || TREND_META.stable;

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={def.label}>
        <div className="modal-head">
          <div className="cat-name">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
              stroke={col} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d={def.icon} />
            </svg>
            {def.label}
          </div>
          <button type="button" className="ghost-btn" onClick={onClose}>Close ✕</button>
        </div>

        <div className="modal-score-row">
          <span className="modal-score" style={{ color: col, textShadow: `0 0 40px ${col}44` }}>{data.score}</span>
          <div className="modal-score-meta">
            <span className="severity" style={{ color: col }}>{severityLabel(data.score)}</span>
            <span className="trend-tag" style={{ color: trend.color }}>{trend.glyph} {trend.word} over the last 12 months</span>
          </div>
        </div>

        <div className="meter big"><div style={{ width: `${data.score}%`, background: col }} /></div>

        <p className="modal-insight">{data.insight}</p>
        <div className="cat-stat">{data.key_stat}</div>

        {data.plans?.length > 0 && (
          <div className="plan-list">
            <div className="plan-row head">
              <span>Live plans sampled (CDR)</span><span>Usage</span><span>Supply</span>
            </div>
            {data.plans.map((p, i) => (
              <div className="plan-row" key={i}>
                <span className="plan-name">{p.brand} · {p.name}</span>
                <span>{p.usage_c_kwh != null ? `${p.usage_c_kwh}c/kWh` : "—"}</span>
                <span>{p.supply_c_day != null ? `${p.supply_c_day}c/day` : "—"}</span>
              </div>
            ))}
          </div>
        )}

        {data.spark && <Sparkline spark={data.spark} color={col} />}
        {data.spend_spark && <Sparkline spark={data.spend_spark} color="#8d8a83" />}

        <div className="modal-weight">
          <label htmlFor="modal-weight-slider">Weight in your spending mix</label>
          <div className="weight-row">
            <input
              id="modal-weight-slider"
              type="range" min="0" max="200" step="5"
              value={weight}
              style={{ accentColor: col }}
              onChange={(e) => onWeight(Number(e.target.value))}
            />
            <span className="weight-val">{weight}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

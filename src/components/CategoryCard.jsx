import { useEffect, useState } from "react";
import { scoreColor, TREND_META, useCountUp } from "../lib/ui.js";

export default function CategoryCard({ def, data, delay, onOpen }) {
  const col = scoreColor(data.score);
  const trend = TREND_META[data.trend] || TREND_META.stable;
  const shown = useCountUp(data.score, 1100);
  const [w, setW] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setW(data.score), 120 + delay * 1000);
    return () => clearTimeout(t);
  }, [data.score, delay]);

  return (
    <button type="button" className="cat-card" style={{ animationDelay: `${delay}s` }} onClick={onOpen}>
      <div className="cat-top">
        <div className="cat-name">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke={col} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={def.icon} />
          </svg>
          {def.label}
        </div>
        <span className="trend-tag" style={{ color: trend.color }}>
          {trend.glyph} {trend.word}
        </span>
      </div>
      <div className="cat-score-row">
        <span className="cat-score" style={{ color: col }}>{shown}</span>
      </div>
      <div className="meter"><div style={{ width: `${w}%`, background: col }} /></div>
      <p className="cat-insight">{data.insight}</p>
      <div className="cat-stat">{data.key_stat}</div>
    </button>
  );
}

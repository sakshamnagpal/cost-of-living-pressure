import { useEffect, useState } from "react";
import { arcPath, polar, scoreColor, severityLabel, useCountUp } from "../lib/ui.js";

export default function Gauge({ score, compact = false, sublabel = "/ 100 PRESSURE INDEX" }) {
  const size = 360;
  const c = size / 2;
  const r = 150;
  const sweep = 260;
  const start = -sweep / 2;
  const end = sweep / 2;
  const arcLen = 2 * Math.PI * r * (sweep / 360);
  const [frac, setFrac] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setFrac(Math.max(0.004, score / 100)), 80);
    return () => clearTimeout(t);
  }, [score]);

  const shown = useCountUp(score);
  const col = scoreColor(score);

  const ticks = [];
  for (let i = 0; i <= 20; i++) {
    const deg = start + (sweep * i) / 20;
    const major = i % 5 === 0;
    const [x1, y1] = polar(c, c, r + 14, deg);
    const [x2, y2] = polar(c, c, r + (major ? 26 : 21), deg);
    ticks.push(
      <line
        key={i}
        x1={x1} y1={y1} x2={x2} y2={y2}
        stroke={major ? "rgba(236,233,226,0.35)" : "rgba(236,233,226,0.14)"}
        strokeWidth={major ? 2 : 1}
      />,
    );
  }

  return (
    <div className={`gauge-box${compact ? " compact" : ""}`} style={{ aspectRatio: "360 / 300" }}>
      <svg viewBox={`0 0 ${size} ${size * 0.86}`} width="100%" style={{ overflow: "visible" }}>
        <g>{ticks}</g>
        <path
          d={arcPath(c, c, r, start, end)}
          fill="none"
          stroke="rgba(236,233,226,0.09)"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <path
          d={arcPath(c, c, r, start, end)}
          fill="none"
          stroke={col}
          strokeWidth="13"
          strokeLinecap="round"
          strokeDasharray={`${frac * arcLen} ${arcLen + 20}`}
          style={{
            transition: "stroke-dasharray 1.4s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.6s",
            filter: `drop-shadow(0 0 14px ${col})`,
            opacity: 0.95,
          }}
        />
        <text x={polar(c, c, r + 40, start)[0]} y={polar(c, c, r + 40, start)[1] + 4}
          textAnchor="middle" fill="#55534e" fontFamily="JetBrains Mono" fontSize="11">0</text>
        <text x={polar(c, c, r + 40, end)[0]} y={polar(c, c, r + 40, end)[1] + 4}
          textAnchor="middle" fill="#55534e" fontFamily="JetBrains Mono" fontSize="11">100</text>
      </svg>
      <div className="gauge-inner">
        <div className="big-score" style={{ color: col, textShadow: `0 0 50px ${col}55` }}>{shown}</div>
        <div className="score-denom">{sublabel}</div>
        <div className="severity" style={{ color: col }}>{severityLabel(score)}</div>
      </div>
    </div>
  );
}

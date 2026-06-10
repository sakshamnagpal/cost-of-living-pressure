import { useEffect, useState } from "react";
import { CATEGORY_DEFS } from "../api/abs.js";

export function scoreColor(s) {
  const hue = 160 - (Math.max(0, Math.min(100, s)) / 100) * 155; // teal -> red
  return `hsl(${hue} 72% 56%)`;
}

export function severityLabel(s) {
  if (s < 20) return "Minimal pressure";
  if (s < 40) return "Mild pressure";
  if (s < 60) return "Moderate pressure";
  if (s < 80) return "High pressure";
  return "Severe pressure";
}

export const TREND_META = {
  rising: { glyph: "▲", word: "Rising", color: "#e96d3f" },
  stable: { glyph: "●", word: "Stable", color: "#8d8a83" },
  easing: { glyph: "▼", word: "Easing", color: "#2dd4a7" },
};

export function useCountUp(target, duration = 1300, run = true) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!run) return undefined;
    let raf;
    let start;
    const tick = (t) => {
      if (start === undefined) start = t;
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, run]);
  return val;
}

export function polar(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

export function arcPath(cx, cy, r, startDeg, endDeg) {
  const [sx, sy] = polar(cx, cy, r, startDeg);
  const [ex, ey] = polar(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

export const DEFAULT_WEIGHTS = Object.fromEntries(CATEGORY_DEFS.map((c) => [c.key, 100]));

export function isDefaultWeights(weights) {
  return CATEGORY_DEFS.every((c) => (weights[c.key] ?? 100) === 100);
}

/** Weighted mean of category scores using the user's spending mix (0–200% per category). */
export function personalScore(categories, weights) {
  let totalW = 0;
  let sum = 0;
  for (const def of CATEGORY_DEFS) {
    const w = weights[def.key] ?? 100;
    totalW += w;
    sum += w * (categories[def.key]?.score ?? 0);
  }
  return totalW ? Math.round(sum / totalW) : 0;
}

export function summaryText(data) {
  const lines = [
    `Cost-of-Living Pressure — ${data.postcode} ${data.region_name}, ${data.state}`,
    `Overall: ${data.overall_score}/100 (${severityLabel(data.overall_score)}, ${data.overall_trend})`,
    data.summary,
    "",
    ...CATEGORY_DEFS.map((def) => {
      const c = data.categories[def.key];
      return `${def.label}: ${c.score}/100 ${TREND_META[c.trend]?.glyph || ""} — ${c.key_stat}`;
    }),
    "",
    `Sources: ${data.sources.join(", ")}`,
  ];
  return lines.join("\n");
}

import { useMemo, useState } from "react";
import { CATEGORY_DEFS } from "../api/abs.js";
import { scoreColor, TREND_META } from "../lib/ui.js";
import Gauge from "./Gauge.jsx";

function ComparePicker({ history, value, onChange, exclude }) {
  return (
    <select className="compare-select" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>Select a saved reading…</option>
      {history.map((h) => (
        <option key={h.id} value={h.id} disabled={h.id === exclude}>
          {h.data.postcode} — {h.data.region_name}, {h.data.state} ({h.data.overall_score})
        </option>
      ))}
    </select>
  );
}

export default function CompareView({ history }) {
  const [aId, setAId] = useState(history[0]?.id ?? null);
  const [bId, setBId] = useState(history.find((h) => h.id !== history[0]?.id)?.id ?? null);

  const a = useMemo(() => history.find((h) => h.id === aId), [history, aId]);
  const b = useMemo(() => history.find((h) => h.id === bId), [history, bId]);

  if (history.length < 2) {
    return (
      <div className="empty">
        <div className="ghost-score">VS</div>
        <h2>Run at least two readings to compare</h2>
        <p>
          Analyse two different postcodes from the Dashboard tab — every completed reading is
          saved here automatically, ready to compare side by side.
        </p>
      </div>
    );
  }

  return (
    <div className="results compare">
      <div className="compare-pickers">
        <ComparePicker history={history} value={aId} onChange={setAId} exclude={bId} />
        <span className="vs-badge">VS</span>
        <ComparePicker history={history} value={bId} onChange={setBId} exclude={aId} />
      </div>

      {a && b && (
        <>
          <div className="compare-gauges">
            {[a, b].map((h) => (
              <div className="centre compare-col" key={h.id}>
                <div className="kicker">{h.data.postcode} · {h.data.region_name}, {h.data.state}</div>
                <Gauge score={h.data.overall_score} compact />
                <p className="summary small">{h.data.summary}</p>
              </div>
            ))}
          </div>

          <div className="compare-table">
            <div className="compare-row head">
              <span className="cr-a">{a.data.postcode}</span>
              <span className="cr-label">Category</span>
              <span className="cr-b">{b.data.postcode}</span>
            </div>
            {CATEGORY_DEFS.map((def) => {
              const ca = a.data.categories[def.key];
              const cb = b.data.categories[def.key];
              const delta = ca.score - cb.score;
              const ta = TREND_META[ca.trend] || TREND_META.stable;
              const tb = TREND_META[cb.trend] || TREND_META.stable;
              return (
                <div className="compare-row" key={def.key}>
                  <div className="cr-a">
                    <span className="cr-score" style={{ color: scoreColor(ca.score) }}>{ca.score}</span>
                    <span className="trend-tag" style={{ color: ta.color }}>{ta.glyph}</span>
                    <div className="cr-bar right">
                      <div style={{ width: `${ca.score}%`, background: scoreColor(ca.score) }} />
                    </div>
                  </div>
                  <div className="cr-label">
                    {def.label}
                    <span className={`cr-delta${delta === 0 ? " even" : ""}`}>
                      {delta === 0 ? "even" : delta > 0 ? `+${delta} left` : `+${-delta} right`}
                    </span>
                  </div>
                  <div className="cr-b">
                    <div className="cr-bar">
                      <div style={{ width: `${cb.score}%`, background: scoreColor(cb.score) }} />
                    </div>
                    <span className="trend-tag" style={{ color: tb.color }}>{tb.glyph}</span>
                    <span className="cr-score" style={{ color: scoreColor(cb.score) }}>{cb.score}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="compare-stats">
            {a.data.economy && b.data.economy && (
              <div className="compare-stat-row">
                <span className="csr-label">Wages YoY / unemployment</span>
                {[a, b].map((h) => (
                  <span className="csr-stat" key={h.id}>
                    {h.data.economy.wage_yoy_state != null ? `+${h.data.economy.wage_yoy_state}%` : "n/a"}
                    {h.data.economy.unemployment_state != null ? ` · ${h.data.economy.unemployment_state}% unemp` : ""}
                  </span>
                ))}
              </div>
            )}
            {a.data.energy_plans?.cheapest && b.data.energy_plans?.cheapest && (
              <div className="compare-stat-row">
                <span className="csr-label">Electricity plans (live)</span>
                {[a, b].map((h) => (
                  <span className="csr-stat" key={h.id}>
                    {h.data.energy_plans.plan_count} plans · from {h.data.energy_plans.cheapest.usage_c_kwh}c/kWh
                  </span>
                ))}
              </div>
            )}
            {a.data.local?.tenure && b.data.local?.tenure && (
              <div className="compare-stat-row">
                <span className="csr-label">Tenure (own / mortgage / rent)</span>
                {[a, b].map((h) => {
                  const t = h.data.local.tenure;
                  return (
                    <span className="csr-stat" key={h.id}>
                      {Math.round(t.outright_pct)}% / {Math.round(t.mortgage_pct)}% / {Math.round(t.renter_pct)}%
                    </span>
                  );
                })}
              </div>
            )}
            {a.data.local && b.data.local && (
              <>
                <div className="compare-stat-row">
                  <span className="csr-label">Est. rent / burden</span>
                  <span className="csr-stat">${a.data.local.median_rent_now_est}/wk · {a.data.local.rent_burden_pct}% of income</span>
                  <span className="csr-stat">${b.data.local.median_rent_now_est}/wk · {b.data.local.rent_burden_pct}% of income</span>
                </div>
                <div className="compare-stat-row">
                  <span className="csr-label">SEIFA (IRSAD / IER)</span>
                  <span className="csr-stat">{a.data.local.seifa_irsad_pct ?? "n/a"} / {a.data.local.seifa_ier_pct ?? "n/a"} pct</span>
                  <span className="csr-stat">{b.data.local.seifa_irsad_pct ?? "n/a"} / {b.data.local.seifa_ier_pct ?? "n/a"} pct</span>
                </div>
              </>
            )}
            {CATEGORY_DEFS.map((def) => (
              <div className="compare-stat-row" key={def.key}>
                <span className="csr-label">{def.label}</span>
                <span className="csr-stat">{a.data.categories[def.key].key_stat}</span>
                <span className="csr-stat">{b.data.categories[def.key].key_stat}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

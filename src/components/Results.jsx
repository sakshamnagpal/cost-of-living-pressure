import { useMemo, useState } from "react";
import { CATEGORY_DEFS } from "../api/abs.js";
import { personalScore, summaryText, TREND_META } from "../lib/ui.js";
import Gauge from "./Gauge.jsx";
import CategoryCard from "./CategoryCard.jsx";
import WeightsPanel from "./WeightsPanel.jsx";
import DetailModal from "./DetailModal.jsx";
import LocalProfile from "./LocalProfile.jsx";
import EconomyStrip from "./EconomyStrip.jsx";

export default function Results({ data, ts, weights, setWeights, onRerun, busy }) {
  const [mode, setMode] = useState("index"); // index | mix
  const [openKey, setOpenKey] = useState(null);
  const [copied, setCopied] = useState(false);

  const cats = useMemo(
    () => CATEGORY_DEFS.map((def) => ({ def, data: data.categories[def.key] })),
    [data],
  );
  const left = cats.slice(0, 4);
  const right = cats.slice(4);
  const overallTrend = TREND_META[data.overall_trend] || TREND_META.stable;
  const mixScore = useMemo(() => personalScore(data.categories, weights), [data, weights]);
  const score = mode === "mix" ? mixScore : data.overall_score;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pressure-${data.postcode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText(data));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };

  const openDef = CATEGORY_DEFS.find((d) => d.key === openKey);

  return (
    <div className="results">
      <div className="region-line">
        <span className="pc">{data.postcode}</span>
        <h2>{data.region_name}</h2>
        <span className="st">{data.state} · Australia</span>
        <div className="region-actions">
          <button type="button" className="ghost-btn" onClick={copySummary}>{copied ? "Copied ✓" : "Copy summary"}</button>
          <button type="button" className="ghost-btn" onClick={exportJson}>Export JSON</button>
          <button type="button" className="ghost-btn" onClick={onRerun} disabled={busy}>↻ Re-run</button>
        </div>
      </div>

      <div className="dash">
        <div className="side-col">
          {left.map((c, i) => (
            <CategoryCard key={c.def.key} def={c.def} data={c.data}
              delay={0.15 + i * 0.09} onOpen={() => setOpenKey(c.def.key)} />
          ))}
        </div>

        <div className="centre">
          <div className="mode-toggle" role="tablist" aria-label="Score mode">
            <button type="button" role="tab" aria-selected={mode === "index"}
              className={mode === "index" ? "on" : ""} onClick={() => setMode("index")}>
              Regional index
            </button>
            <button type="button" role="tab" aria-selected={mode === "mix"}
              className={mode === "mix" ? "on" : ""} onClick={() => setMode("mix")}>
              My mix · {mixScore}
            </button>
          </div>
          <Gauge
            score={score}
            sublabel={mode === "mix" ? "/ 100 WEIGHTED TO YOUR SPENDING" : "/ 100 PRESSURE INDEX"}
          />
          <div className="overall-trend" style={{ color: overallTrend.color }}>
            {overallTrend.glyph} Overall pressure {overallTrend.word.toLowerCase()}
          </div>
          <p className="summary">{data.summary}</p>
        </div>

        <div className="side-col">
          {right.map((c, i) => (
            <CategoryCard key={c.def.key} def={c.def} data={c.data}
              delay={0.15 + i * 0.09} onOpen={() => setOpenKey(c.def.key)} />
          ))}
        </div>
      </div>

      <EconomyStrip state={data.state} economy={data.economy} mortgage={data.mortgage_rates} />

      <LocalProfile postcode={data.postcode} local={data.local} />

      <WeightsPanel weights={weights} setWeights={setWeights} categories={data.categories} />

      <div className="foot">
        <div className="notes">{data.data_notes}</div>
        <div className="srcs">
          {data.sources.map((s, i) => <span className="src-tag" key={i}>{s}</span>)}
        </div>
        <div className="disclaimer">
          Computed in your browser from ABS open data
          {ts ? ` on ${new Date(ts).toLocaleString("en-AU")}` : ""}.
          Score formula: 50 = inflation at the RBA target midpoint; each percentage point of
          category inflation (adjusted for your capital city&apos;s CPI gap) moves the score 9 points,
          with state spending growth contributing up to ±10. Housing is tenure-weighted from the
          postcode&apos;s Census tenure mix: renters carry rent inflation plus the local rent burden
          vs national (±15), mortgaged households carry all-groups inflation plus the local
          mortgage burden (±12), and outright owners sit on a low floor of 35. The postcode&apos;s
          SEIFA economic-resources percentile shifts essentials (groceries, fuel, energy,
          healthcare) up to ±6. State economy: the real-wage gap (city CPI minus state wage
          growth) shifts every score up to ±8, and unemployment relative to the national rate
          up to ±3. Energy plan and home-loan figures are live CDR reference data and don&apos;t
          affect scores. Indicative only — not financial advice.
        </div>
      </div>

      {openDef && (
        <DetailModal
          def={openDef}
          data={data.categories[openDef.key]}
          weight={weights[openDef.key] ?? 100}
          onWeight={(v) => setWeights({ ...weights, [openDef.key]: v })}
          onClose={() => setOpenKey(null)}
        />
      )}
    </div>
  );
}

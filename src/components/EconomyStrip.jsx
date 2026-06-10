const signed = (x, suffix = "%") => (x >= 0 ? "+" : "") + x + suffix;

const DIR_WORD = { rising: "rising", easing: "falling", stable: "steady" };

export default function EconomyStrip({ state, economy, mortgage }) {
  if (!economy && !mortgage) return null;
  const gap = economy?.real_wage_gap;
  const gapColor = gap == null ? undefined : gap > 0.1 ? "#e96d3f" : gap < -0.1 ? "#2dd4a7" : undefined;

  return (
    <section className="local-panel econ-panel">
      <div className="lp-head">
        <h3>Economic context · {state}</h3>
        <span className="lp-src">ABS Wage Price Index + Labour Force · live CDR home-loan rates</span>
      </div>
      <div className="lp-grid">
        {economy?.wage_yoy_state != null && (
          <div className="lp-tile">
            <span className="lp-label">Wages vs prices</span>
            <span className="lp-value">{signed(economy.wage_yoy_state)}<small> wages YoY</small></span>
            <span className="lp-sub">
              vs {signed(economy.city_cpi_yoy)} CPI{gap != null && (
                <> · real-wage gap <strong style={{ color: gapColor }}>{signed(gap, "pp")}</strong></>
              )}
            </span>
          </div>
        )}
        {economy?.unemployment_state != null && (
          <div className="lp-tile">
            <span className="lp-label">Unemployment</span>
            <span className="lp-value">{economy.unemployment_state}<small>% {state}</small></span>
            <span className="lp-sub">
              {economy.unemployment_aus != null ? `vs ${economy.unemployment_aus}% nationally · ` : ""}
              {DIR_WORD[economy.unemployment_dir] || "steady"} over 6 months
            </span>
          </div>
        )}
        {mortgage && (
          <div className="lp-tile">
            <span className="lp-label">Home-loan rates now</span>
            <span className="lp-value">{mortgage.best_pct}<small>% variable</small></span>
            <span className="lp-sub">
              best advertised of the big four · avg {mortgage.avg_pct}% ({mortgage.banks.map((b) => b.brand).join("/")})
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

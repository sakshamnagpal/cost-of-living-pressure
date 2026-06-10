import { scoreColor } from "../lib/ui.js";

function PctBar({ pct, label }) {
  if (pct == null) return <span className="lp-value">n/a</span>;
  return (
    <div className="lp-pct">
      <div className="lp-pct-bar">
        <div style={{ width: `${pct}%`, background: scoreColor(100 - pct) }} />
      </div>
      <span className="lp-pct-label">{pct}{label}</span>
    </div>
  );
}

const TENURE_SEGMENTS = [
  { key: "outright_pct", label: "outright", color: "#2dd4a7" },
  { key: "mortgage_pct", label: "mortgaged", color: "#e8b33d" },
  { key: "renter_pct", label: "renting", color: "#e96d3f" },
];

function TenureBar({ tenure }) {
  const total = TENURE_SEGMENTS.reduce((a, s) => a + (tenure[s.key] ?? 0), 0);
  return (
    <>
      <div className="lp-tenure-bar">
        {TENURE_SEGMENTS.map((s) => (
          <div key={s.key} style={{ width: `${(tenure[s.key] / total) * 100}%`, background: s.color }} />
        ))}
      </div>
      <span className="lp-sub">
        {TENURE_SEGMENTS.map((s, i) => (
          <span key={s.key}>
            {i > 0 && " · "}
            <span style={{ color: s.color }}>■</span> {Math.round(tenure[s.key])}% {s.label}
          </span>
        ))}
        {tenure.national ? ` (national ${Math.round(tenure.national.outright_pct)}/${Math.round(tenure.national.mortgage_pct)}/${Math.round(tenure.national.renter_pct)})` : ""}
      </span>
    </>
  );
}

export default function LocalProfile({ postcode, local }) {
  if (!local) return null;
  const burdenDelta = local.national_rent_burden_pct != null
    ? local.rent_burden_pct - local.national_rent_burden_pct
    : null;

  return (
    <section className="local-panel">
      <div className="lp-head">
        <h3>Postal area {postcode} · local profile</h3>
        <span className="lp-src">ABS Census 2021 + SEIFA 2021 · rent indexed to today via rents CPI</span>
      </div>
      <div className="lp-grid">
        <div className="lp-tile">
          <span className="lp-label">Est. median rent now</span>
          <span className="lp-value">${local.median_rent_now_est}<small>/wk</small></span>
          <span className="lp-sub">${local.median_rent_2021}/wk at Census 2021{local.national.rent_now_est ? ` · national est. $${local.national.rent_now_est}/wk` : ""}</span>
        </div>
        <div className="lp-tile">
          <span className="lp-label">Median household income</span>
          <span className="lp-value">${local.median_household_income.toLocaleString()}<small>/wk</small></span>
          <span className="lp-sub">Census 2021{local.national.household_income ? ` · national $${local.national.household_income.toLocaleString()}/wk` : ""}</span>
        </div>
        <div className="lp-tile">
          <span className="lp-label">Rent burden</span>
          <span className="lp-value">{local.rent_burden_pct}<small>% of income</small></span>
          <span className="lp-sub">
            {local.national_rent_burden_pct != null
              ? `vs ${local.national_rent_burden_pct}% nationally (${burdenDelta >= 0 ? "+" : ""}${Math.round(burdenDelta * 10) / 10}pp)`
              : "national benchmark unavailable"}
          </span>
        </div>
        <div className="lp-tile">
          <span className="lp-label">Socio-economic rank (SEIFA)</span>
          <PctBar pct={local.seifa_irsad_pct} label="th pct advantage (IRSAD)" />
          <PctBar pct={local.seifa_ier_pct} label="th pct economic resources (IER)" />
        </div>
        {local.tenure && (
          <div className="lp-tile lp-tenure">
            <span className="lp-label">Who&apos;s exposed to housing costs</span>
            <TenureBar tenure={local.tenure} />
            <span className="lp-sub">
              outright owners face neither rent inflation nor rate rises — the housing score weighs each group
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

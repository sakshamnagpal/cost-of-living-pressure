/* ================================================================
   ABS open-data integration — no API key required.

   Four live datasets from the ABS Data API (SDMX-JSON, CORS-enabled):

   1. CPI (quarterly)  ABS,CPI,2.0.0
      - National price index per spending category
      - All-groups CPI per capital city (the regional price signal)
   2. Monthly Household Spending Indicator  ABS,HSI_M,1.6.0
      - Per-STATE household spending growth per category
        (the state-level demand/cost signal)
   3. Census 2021 G02 medians  ABS,C21_G02_POA,1.0.0
      - Per-POSTCODE (Postal Area) median rent, household income,
        mortgage — the structural local signal. Rent is indexed
        forward to today using the national rents CPI.
   4. SEIFA 2021  ABS,ABS_SEIFA2021_POA,1.0.0
      - Per-POSTCODE socio-economic percentiles (IRSAD + IER)
   4b. Census 2021 G37 tenure  ABS,C21_G37_POA,1.0.0
      - Per-POSTCODE tenure mix (owned outright / mortgaged /
        renting) — drives the tenure-weighted housing score, so
        postcodes where most households own outright aren't scored
        as if exposed to rent inflation
   5. Wage Price Index (quarterly)  ABS,WPI,1.2.0
      - Per-STATE wage growth — the denominator of the squeeze
   6. Labour Force (monthly)  ABS,LF,1.0.0
      - Per-STATE seasonally adjusted unemployment rate

   Plus two Consumer Data Right sources (see ./cdr.js): live
   postcode-matched electricity plans (Energy Made Easy) and the
   big four banks' advertised home-loan rates.

   The pressure score is computed client-side with a transparent
   formula — see scoreCategory() and the local adjustments in
   fetchAnalysis().
   ================================================================ */

import { fetchEnergyPlans, fetchMortgageRates } from "./cdr.js";

const ABS = "https://data.api.abs.gov.au/rest/data";

export const CATEGORY_DEFS = [
  { key: "groceries",     label: "Groceries",       icon: "M4 7h16l-1.5 12.5a2 2 0 0 1-2 1.5h-9a2 2 0 0 1-2-1.5L4 7zm4 0V5a4 4 0 0 1 8 0v2" },
  { key: "fuel",          label: "Fuel & Transport",icon: "M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 21h10M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8.5L19.5 6M7 8h6" },
  { key: "rent",          label: "Rent & Housing",  icon: "M3 11l9-8 9 8M5 9.5V21h14V9.5M9 21v-7h6v7" },
  { key: "energy",        label: "Energy & Utilities", icon: "M13 2L4.5 13.5h6L10 22l8.5-11.5h-6L13 2z" },
  { key: "dining_out",    label: "Dining Out",      icon: "M5 3v8a2 2 0 0 0 2 2v8M9 3v5M5 6h4M16 3c-1.5 0-3 2-3 5s1 4 2 4v9M18 3v18" },
  { key: "holidays",      label: "Holidays",        icon: "M3 20h18M6 20l3.5-10M14 20l-2-6M4 9l8-5 8 5M12 4v4" },
  { key: "discretionary", label: "Discretionary",   icon: "M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 12h20" },
  { key: "healthcare",    label: "Healthcare",      icon: "M12 21s-7.5-4.6-9.5-9A5.4 5.4 0 0 1 12 7a5.4 5.4 0 0 1 9.5 5c-2 4.4-9.5 9-9.5 9zM12 10v6M9 13h6" },
];

/* CPI INDEX codes (codelist CL_CPI_INDEX) and HSI CATEGORY codes
   (codelist CL_HSI_CATEGORY), verified against the live API.
   The HSI publishes only top-level groups at state level, so each
   category maps to the closest state-published spending group;
   rent and energy have no state spending series (HSI excludes
   housing), so their scores are price-based. */
const CATEGORY_SERIES = {
  groceries:     { cpi: "20001",  cpiName: "Food and non-alcoholic beverages", hsi: "10", hsiName: "food" },
  fuel:          { cpi: "40081",  cpiName: "Automotive fuel",                  hsi: "40", hsiName: "transport" },
  rent:          { cpi: "30014",  cpiName: "Rents",                            hsi: null, hsiName: null },
  energy:        { cpi: "30016",  cpiName: "Utilities",                        hsi: null, hsiName: null },
  dining_out:    { cpi: "30007",  cpiName: "Meals out and take away foods",    hsi: "60", hsiName: "hotels, cafes and restaurants" },
  holidays:      { cpi: "30033",  cpiName: "Holiday travel and accommodation", hsi: "50", hsiName: "recreation and culture" },
  discretionary: { cpi: "115489", cpiName: "Recreation and culture",           hsi: "3",  hsiName: "discretionary categories" },
  healthcare:    { cpi: "115486", cpiName: "Health",                           hsi: "35", hsiName: "health" },
};
const CPI_ALL_GROUPS = "10001";

/* CPI basket-style weights for the composite "regional index" score. */
const BASKET_WEIGHTS = {
  groceries: 17, fuel: 3.5, rent: 22, energy: 4,
  dining_out: 7, holidays: 6, discretionary: 9, healthcare: 6.5,
};

const STATES = {
  NSW: { name: "New South Wales",              city: "Sydney",    cpiRegion: "1", hsiState: "1" },
  VIC: { name: "Victoria",                     city: "Melbourne", cpiRegion: "2", hsiState: "2" },
  QLD: { name: "Queensland",                   city: "Brisbane",  cpiRegion: "3", hsiState: "3" },
  SA:  { name: "South Australia",              city: "Adelaide",  cpiRegion: "4", hsiState: "4" },
  WA:  { name: "Western Australia",            city: "Perth",     cpiRegion: "5", hsiState: "5" },
  TAS: { name: "Tasmania",                     city: "Hobart",    cpiRegion: "6", hsiState: "6" },
  NT:  { name: "Northern Territory",           city: "Darwin",    cpiRegion: "7", hsiState: "7" },
  ACT: { name: "Australian Capital Territory", city: "Canberra",  cpiRegion: "8", hsiState: "8" },
};

export function postcodeToState(pc) {
  const n = Number(pc);
  if ((n >= 200 && n <= 299) || (n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return "ACT";
  if ((n >= 1000 && n <= 2599) || (n >= 2619 && n <= 2899) || (n >= 2921 && n <= 2999)) return "NSW";
  if ((n >= 3000 && n <= 3999) || (n >= 8000 && n <= 8999)) return "VIC";
  if ((n >= 4000 && n <= 4999) || (n >= 9000 && n <= 9999)) return "QLD";
  if (n >= 5000 && n <= 5999) return "SA";
  if (n >= 6000 && n <= 6999) return "WA";
  if (n >= 7000 && n <= 7999) return "TAS";
  if ((n >= 800 && n <= 999)) return "NT";
  return null;
}

/* ---------- SDMX-JSON helpers ---------- */

async function fetchSdmx(url, signal, { optional = false } = {}) {
  const res = await fetch(url, { signal, headers: { Accept: "application/vnd.sdmx.data+json" } });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 404 || /NoRecordsFound/i.test(body)) {
      if (optional) return null; // e.g. PO-box postcodes with no residential Postal Area
      throw new Error("The ABS API returned no data for this query — the dataset may have been restructured.");
    }
    if (optional) return null;
    throw new Error(`ABS API error (HTTP ${res.status}) — try again shortly.`);
  }
  const j = await res.json();
  const ds = j.data?.dataSets?.[0];
  if (!ds) throw new Error("Unexpected response shape from the ABS API.");
  const struct = j.data.structures[ds.structure];
  const dims = struct.dimensions.series;
  const periods = struct.dimensions.observation[0].values;
  return Object.entries(ds.series).map(([k, s]) => {
    const pos = k.split(":").map(Number);
    const key = Object.fromEntries(dims.map((d, i) => [d.id, d.values[pos[i]].id]));
    const obs = Object.entries(s.observations)
      .map(([oi, v]) => ({ p: periods[+oi].id, v: v[0] == null ? null : +v[0] }))
      .filter((o) => o.v != null && Number.isFinite(o.v))
      .sort((a, b) => (a.p < b.p ? -1 : 1));
    return { key, obs };
  });
}

const qNum = (p) => { const [y, q] = p.split("-Q").map(Number); return y * 4 + (q - 1); };
const fmtQ = (p) => { const [y, q] = p.split("-Q"); return ["Mar", "Jun", "Sep", "Dec"][q - 1] + " quarter " + y; };
const fmtM = (p) => {
  const [y, m] = p.split("-");
  return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m - 1] + " " + y;
};

/** YoY % change from a quarterly index series, `back` quarters before the end. */
function yoyQ(obs, back = 0) {
  if (!obs?.length) return null;
  const map = new Map(obs.map((o) => [qNum(o.p), o.v]));
  const end = obs[obs.length - 1 - back];
  if (!end) return null;
  const prev = map.get(qNum(end.p) - 4);
  return prev ? ((end.v / prev) - 1) * 100 : null;
}

const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const signed = (x) => (x >= 0 ? "+" : "") + r1(x) + "%";
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function trendFrom(nowYoy, prevYoy, thresh = 0.25) {
  if (nowYoy == null || prevYoy == null) return "stable";
  const d = nowYoy - prevYoy;
  return d > thresh ? "rising" : d < -thresh ? "easing" : "stable";
}

function gapWord(gap, thresh = 0.3) {
  return gap > thresh ? "above" : gap < -thresh ? "below" : "in line with";
}

/* ---------- scoring ----------
   score = 50                              neutral = RBA target midpoint
         + (categoryYoY + cityGap − 2.5) × 9    price pressure
         + clamp(stateSpendGap × 1.5, ±10)      state spending pressure
   where cityGap = city all-groups YoY − national all-groups YoY,
   stateSpendGap = state category spending YoY − national. */
function scoreCategory({ natYoy, cityGap, spendGap }) {
  if (natYoy == null) return null;
  let s = 50 + (natYoy + (cityGap ?? 0) - 2.5) * 9;
  if (spendGap != null) s += clamp(spendGap * 1.5, -10, 10);
  return Math.round(clamp(s, 0, 100));
}

/* ---------- Census 2021 / SEIFA postcode layers ---------- */

const CENSUS_BASE_Q = "2021-Q3"; // Census night was Aug 2021

/** G02 medians keyed by MEDAVG code: 2=personal income, 4=household income, 5=mortgage, 6=rent. */
function parseG02(rows) {
  if (!rows?.length) return null;
  const get = (m) => {
    const v = rows.find((r) => r.key.MEDAVG === m)?.obs?.[0]?.v ?? null;
    return v ? v : null; // Census publishes 0 for suppressed/empty areas — treat as missing
  };
  const out = {
    personal_income: get("2"),
    household_income: get("4"),
    mortgage: get("5"),
    rent: get("6"),
  };
  return out.rent && out.household_income ? out : null;
}

/** Tenure mix from a G37 response: share of households owning
    outright (TENLLD 1), with a mortgage (2) and renting (R_T),
    as a % of all households (_T). */
function parseG37(rows) {
  if (!rows?.length) return null;
  const count = (code) => rows.find((r) => r.key.TENLLD === code)?.obs?.[0]?.v ?? null;
  const total = count("_T");
  if (!total) return null;
  const pct = (code) => {
    const v = count(code);
    return v != null ? Math.round((v / total) * 1000) / 10 : null;
  };
  const out = { outright_pct: pct("1"), mortgage_pct: pct("2"), renter_pct: pct("R_T") };
  return out.outright_pct != null && out.mortgage_pct != null && out.renter_pct != null ? out : null;
}

/** National Census 2021 benchmarks (G02 medians + G37 tenure mix) —
    immutable, cached in localStorage. */
async function fetchAusBenchmark(signal) {
  const KEY = "colpt_aus_benchmark_v2";
  try {
    const cached = localStorage.getItem(KEY);
    if (cached) return JSON.parse(cached);
  } catch { /* ignore */ }
  const [g02Rows, g37Rows] = await Promise.all([
    fetchSdmx(`${ABS}/ABS,C21_G02_SA2,1.0.0/2+4+5+6.AUS..?format=jsondata`, signal, { optional: true }),
    fetchSdmx(`${ABS}/ABS,C21_G37_SA2,1.0.0/1+2+R_T+_T._T.AUS..?format=jsondata`, signal, { optional: true }),
  ]);
  const bench = { g02: parseG02(g02Rows), tenure: parseG37(g37Rows) };
  if (bench.g02) {
    try { localStorage.setItem(KEY, JSON.stringify(bench)); } catch { /* ignore */ }
  }
  return bench;
}

const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/* ---------- main entry ---------- */

export async function fetchAnalysis(postcode, onProgress, signal) {
  const abbr = postcodeToState(postcode);
  if (!abbr) throw new Error(`"${postcode}" doesn't fall in any Australian postcode range. Check the postcode and try again.`);
  const st = STATES[abbr];

  const cpiCodes = [CPI_ALL_GROUPS, ...Object.values(CATEGORY_SERIES).map((c) => c.cpi)].join("+");
  const cpiUrl = `${ABS}/ABS,CPI,2.0.0/1.${cpiCodes}.10.${st.cpiRegion}+50.Q?startPeriod=2019-Q1&format=jsondata`;

  const hsiCodes = [...new Set(Object.values(CATEGORY_SERIES).map((c) => c.hsi).filter(Boolean))].join("+");
  const hsiUrl = `${ABS}/ABS,HSI_M,1.6.0/9.${hsiCodes}.CUR.10+20.${st.hsiState}+AUS.M?startPeriod=2023-01&format=jsondata`;

  const g02Url = `${ABS}/ABS,C21_G02_POA,1.0.0/2+4+5+6.${postcode}..?format=jsondata`;
  const seifaUrl = `${ABS}/ABS,ABS_SEIFA2021_POA,1.0.0/${postcode}.IRSAD+IER.RWAP?format=jsondata`;
  const g37Url = `${ABS}/ABS,C21_G37_POA,1.0.0/1+2+R_T+_T._T.${postcode}..?format=jsondata`;

  // WPI measure 3 = % change from corresponding quarter; THRPEB =
  // total hourly rates excl. bonuses; sector 7 = all sectors; TSEST
  // 10 = original (state series aren't seasonally adjusted).
  // lastNObservations, not startPeriod: the WPI endpoint serves
  // inconsistent partial windows for range queries.
  const wpiUrl = `${ABS}/ABS,WPI,1.2.0/3.THRPEB.7.TOT.10.${st.hsiState}+AUS.Q?lastNObservations=5&format=jsondata`;
  // LF M13 = unemployment rate, persons, 15+. The territories have
  // no seasonally adjusted (20) series — fetch trend (30) and
  // original (10) too and prefer in that order.
  const lfUrl = `${ABS}/ABS,LF,1.0.0/M13.3.1599.20+30+10.${st.hsiState}+AUS.M?lastNObservations=8&format=jsondata`;

  onProgress?.({ type: "step", id: "cpi", label: "ABS Consumer Price Index (quarterly)…" });
  onProgress?.({ type: "step", id: "hsi", label: "ABS Household Spending Indicator (monthly, " + abbr + ")…" });
  onProgress?.({ type: "step", id: "poa", label: `Census 2021 profile for postal area ${postcode}…` });
  onProgress?.({ type: "step", id: "seifa", label: "SEIFA 2021 socio-economic index…" });
  onProgress?.({ type: "step", id: "tenure", label: `Census 2021 tenure mix for ${postcode}…` });
  onProgress?.({ type: "step", id: "wpi", label: "ABS Wage Price Index (" + abbr + ")…" });
  onProgress?.({ type: "step", id: "lf", label: "ABS unemployment rate (" + abbr + ")…" });
  onProgress?.({ type: "step", id: "energy", label: `Live electricity plans for ${postcode} (CDR)…` });
  onProgress?.({ type: "step", id: "rates", label: "Live home-loan rates, big four banks (CDR)…" });

  const [cpiSeries, hsiSeries, g02Rows, seifaRows, g37Rows, bench, wpiSeries, lfSeries, energyPlans, mortgageRates] = await Promise.all([
    fetchSdmx(cpiUrl, signal).then((r) => { onProgress?.({ type: "step-done", id: "cpi" }); return r; }),
    fetchSdmx(hsiUrl, signal).then((r) => { onProgress?.({ type: "step-done", id: "hsi" }); return r; }),
    fetchSdmx(g02Url, signal, { optional: true }).then((r) => { onProgress?.({ type: "step-done", id: "poa" }); return r; }),
    fetchSdmx(seifaUrl, signal, { optional: true }).then((r) => { onProgress?.({ type: "step-done", id: "seifa" }); return r; }),
    fetchSdmx(g37Url, signal, { optional: true }).then((r) => { onProgress?.({ type: "step-done", id: "tenure" }); return r; }),
    fetchAusBenchmark(signal),
    fetchSdmx(wpiUrl, signal, { optional: true })
      .catch((e) => { if (e.name === "AbortError") throw e; return null; })
      .then((r) => { onProgress?.({ type: "step-done", id: "wpi" }); return r; }),
    fetchSdmx(lfUrl, signal, { optional: true })
      .catch((e) => { if (e.name === "AbortError") throw e; return null; })
      .then((r) => { onProgress?.({ type: "step-done", id: "lf" }); return r; }),
    fetchEnergyPlans(postcode, abbr, signal)
      .catch((e) => { if (e.name === "AbortError") throw e; return null; })
      .then((r) => { onProgress?.({ type: "step-done", id: "energy" }); return r; }),
    fetchMortgageRates(signal)
      .catch((e) => { if (e.name === "AbortError") throw e; return null; })
      .then((r) => { onProgress?.({ type: "step-done", id: "rates" }); return r; }),
  ]);
  onProgress?.({ type: "step", id: "score", label: "Computing pressure scores…" });

  const cpiFor = (index, region) =>
    cpiSeries.find((s) => s.key.INDEX === index && s.key.REGION === region)?.obs || null;
  // Prefer seasonally adjusted (20), fall back to original (10).
  const hsiFor = (cat, state) => {
    const sa = hsiSeries.find((s) => s.key.CATEGORY === cat && s.key.STATE === state && s.key.TSEST === "20");
    const orig = hsiSeries.find((s) => s.key.CATEGORY === cat && s.key.STATE === state && s.key.TSEST === "10");
    return (sa || orig)?.obs || null;
  };

  // Regional price signal: city all-groups CPI vs national.
  const cityAll = cpiFor(CPI_ALL_GROUPS, st.cpiRegion);
  const natAll = cpiFor(CPI_ALL_GROUPS, "50");
  if (!natAll?.length) throw new Error("ABS CPI data is unavailable right now — try again shortly.");
  const cityYoy = yoyQ(cityAll);
  const natAllYoy = yoyQ(natAll);
  const cityGap = cityYoy != null && natAllYoy != null ? cityYoy - natAllYoy : 0;
  const cpiPeriod = natAll[natAll.length - 1].p;

  /* ---------- postcode-level (Postal Area) layer ----------
     Census 2021 medians are forward-indexed to today using the
     national rents CPI (growth since the Census quarter). Local
     adjustments:
       rent score   += clamp((localRentBurden − nationalRentBurden) × 1.2, ±15)
       essentials   += clamp((50 − IER percentile) × 0.12, ±6)
     where rent burden = est. current median rent / Census median
     household income, and IER is the postcode's SEIFA Index of
     Economic Resources percentile within Australia. */
  const g02 = parseG02(g02Rows);
  const seifaPct = (type) =>
    seifaRows?.find((r) => r.key.SEIFAINDEXTYPE === type && r.key.SEIFA_MEASURE === "RWAP")?.obs?.[0]?.v ?? null;
  const ierPct = seifaPct("IER");
  const irsadPct = seifaPct("IRSAD");

  const rentsIdx = cpiFor(CATEGORY_SERIES.rent.cpi, "50");
  const censusBase = rentsIdx?.find((o) => o.p === CENSUS_BASE_Q)?.v ?? null;
  const rentsNow = rentsIdx?.length ? rentsIdx[rentsIdx.length - 1].v : null;
  const rentGrowth = censusBase && rentsNow ? rentsNow / censusBase : null;

  const natG02 = bench?.g02 ?? null;
  const tenure = parseG37(g37Rows);

  let local = null;
  if (g02) {
    const rentNowEst = rentGrowth ? g02.rent * rentGrowth : g02.rent;
    const natRentNowEst = natG02?.rent ? (rentGrowth ? natG02.rent * rentGrowth : natG02.rent) : null;
    const burden = (rentNowEst / g02.household_income) * 100;
    const natBurden = natRentNowEst && natG02?.household_income
      ? (natRentNowEst / natG02.household_income) * 100
      : null;
    // Mortgage burden: Census median monthly repayment as a share of
    // Census weekly household income (both 2021 — a consistent ratio
    // that already reflects longtime owners' lower repayments).
    const mortBurden = g02.mortgage && g02.household_income
      ? (g02.mortgage / 4.333) / g02.household_income * 100
      : null;
    const natMortBurden = natG02?.mortgage && natG02?.household_income
      ? (natG02.mortgage / 4.333) / natG02.household_income * 100
      : null;
    local = {
      census_year: 2021,
      seifa_irsad_pct: irsadPct,
      seifa_ier_pct: ierPct,
      median_rent_2021: g02.rent,
      median_rent_now_est: Math.round(rentNowEst),
      median_household_income: g02.household_income,
      median_mortgage: g02.mortgage,
      rent_indexed: !!rentGrowth,
      tenure: tenure ? { ...tenure, national: bench?.tenure ?? null } : null,
      national: {
        rent_now_est: natRentNowEst ? Math.round(natRentNowEst) : null,
        household_income: natG02?.household_income ?? null,
      },
      rent_burden_pct: r1(burden),
      national_rent_burden_pct: natBurden != null ? r1(natBurden) : null,
      mortgage_burden_pct: mortBurden != null ? r1(mortBurden) : null,
      national_mortgage_burden_pct: natMortBurden != null ? r1(natMortBurden) : null,
    };
  }
  const rentAdj = local?.rent_burden_pct != null && local?.national_rent_burden_pct != null
    ? clamp((local.rent_burden_pct - local.national_rent_burden_pct) * 1.2, -15, 15)
    : 0;
  const mortAdj = local?.mortgage_burden_pct != null && local?.national_mortgage_burden_pct != null
    ? clamp((local.mortgage_burden_pct - local.national_mortgage_burden_pct) * 1.2, -12, 12)
    : 0;
  const ierAdj = local && ierPct != null ? clamp((50 - ierPct) * 0.12, -6, 6) : 0;
  const ESSENTIALS = new Set(["groceries", "energy", "fuel", "healthcare"]);

  /* ---------- state economy layer (WPI + Labour Force) ----------
     Real-wage squeeze: city inflation minus state wage growth.
     Wages are the denominator of every spending category, so the
     modifier applies uniformly:
       wageAdj  = clamp(realWageGap × 4, ±8)
       unempAdj = clamp((stateUnemp − ausUnemp) × 2, ±3)        */
  const wpiFor = (region) => wpiSeries?.find((s) => s.key.REGION === region)?.obs || null;
  const lfFor = (region) => {
    for (const tsest of ["20", "30", "10"]) {
      const hit = lfSeries?.find((s) => s.key.REGION === region && s.key.TSEST === tsest);
      if (hit?.obs?.length) return hit.obs;
    }
    return null;
  };
  const stateWpi = wpiFor(st.hsiState);
  const wageStateYoy = stateWpi?.length ? stateWpi[stateWpi.length - 1].v : null;
  const wageAusObs = wpiFor("AUS");
  const wageAusYoy = wageAusObs?.length ? wageAusObs[wageAusObs.length - 1].v : null;
  const stateLf = lfFor(st.hsiState);
  const ausLf = lfFor("AUS");
  const unempState = stateLf?.length ? r1(stateLf[stateLf.length - 1].v) : null;
  const unempAus = ausLf?.length ? r1(ausLf[ausLf.length - 1].v) : null;
  const unempPrev = stateLf?.length > 6 ? stateLf[stateLf.length - 7].v : null;

  const cityInflYoy = cityYoy ?? natAllYoy;
  const realWageGap = wageStateYoy != null && cityInflYoy != null ? cityInflYoy - wageStateYoy : null;
  const wageAdj = realWageGap != null ? clamp(realWageGap * 4, -8, 8) : 0;
  const unempAdj = unempState != null && unempAus != null ? clamp((unempState - unempAus) * 2, -3, 3) : 0;

  const economy = (realWageGap != null || unempState != null)
    ? {
        wage_yoy_state: r1(wageStateYoy),
        wage_yoy_aus: r1(wageAusYoy),
        wage_period: stateWpi?.length ? stateWpi[stateWpi.length - 1].p : null,
        city_cpi_yoy: r1(cityInflYoy),
        real_wage_gap: realWageGap != null ? r1(realWageGap) : null,
        unemployment_state: unempState,
        unemployment_aus: unempAus,
        unemployment_dir: trendFrom(unempState, unempPrev != null ? r1(unempPrev) : null, 0.1),
        unemployment_period: stateLf?.length ? stateLf[stateLf.length - 1].p : null,
        wage_adj: r1(wageAdj),
        unemp_adj: r1(unempAdj),
      }
    : null;

  let hsiPeriod = null;

  const categories = {};
  for (const def of CATEGORY_DEFS) {
    const cfg = CATEGORY_SERIES[def.key];
    const natObs = cpiFor(cfg.cpi, "50");
    const natYoy = yoyQ(natObs);
    const natYoyPrev = yoyQ(natObs, 2);

    const stateHsi = cfg.hsi ? hsiFor(cfg.hsi, st.hsiState) : null;
    const ausHsi = cfg.hsi ? hsiFor(cfg.hsi, "AUS") : null;
    const stateSpendYoy = stateHsi?.length ? stateHsi[stateHsi.length - 1].v : null;
    const ausSpendYoy = ausHsi?.length ? ausHsi[ausHsi.length - 1].v : null;
    const spendGap = stateSpendYoy != null && ausSpendYoy != null ? stateSpendYoy - ausSpendYoy : null;
    if (stateHsi?.length) hsiPeriod = stateHsi[stateHsi.length - 1].p;

    let score = scoreCategory({ natYoy, cityGap, spendGap });
    if (score != null) {
      if (def.key === "rent") {
        const t = local?.tenure;
        if (t && t.outright_pct + t.mortgage_pct + t.renter_pct > 0) {
          /* Tenure-weighted housing pressure: only renters face rent
             inflation, only mortgaged households face repayment
             pressure, and outright owners (no rent, no mortgage) sit
             on a low floor — rates/insurance/maintenance still rise. */
          const renterScore = clamp(score + rentAdj, 0, 100);
          const mortgageScore = clamp((scoreCategory({ natYoy: natAllYoy, cityGap, spendGap: null }) ?? 50) + mortAdj, 0, 100);
          const outrightScore = 35;
          const wT = t.renter_pct + t.mortgage_pct + t.outright_pct; // excludes other/not-stated
          score = Math.round(
            (t.renter_pct * renterScore + t.mortgage_pct * mortgageScore + t.outright_pct * outrightScore) / wT,
          );
        } else {
          score = Math.round(clamp(score + rentAdj, 0, 100));
        }
      } else if (ESSENTIALS.has(def.key)) score = Math.round(clamp(score + ierAdj, 0, 100));
      // Uniform state-economy squeeze: real-wage gap + relative unemployment.
      score = Math.round(clamp(score + wageAdj + unempAdj, 0, 100));
    }
    const trend = trendFrom(natYoy, natYoyPrev);

    const bits = [];
    if (natYoy != null) {
      bits.push(`${cfg.cpiName} prices rose ${signed(natYoy)} nationally over the year to ${fmtQ(cpiPeriod)}` +
        (Math.abs(cityGap) > 0.05 ? `, while ${st.city}'s overall CPI is running ${r1(Math.abs(cityGap))}pp ${gapWord(cityGap, 0.05)} the national pace` : "") + ".");
    }
    if (stateSpendYoy != null && ausSpendYoy != null) {
      bits.push(`${abbr} household spending on ${cfg.hsiName} is ${signed(stateSpendYoy)} year-on-year — ${gapWord(spendGap)} the national ${signed(ausSpendYoy)}.`);
    } else if (stateSpendYoy != null) {
      bits.push(`${abbr} household spending on ${cfg.hsiName} is ${signed(stateSpendYoy)} year-on-year.`);
    } else if (!cfg.hsi) {
      bits.push("The ABS doesn't publish state-level spending for this category, so the score is price-based.");
    }
    if (def.key === "rent" && local?.tenure) {
      const t = local.tenure;
      const natOutright = t.national?.outright_pct;
      bits.push(`Tenure exposure: ${r1(t.renter_pct)}% of households here rent and ${r1(t.mortgage_pct)}% hold a mortgage, ` +
        `while ${r1(t.outright_pct)}% own outright${natOutright != null ? ` (vs ${r1(natOutright)}% nationally)` : ""} — ` +
        `outright owners are largely insulated from rents and rates, so the score weighs each group by its share.`);
    }
    if (def.key === "rent" && local) {
      bits.push(`Locally, postal area ${postcode}'s estimated median rent is $${local.median_rent_now_est}/wk` +
        ` (Census 2021 indexed by rents CPI) — about ${r1(local.rent_burden_pct)}% of the local median household income` +
        (local.national_rent_burden_pct != null ? `, vs ${r1(local.national_rent_burden_pct)}% nationally.` : "."));
    }
    if (ESSENTIALS.has(def.key) && local && ierPct != null && Math.abs(ierAdj) >= 0.5) {
      bits.push(`Adjusted ${ierAdj > 0 ? "up" : "down"} ${Math.abs(Math.round(ierAdj))} for this postcode's economic resources (SEIFA IER ${ordinal(Math.round(ierPct))} percentile nationally).`);
    }
    if (def.key === "energy") {
      if (energyPlans?.covered && energyPlans.plan_count > 0) {
        bits.push(`Live market check (CDR): ${energyPlans.plan_count} residential electricity plans currently cover ${postcode}` +
          (energyPlans.cheapest
            ? ` — cheapest sampled reference is ${energyPlans.cheapest.usage_c_kwh}c/kWh + ${energyPlans.cheapest.supply_c_day}c/day supply (${energyPlans.cheapest.brand})` +
              (energyPlans.median_usage_c_kwh != null ? `, median sampled ${energyPlans.median_usage_c_kwh}c/kWh.` : ".")
            : "."));
      } else if (energyPlans && energyPlans.covered === false) {
        bits.push(`Energy Made Easy doesn't cover ${abbr} (outside the National Energy Market), so no live plan pricing is available for this postcode.`);
      }
    }
    if (def.key === "discretionary") bits.push("Price signal uses Recreation & culture CPI as the discretionary proxy.");

    categories[def.key] = {
      score: score ?? 50,
      trend,
      insight: bits.join(" ") || "No current ABS series available for this category.",
      key_stat: def.key === "energy" && energyPlans?.covered && energyPlans.cheapest
        ? `${energyPlans.plan_count} plans @ ${postcode} · from ${energyPlans.cheapest.usage_c_kwh}c/kWh`
        : def.key === "rent" && local
          ? `Est. median rent $${local.median_rent_now_est}/wk · CPI ${natYoy != null ? signed(natYoy) : "n/a"} YoY`
          : stateSpendYoy != null
            ? `CPI ${natYoy != null ? signed(natYoy) : "n/a"} YoY · ${abbr} spend ${signed(stateSpendYoy)} YoY`
            : `CPI ${natYoy != null ? signed(natYoy) : "n/a"} YoY · ${fmtQ(cpiPeriod)}`,
      ...(def.key === "energy" && energyPlans?.sampled?.length ? { plans: energyPlans.sampled } : {}),
      spark: natObs ? {
        title: `${cfg.cpiName} — national CPI index`,
        points: natObs.map((o) => ({ p: o.p, v: o.v })),
      } : null,
      spend_spark: stateHsi ? {
        title: `${abbr} spending YoY % — ${cfg.hsiName}`,
        points: stateHsi.slice(-24).map((o) => ({ p: o.p, v: o.v })),
      } : null,
    };
  }

  // Composite: CPI-basket-style weighted mean of category scores.
  let wSum = 0, sSum = 0;
  for (const def of CATEGORY_DEFS) {
    const w = BASKET_WEIGHTS[def.key];
    wSum += w;
    sSum += w * categories[def.key].score;
  }
  const overall = Math.round(sSum / wSum);
  const overallTrend = trendFrom(cityYoy ?? natAllYoy, yoyQ(cityAll || natAll, 2));

  const ranked = CATEGORY_DEFS
    .map((d) => ({ label: d.label, score: categories[d.key].score }))
    .sort((a, b) => b.score - a.score);

  const summary =
    `${st.city}'s overall CPI rose ${signed(cityYoy ?? natAllYoy)} over the year to ${fmtQ(cpiPeriod)}, ` +
    `${gapWord(cityGap, 0.05)} the national ${signed(natAllYoy)}. ` +
    `The strongest pressure is coming from ${ranked[0].label.toLowerCase()} (${ranked[0].score}) and ${ranked[1].label.toLowerCase()} (${ranked[1].score}), ` +
    `while ${ranked[ranked.length - 1].label.toLowerCase()} (${ranked[ranked.length - 1].score}) is the most subdued.` +
    (local
      ? ` Postal area ${postcode}'s estimated rent burden is ${r1(local.rent_burden_pct)}% of household income` +
        (local.national_rent_burden_pct != null ? ` (${r1(local.national_rent_burden_pct)}% nationally)` : "") +
        (ierPct != null ? `, and its economic resources rank in the ${ordinal(Math.round(ierPct))} percentile nationally.` : ".")
      : ` Scores blend national category prices, ${st.city}'s city-level CPI and ${abbr} household spending patterns.`);

  const localNote = local
    ? `Local profile: ABS Census 2021 medians and SEIFA 2021 for postal area ${postcode}` +
      (rentGrowth ? `, with median rent indexed forward by the national rents CPI (+${r1((rentGrowth - 1) * 100)}% since the Census).` : ".")
    : `No residential Census profile exists for postal area ${postcode} (likely a PO-box range) — local adjustments were skipped and this is a ${st.name}-level reading.`;

  return {
    postcode,
    region_name: `${st.city} · ${st.name}`,
    state: abbr,
    overall_score: overall,
    overall_trend: overallTrend,
    summary,
    local,
    economy,
    energy_plans: energyPlans,
    mortgage_rates: mortgageRates,
    data_notes:
      `Prices: ABS CPI, ${fmtQ(cpiPeriod)} (category indexes national; all-groups at ${st.city} city level). ` +
      `Spending: ABS Monthly Household Spending Indicator${hsiPeriod ? ", " + fmtM(hsiPeriod) : ""} (${st.name}). ` +
      (economy
        ? `Economy: ${abbr} wages ${economy.wage_yoy_state != null ? signed(economy.wage_yoy_state) : "n/a"} YoY (WPI${economy.wage_period ? ", " + fmtQ(economy.wage_period) : ""})` +
          (economy.unemployment_state != null ? `, unemployment ${economy.unemployment_state}%${economy.unemployment_period ? " (" + fmtM(economy.unemployment_period) + ")" : ""}. ` : ". ")
        : "") +
      localNote,
    sources: [
      `ABS Consumer Price Index (${fmtQ(cpiPeriod)})`,
      hsiPeriod ? `ABS Household Spending Indicator (${fmtM(hsiPeriod)})` : "ABS Household Spending Indicator",
      ...(economy?.wage_yoy_state != null ? [`ABS Wage Price Index (${abbr})`] : []),
      ...(economy?.unemployment_state != null ? ["ABS Labour Force"] : []),
      ...(local ? [`ABS Census 2021 (G02, postal area ${postcode})`, "ABS SEIFA 2021 (POA)"] : []),
      ...(local?.tenure ? ["ABS Census 2021 (G37 tenure, POA)"] : []),
      ...(energyPlans?.covered && energyPlans.plan_count ? ["Energy Made Easy (CDR, live plans)"] : []),
      ...(mortgageRates ? ["CDR banking product data (big four)"] : []),
      "ABS Data API (SDMX)",
    ],
    categories,
  };
}

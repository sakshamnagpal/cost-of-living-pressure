/* ================================================================
   Consumer Data Right (CDR) public Product Reference Data clients.
   Free, no API key, CORS `access-control-allow-origin: *`.

   1. Energy Made Easy (AER) — live retail electricity plans with
      per-plan `geography.includedPostcodes`, i.e. genuinely
      postcode-level pricing. Covers National Energy Market states
      only (NSW, VIC, QLD, SA, TAS, ACT) — WA & NT are skipped.
   2. Banking PRD — the big four banks' public product endpoints,
      used for current advertised home-loan variable rates.
      Servers negotiate the payload version via x-v / x-min-v.
   ================================================================ */

const EME = "https://cdr.energymadeeasy.gov.au";
const EME_BRANDS = [
  { slug: "agl", name: "AGL" },
  { slug: "origin", name: "Origin" },
  { slug: "energy-australia", name: "EnergyAustralia" },
];
const NEM_STATES = new Set(["NSW", "VIC", "QLD", "SA", "TAS", "ACT"]);

const BANKS = [
  { brand: "CBA", base: "https://api.commbank.com.au/public/cds-au/v1/banking/products" },
  { brand: "NAB", base: "https://openbank.api.nab.com.au/cds-au/v1/banking/products" },
  { brand: "ANZ", base: "https://api.anz/cds-au/v1/banking/products" },
  { brand: "Westpac", base: "https://digital-api.westpac.com.au/cds-au/v1/banking/products" },
];

async function jsonGet(url, signal, headers) {
  const res = await fetch(url, { signal, headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/* ---------- Energy Made Easy ---------- */

// Plan lists run ~1.5MB/page — too big for localStorage, so cache
// per brand in memory for the session only.
const planListCache = new Map();

async function brandPlans(brand, signal) {
  if (planListCache.has(brand)) return planListCache.get(brand);
  const base = `${EME}/${brand}/cds-au/v1/energy/plans?type=MARKET&fuelType=ELECTRICITY&effective=CURRENT&page-size=1000`;
  const first = await jsonGet(`${base}&page=1`, signal, { "x-v": "1" });
  let plans = first.data?.plans ?? [];
  const totalPages = Math.min(first.meta?.totalPages ?? 1, 4);
  for (let p = 2; p <= totalPages; p++) {
    const next = await jsonGet(`${base}&page=${p}`, signal, { "x-v": "1" });
    plans = plans.concat(next.data?.plans ?? []);
  }
  planListCache.set(brand, plans);
  return plans;
}

function planCovers(plan, pc) {
  if (plan.customerType && plan.customerType !== "RESIDENTIAL") return false;
  const g = plan.geography || {};
  if (g.excludedPostcodes?.includes(pc)) return false;
  if (g.includedPostcodes?.length) return g.includedPostcodes.includes(pc);
  return true; // no included list published — treat as broad coverage
}

/** Reference tariff from a plan detail: daily supply charge and a
    usage rate — single rate when published, otherwise the mean of
    the time-of-use first-block rates. CDR publishes both in
    dollars; convert to the cents people see on their bill. */
function refTariff(detail) {
  const tp = detail?.electricityContract?.tariffPeriod?.[0];
  if (!tp) return null;
  const supply = tp.dailySupplyCharge != null ? +tp.dailySupplyCharge * 100 : null;
  let usage = null;
  const single = tp.singleRate?.rates?.[0]?.unitPrice;
  if (single != null) {
    usage = +single * 100;
  } else if (tp.timeOfUseRates?.length) {
    const rs = tp.timeOfUseRates.map((t) => +t.rates?.[0]?.unitPrice * 100).filter(Number.isFinite);
    if (rs.length) usage = rs.reduce((a, b) => a + b, 0) / rs.length;
  }
  if (usage == null && supply == null) return null;
  return {
    supply_c_day: supply != null ? Math.round(supply * 10) / 10 : null,
    usage_c_kwh: usage != null ? Math.round(usage * 10) / 10 : null,
  };
}

export async function fetchEnergyPlans(postcode, stateAbbr, signal) {
  if (!NEM_STATES.has(stateAbbr)) return { covered: false };
  const perBrand = await Promise.all(
    EME_BRANDS.map(async (b) => {
      try {
        return { ...b, plans: await brandPlans(b.slug, signal) };
      } catch (e) {
        if (e.name === "AbortError") throw e;
        return { ...b, plans: null };
      }
    }),
  );
  if (perBrand.every((b) => b.plans == null)) return null;

  let planCount = 0;
  const toSample = [];
  for (const b of perBrand) {
    if (!b.plans) continue;
    const matched = b.plans.filter((p) => planCovers(p, postcode));
    planCount += matched.length;
    // Retailers publish many variants of the same offer — dedupe by
    // display name so the sample shows distinct plans.
    const seen = new Set();
    const distinct = matched.filter((p) => {
      if (seen.has(p.displayName)) return false;
      seen.add(p.displayName);
      return true;
    });
    toSample.push(...distinct.slice(0, 3).map((p) => ({ brand: b.slug, brandName: b.name, plan: p })));
  }
  if (planCount === 0) return { covered: true, plan_count: 0, brands_checked: perBrand.filter((b) => b.plans).map((b) => b.name) };

  const sampled = (
    await Promise.all(
      toSample.map(async ({ brand, brandName, plan }) => {
        try {
          const detail = await jsonGet(
            `${EME}/${brand}/cds-au/v1/energy/plans/${encodeURIComponent(plan.planId)}`,
            signal,
            { "x-v": "3" },
          );
          const tariff = refTariff(detail.data);
          return tariff ? { brand: brandName, name: plan.displayName, ...tariff } : null;
        } catch (e) {
          if (e.name === "AbortError") throw e;
          return null;
        }
      }),
    )
  ).filter(Boolean);

  const usable = sampled.filter((s) => s.usage_c_kwh != null).sort((a, b) => a.usage_c_kwh - b.usage_c_kwh);
  return {
    covered: true,
    plan_count: planCount,
    brands_checked: perBrand.filter((b) => b.plans).map((b) => b.name),
    sampled,
    cheapest: usable[0] ?? null,
    median_usage_c_kwh: usable.length
      ? Math.round(usable[Math.floor(usable.length / 2)].usage_c_kwh * 10) / 10
      : null,
  };
}

/* ---------- Banking PRD — home-loan rates ---------- */

const RATES_LS_KEY = "colpt_mortgage_rates_v1";
const RATES_TTL_MS = 24 * 60 * 60 * 1000;
// CBA's product detail rejects x-v below 6; the others accept 3-4 —
// request 6 with x-min-v 3 and let each server pick what it supports.
const BANK_HEADERS = { "x-v": "6", "x-min-v": "3" };

async function bankMinVariable(bank, signal) {
  const list = await jsonGet(`${bank.base}?product-category=RESIDENTIAL_MORTGAGES&page-size=20`, signal, BANK_HEADERS);
  const ids = (list.data?.products ?? []).slice(0, 3).map((p) => p.productId);
  let best = null;
  await Promise.all(
    ids.map(async (id) => {
      const detail = await jsonGet(`${bank.base}/${encodeURIComponent(id)}`, signal, BANK_HEADERS).catch(() => null);
      for (const lr of detail?.data?.lendingRates ?? []) {
        if (lr.lendingRateType !== "VARIABLE") continue;
        if (lr.purpose && lr.purpose !== "OWNER_OCCUPIED") continue;
        const rate = +lr.rate;
        if (!Number.isFinite(rate) || rate <= 0) continue;
        if (!best || rate < best.rate) best = { rate, comparison: lr.comparisonRate != null ? +lr.comparisonRate : null };
      }
    }),
  );
  if (!best) return null;
  return {
    brand: bank.brand,
    min_variable_pct: Math.round(best.rate * 10000) / 100,
    comparison_pct: best.comparison != null ? Math.round(best.comparison * 10000) / 100 : null,
  };
}

export async function fetchMortgageRates(signal) {
  try {
    const cached = JSON.parse(localStorage.getItem(RATES_LS_KEY));
    if (cached && Date.now() - cached.ts < RATES_TTL_MS) return cached.value;
  } catch { /* ignore */ }

  const banks = (
    await Promise.all(
      BANKS.map((b) =>
        bankMinVariable(b, signal).catch((e) => {
          if (e.name === "AbortError") throw e;
          return null;
        }),
      ),
    )
  ).filter(Boolean);
  if (!banks.length) return null;

  const rates = banks.map((b) => b.min_variable_pct);
  const value = {
    banks,
    best_pct: Math.min(...rates),
    avg_pct: Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 100) / 100,
    as_of: new Date().toISOString().slice(0, 10),
  };
  try { localStorage.setItem(RATES_LS_KEY, JSON.stringify({ ts: Date.now(), value })); } catch { /* ignore */ }
  return value;
}

# Australian Cost of Living Pressure Tracker

A React dashboard that turns **live ABS open data** into a regional cost-of-living **pressure score** for any Australian postcode. No API key, no account, no LLM — everything is fetched from the ABS Data API and computed transparently in your browser.

## Features

- **Giant pressure gauge** — animated 0–100 composite score, color-graded from teal (minimal) to red (severe)
- **8 spending categories** — groceries, fuel & transport, rent & housing, energy & utilities, dining out, holidays, discretionary, healthcare — each with its own score, 12-month trend, insight and key stat
- **Sparklines** — each category's national CPI index history and your state's spending-growth series, in the detail modal
- **My spending mix** — weight categories to your own budget (sliders, 0–200%) and the gauge recomputes a personalised score
- **Compare** — any two saved readings side by side, with per-category deltas and key stats
- **Saved readings** — every reading is cached locally; reload instantly, re-run on demand, delete anytime
- **Export / share** — download the raw JSON or copy a plain-text summary

## Run it

```bash
npm install
npm run dev
```

## Data sources (all free, no key)

| Signal | Dataset | Granularity | Cadence |
|---|---|---|---|
| Category price inflation | ABS Consumer Price Index (`ABS,CPI,2.0.0`) | National per category | Quarterly |
| Regional price gap | ABS CPI All groups (`10001`) | Capital city | Quarterly |
| Regional spending pressure | ABS Monthly Household Spending Indicator (`ABS,HSI_M,1.6.0`) | State/territory | Monthly |
| Local rent, income, mortgage | ABS Census 2021 G02 medians (`ABS,C21_G02_POA,1.0.0`) | **Postcode (Postal Area)** | Census 2021, rent indexed forward via rents CPI |
| Local socio-economic capacity | ABS SEIFA 2021 (`ABS,ABS_SEIFA2021_POA,1.0.0`) | **Postcode (Postal Area)** | Census 2021 |
| Tenure mix (outright / mortgaged / renting) | ABS Census 2021 G37 (`ABS,C21_G37_POA,1.0.0`) | **Postcode (Postal Area)** | Census 2021 |
| Wage growth (real-wage gap) | ABS Wage Price Index (`ABS,WPI,1.2.0`) | State/territory | Quarterly |
| Unemployment rate | ABS Labour Force (`ABS,LF,1.0.0`) | State/territory | Monthly |
| Live electricity plan pricing | [Energy Made Easy](https://cdr.energymadeeasy.gov.au) CDR product data (`/{retailer}/cds-au/v1/energy/plans`, header `x-v: 1`) | **Postcode** (each plan lists its covered postcodes) | Live |
| Advertised home-loan rates | Big-four banks' public CDR product endpoints (`…/cds-au/v1/banking/products`, headers `x-v: 6` + `x-min-v: 3` for version negotiation) | National | Live, cached 24h |

The ABS datasets come from the [ABS Data API](https://data.api.abs.gov.au) (SDMX-JSON); the energy and banking data from public Consumer Data Right product-reference endpoints. All are free, require no registration, and send CORS headers — the app calls everything directly from the browser. Energy Made Easy covers National Energy Market states only (NSW, VIC, QLD, SA, TAS, ACT); WA and NT readings skip the live plan check with a note.

## How the score works

The postcode resolves to its state and capital-city CPI region. For each category:

```
score = 50                                    # 50 = inflation at the RBA target midpoint (2.5%)
      + (categoryYoY + cityGap − 2.5) × 9     # price pressure
      + clamp(stateSpendGap × 1.5, ±10)       # state spending pressure

# postcode-level adjustments (Census 2021 + SEIFA, per Postal Area):
# housing is tenure-weighted — only the exposed share of households carries each pressure:
renterScore   = price score (rents CPI)      + clamp((localRentBurden − nationalRentBurden) × 1.2, ±15)
mortgageScore = price score (all-groups CPI) + clamp((localMortgageBurden − nationalMortgageBurden) × 1.2, ±12)
housing score = renter% × renterScore + mortgaged% × mortgageScore + outright% × 35
essentials score += clamp((50 − IER percentile) × 0.12, ±6)    # groceries, fuel, energy, healthcare

# state-economy adjustments (applied to every category):
all scores += clamp(realWageGap × 4, ±8)                # city CPI YoY − state wage YoY (WPI)
all scores += clamp((stateUnemp − nationalUnemp) × 2, ±3)
```

- `categoryYoY` — national CPI inflation for the category (computed from index numbers)
- `cityGap` — your capital city's all-groups CPI inflation minus the national rate
- `stateSpendGap` — your state's household-spending growth for the category minus the national rate
- `localRentBurden` — the postcode's estimated current median rent (Census 2021 median × national rents CPI growth since the Census) as a share of its Census median household income, compared against the same ratio computed nationally
- `IER percentile` — the postcode's SEIFA Index of Economic Resources rank within Australia; lower-resource areas feel essentials inflation harder
- `realWageGap` — your capital city's all-groups CPI inflation minus your state's wage growth (Wage Price Index); prices outrunning wages is the textbook definition of a cost-of-living squeeze
- Live electricity plan tariffs and bank home-loan rates are shown as reference context and do **not** move scores

The composite score is a CPI-basket-weighted mean (housing weighted heaviest) of the adjusted category scores. Trends compare the latest year-on-year rate against two quarters earlier.

**Honest granularity:** the ABS does not publish suburb-level *prices* — price trends come from capital-city/national CPI and state spending. What varies by postcode is the structural layer: rent levels, incomes, tenure mix and socio-economic capacity from Census 2021 / SEIFA 2021 (Postal Areas). PO-box-only postcodes have no Postal Area; they fall back to a state-level reading with a note.

**Exposure, not affluence:** the model insulates postcodes through *exposure*, not wealth per se. Toorak (3142, 43% outright owners) scores low on housing because most households face neither rent inflation nor rate rises; Bondi (2026, 56% renters) stays high despite high incomes, because its households are genuinely exposed. Lower-resource areas additionally read higher on essentials via SEIFA.

> Indicative analysis only — not financial advice.

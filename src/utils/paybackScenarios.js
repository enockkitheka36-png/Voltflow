/**
 * paybackScenarios.js — indicative payback under named scenarios.
 *
 * The displayed payback elsewhere is a first-year simple payback (investment ÷
 * year-1 net). That ignores that the grid tariff escalates, so it OVERstates the
 * real payback. This module computes an escalation-aware CUMULATIVE payback
 * (savings grow with tariff escalation, O&M grows with inflation) under three
 * honest, named assumption bundles so the user sees a range, not false precision.
 *
 * Pure functions — no React, no DOM. Nothing here is a guarantee; scenarios are
 * clearly labelled indicative and depend on real tariff and consumption.
 */
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export const PAYBACK_SCENARIOS = [
  { key: "conservative", label: "Conservative", costMult: 1.08, savMult: 0.90, escDelta: -0.04, hint: "Cost overrun, lower self-consumption, weak tariff growth" },
  { key: "base", label: "Base", costMult: 1.00, savMult: 1.00, escDelta: 0.00, hint: "Your current assumptions" },
  { key: "optimistic", label: "Optimistic", costMult: 0.95, savMult: 1.10, escDelta: 0.02, hint: "Lower cost, higher self-consumption, stronger tariff growth" },
];

/**
 * Escalated cumulative payback.
 * @returns { years:number|null, lifetimeNet:number|null, viable:boolean }
 * years = null when the system does not pay back within `horizon`.
 */
export function paybackModel({ investment, annualSavings, annualOM = 0, escalation = 0, inflation = 0, horizon = 25 } = {}) {
  const inv = num(investment), sav1 = num(annualSavings), om1 = num(annualOM);
  const esc = clamp(num(escalation), 0, 0.5), inf = clamp(num(inflation), 0, 0.5);
  if (!(inv > 0) || !(sav1 > 0)) return { years: null, lifetimeNet: null, viable: false };
  let cum = 0, years = null, lifetime = -inv;
  for (let y = 1; y <= horizon; y++) {
    const sav = sav1 * Math.pow(1 + esc, y - 1);
    const om = om1 * Math.pow(1 + inf, y - 1);
    const net = sav - om;
    lifetime += net;
    if (years === null && net > 0) {
      const prev = cum; cum += net;
      if (cum >= inv) years = (y - 1) + (inv - prev) / net;
    }
  }
  return { years, lifetimeNet: lifetime, viable: years !== null };
}

/**
 * computePaybackScenarios(base) → { rows, base, bandLow, bandHigh, dominantLever }
 * base: { investment, annualSavings, annualOM, escalation, inflation, horizon }
 */
export function computePaybackScenarios(base = {}) {
  const { investment, annualSavings, annualOM = 0, escalation = 0, inflation = 0, horizon = 25 } = base;
  const esc0 = num(escalation);
  const rows = PAYBACK_SCENARIOS.map((s) => ({
    ...s,
    ...paybackModel({
      investment: num(investment) * s.costMult,
      annualSavings: num(annualSavings) * s.savMult,
      annualOM, escalation: Math.max(0, esc0 + s.escDelta), inflation, horizon,
    }),
  }));
  const baseRow = rows.find((r) => r.key === "base");
  const yrs = rows.map((r) => r.years).filter((y) => y != null);
  const bandLow = yrs.length ? Math.min(...yrs) : null;
  const bandHigh = yrs.length ? Math.max(...yrs) : null;

  // Dominant lever: move ONE lever to its conservative setting, measure Δpayback.
  const basePb = baseRow.years;
  const levers = [
    { label: "system cost", m: { costMult: 1.08 } },
    { label: "self-consumption", m: { savMult: 0.90 } },
    { label: "tariff escalation", m: { escDelta: -0.04 } },
  ];
  let dominantLever = null, maxDelta = -1;
  if (basePb != null) {
    for (const lv of levers) {
      const r = paybackModel({
        investment: num(investment) * (lv.m.costMult || 1),
        annualSavings: num(annualSavings) * (lv.m.savMult || 1),
        annualOM, escalation: Math.max(0, esc0 + (lv.m.escDelta || 0)), inflation, horizon,
      });
      const delta = r.years != null ? Math.abs(r.years - basePb) : 999; // never-pays-back = most sensitive
      if (delta > maxDelta) { maxDelta = delta; dominantLever = lv.label; }
    }
  }
  return { rows, base: baseRow, bandLow, bandHigh, dominantLever };
}

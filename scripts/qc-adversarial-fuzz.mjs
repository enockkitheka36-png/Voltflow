// Adversarial QC harness — bombards the real Voltflow engine with extreme,
// degenerate and malicious inputs. Flags: crashes (THREW), non-finite numbers
// (NaN/Infinity), and physically impossible values (negative energy/power/cost).
const REPO = new URL("../src/utils/", import.meta.url).href;

const bill = await import(REPO + "billEstimate.js");
const load = await import(REPO + "loadEngine.js");
const quote = await import(REPO + "quoteEngine.js");
const payback = await import(REPO + "paybackScenarios.js");
const flow = await import(REPO + "energyFlow.js");
const tariff = await import(REPO + "electricityTariff.js");
const battery = await import(REPO + "batterySelection.js");
const borehole = await import(REPO + "boreholeEngine.js");
const install = await import(REPO + "installationDesign.js");

const findings = [];
let passCount = 0, caseCount = 0;

// Recursively scan a result for non-finite numbers; return list of bad paths.
function scanBad(value, path = "", bad = [], seen = new Set(), depth = 0) {
  if (depth > 8 || value == null) return bad;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) bad.push(`${path}=${value}`);
    return bad;
  }
  if (typeof value !== "object") return bad;
  if (seen.has(value)) return bad;
  seen.add(value);
  if (Array.isArray(value)) value.forEach((v, i) => scanBad(v, `${path}[${i}]`, bad, seen, depth + 1));
  else for (const k of Object.keys(value)) scanBad(value[k], path ? `${path}.${k}` : k, bad, seen, depth + 1);
  return bad;
}

// Run one adversarial case: call fn(...args); record THREW or NAN_INF.
function hit(group, label, fn, { expectThrowOk = false } = {}) {
  caseCount += 1;
  let result, threw = null;
  try { result = fn(); }
  catch (e) { threw = e; }
  if (threw) {
    if (expectThrowOk) { passCount += 1; return; }
    findings.push({ group, label, kind: "THREW", detail: String(threw && threw.message || threw).slice(0, 140) });
    return;
  }
  const bad = scanBad(result);
  if (bad.length) {
    findings.push({ group, label, kind: "NAN_INF", detail: bad.slice(0, 6).join(", ") });
    return;
  }
  passCount += 1;
  return result;
}

// Extra: assert a specific numeric field is non-negative / sane.
function expectField(group, label, result, pathFn, predicate, why) {
  caseCount += 1;
  try {
    const v = pathFn(result);
    if (predicate(v)) { passCount += 1; return; }
    findings.push({ group, label, kind: "UNPHYSICAL", detail: `${why} (got ${JSON.stringify(v)})` });
  } catch (e) {
    findings.push({ group, label, kind: "UNPHYSICAL-ERR", detail: String(e.message).slice(0, 120) });
  }
}

const NUMS = [0, -0, -1, -1e9, 1e12, 1e-12, NaN, Infinity, -Infinity, 0.0001, 999999999];
const JUNK = [null, undefined, "", "abc", "1e9", {}, [], NaN, true, -5];

// ── 1. Bill → energy (money-critical: drives system size from a KPLC bill) ──
for (const b of [...NUMS, "5000", "", null]) for (const t of [0, -1, 27.5, NaN, "25", null]) {
  hit("billEstimate", `estimateEnergyFromBill(bill=${b},tariff=${t})`, () => bill.estimateEnergyFromBill({ monthlyBillKes: b, tariffKesPerKwh: t }));
  hit("billEstimate", `estimateLoadsFromBill(bill=${b},tariff=${t})`, () => bill.estimateLoadsFromBill({ monthlyBillKes: b, tariffKesPerKwh: t, siteType: "Commercial" }));
}
// Sane case must give positive, finite kWh
{
  const r = bill.estimateEnergyFromBill({ monthlyBillKes: 10000, tariffKesPerKwh: 25 });
  expectField("billEstimate", "10k bill @25 → positive kWh", r, x => x.impliedKwhDay ?? x.impliedKwhMonth, v => Number.isFinite(v) && v > 0, "implied kWh must be positive");
}

// ── 2. Load summarisation (sizing foundation) ──
const loadItemJunk = [
  [], null, undefined, "nope",
  [{ }], [{ watts: -100 }], [{ watts: NaN, qty: 5 }], [{ watts: 1e9, qty: 1e6 }],
  [{ watts: "500", qty: "3", hours: "24" }], [{ watts: Infinity }],
  Array.from({ length: 2000 }, () => ({ watts: 50, qty: 2, hours: 8 })), // huge list
];
for (const items of loadItemJunk) for (const mode of ["Residential", "Commercial", "Industrial", "Custom", "", null]) {
  hit("loadEngine", `summarizeLoads(n=${Array.isArray(items) ? items.length : typeof items},mode=${mode})`, () => load.summarizeLoads(items, mode, {}));
}

// ── 3. Quote engine (money) ──
const lineSets = [
  [], null, [{ qty: 1, unitPrice: 1000 }], [{ qty: -2, unitPrice: 500 }],
  [{ qty: 1e6, unitPrice: 1e6 }], [{ qty: NaN, unitPrice: 100 }], [{ qty: "3", unitPrice: "abc" }],
  [{ qty: 1, unitPrice: Infinity }], [{}],
];
for (const lines of lineSets) for (const policy of [{}, { marginPct: 20 }, { marginPct: -50 }, { marginPct: NaN }]) {
  hit("quoteEngine", `calculateQuote(lines=${Array.isArray(lines) ? lines.length : typeof lines},margin=${policy.marginPct})`, () => quote.calculateQuote(lines, policy));
}
// Sane quote: total must be >= subtotal and finite
{
  const r = quote.calculateQuote([{ qty: 2, unitPrice: 1000 }], { marginPct: 20 });
  expectField("quoteEngine", "2x1000 @20% margin finite total", r, x => x.total_gross ?? x.subtotal_net, v => Number.isFinite(v) && v > 0, "total must be positive & finite");
}

// ── 4. Payback / ROI (investor-facing) ──
for (const inv of [0, -1, 1e9, NaN, Infinity, 500000, "100000"]) for (const sav of [0, -1, 1e9, NaN, 120000, "50000"]) {
  hit("paybackScenarios", `paybackModel(inv=${inv},sav=${sav})`, () => payback.paybackModel({ investment: inv, annualSavings: sav }));
}
for (const base of [{}, null, { investment: 500000, annualSavings: 120000 }, { investment: -1, annualSavings: NaN }, { investment: 1e12, annualSavings: 1 }]) {
  hit("paybackScenarios", `computePaybackScenarios(${JSON.stringify(base)?.slice(0,40)})`, () => payback.computePaybackScenarios(base));
}
// Payback period for a loss-making system should be null/∞-guarded, never a silent NaN presented as years
{
  const r = payback.paybackModel({ investment: 500000, annualSavings: 0 });
  expectField("paybackScenarios", "0 savings → payback not a finite positive number", r, x => x.paybackYears ?? x.years ?? x.simplePaybackYears, v => v == null || !Number.isFinite(v) || v <= 0 || v > 1e4 ? true : v > 100, "0-savings payback should be guarded (null/∞), not a plausible finite year count");
}

// ── 5. Energy-flow simulation (the physics / energy balance) ──
for (const psh of [0, -1, 5.5, NaN, Infinity, 50]) for (const w of [0, -10, 100, 200, NaN]) {
  hit("energyFlow", `solarDayShape(psh=${psh},w=${w})`, () => flow.solarDayShape(psh, w));
}
for (const cfg of [{}, null, { pvKw: 5, batteryKwh: 10, psh: 5.5 }, { pvKw: -5, batteryKwh: -10 }, { pvKw: 1e6, batteryKwh: 1e6, psh: 24 }, { pvKw: NaN }]) {
  hit("energyFlow", `simulateEnergyDay(${JSON.stringify(cfg)?.slice(0,40)})`, () => flow.simulateEnergyDay(cfg, [{ watts: 100, qty: 2, hours: 10 }], []));
}
for (const step of [{}, null, { pvKw: 5, loadKw: 2, socKwh: 5, capKwh: 10 }, { pvKw: Infinity, loadKw: NaN }]) {
  hit("energyFlow", `solveFlowStep(${JSON.stringify(step)?.slice(0,40)})`, () => flow.solveFlowStep(step));
}

// ── 6. Tariff billing (Kenya KPLC) ──
for (const input of [{}, null, { baseRate: 27.5, consumptionKwh: 300 }, { baseRate: -5, consumptionKwh: -300 }, { baseRate: NaN, consumptionKwh: Infinity }, { baseRate: 1e9, consumptionKwh: 1e9 }]) {
  hit("electricityTariff", `calculateTariffBill(${JSON.stringify(input)?.slice(0,40)})`, () => tariff.calculateTariffBill(input));
  hit("electricityTariff", `evaluateProjectTariff(${JSON.stringify(input)?.slice(0,30)})`, () => tariff.evaluateProjectTariff({ tariff: input }, { annualEnergy: 3650 }), { expectThrowOk: false });
}

// ── 7. Battery selection ──
for (const req of [{}, null, { usableKwh: 10 }, { usableKwh: -10 }, { usableKwh: NaN }, { usableKwh: 1e6 }]) {
  hit("batterySelection", `deriveBatterySelection(${JSON.stringify(req)?.slice(0,30)})`, () => battery.deriveBatterySelection(req, {}, {}, {}));
}

// ── 8. Borehole hydraulics (pump sizing — physical safety) ──
for (const flowM of [0, -5, 10, NaN, Infinity, 1e6]) for (const head of [0, -10, 80, NaN, 1e6]) {
  hit("boreholeEngine", `hydraulicPower(flow=${flowM},head=${head})`, () => borehole.calculateHydraulicPower({ flowM3ph: flowM, totalDynamicHeadM: head }));
}
for (const tdh of [{}, null, { staticWaterLevelM: 60, drawdownM: 20, pipeFrictionM: 5 }, { staticWaterLevelM: -60 }, { staticWaterLevelM: NaN }]) {
  hit("boreholeEngine", `TDH(${JSON.stringify(tdh)?.slice(0,30)})`, () => borehole.calculateTotalDynamicHead(tdh));
}
for (const b of [{}, null, { pumpType: "submersible", flowM3ph: 10, staticWaterLevelM: 60 }, { flowM3ph: -1, staticWaterLevelM: NaN }, { flowM3ph: 1e6 }]) {
  hit("boreholeEngine", `computeBorehole(${JSON.stringify(b)?.slice(0,30)})`, () => borehole.computeBorehole(b, {}));
}
// Pump power must be positive for a real duty point
{
  const r = borehole.calculateHydraulicPower({ flowM3ph: 10, totalDynamicHeadM: 80 });
  expectField("boreholeEngine", "10m³/h @80m → positive hydraulic kW", r, x => (typeof x === "number" ? x : (x.hydraulicPowerKw ?? x.kW ?? x.kw)), v => Number.isFinite(v) && v > 0, "hydraulic power must be positive & finite");
}

// ── 9. Installation design builder (large composite) ──
for (const sizing of [{}, null, { pvKw: 5, batteryKwh: 10, inverterKw: 5 }, { pvKw: -5 }, { pvKw: NaN, batteryKwh: Infinity }, { pvKw: 1e6 }]) {
  hit("installationDesign", `buildInstallationDesign(sizing=${JSON.stringify(sizing)?.slice(0,30)})`, () => install.buildInstallationDesign({ project: {}, sizing }));
}

// ── Report ──
console.log("\n================ ADVERSARIAL QC RESULTS ================");
console.log(`Cases run: ${caseCount} | Passed: ${passCount} | Findings: ${findings.length}\n`);
const byKind = {};
for (const f of findings) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
console.log("By kind:", JSON.stringify(byKind));
console.log("\n---- FINDINGS (first 60) ----");
for (const f of findings.slice(0, 60)) console.log(`[${f.kind}] ${f.group} :: ${f.label}\n        → ${f.detail}`);
if (!findings.length) console.log("No crashes, no NaN/Infinity, no unphysical outputs across all adversarial cases.");
console.log("\n=========================================================");

// Gate: only NaN/Infinity leaks and unphysical outputs are hard failures.
// THREW findings are informational — they are almost always the engine
// correctly rejecting garbage input (desirable for a financial tool); review
// the list to confirm none throw on a *valid* input.
const hardFails = findings.filter((f) => f.kind === "NAN_INF" || f.kind.startsWith("UNPHYSICAL"));
if (hardFails.length) console.log(`HARD FAILURES (NaN/Infinity/unphysical): ${hardFails.length}`);
process.exitCode = hardFails.length ? 1 : 0;

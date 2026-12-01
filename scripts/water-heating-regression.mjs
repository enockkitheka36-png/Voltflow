import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { calculateWaterHeating, createDefaultWaterHeating, normalizeWaterHeating, createWaterHeatingLoad, reconcileWaterHeatingLoads,
  assessWaterHeatingLoad, waterHeatingQuote, gateWaterHeatingSizing, WATER_HEATING_LOAD_ID, waterHeatingReportSection } from "../src/utils/waterHeating.js";
import { createLoadItem, toLegacyLoads } from "../src/utils/loadEngine.js";
import { calculateQuote, projectQuoteLines } from "../src/utils/quoteEngine.js";
import { createDesignRevision, computeOptionSizing } from "../src/utils/designRevision.js";
import { buildReport, reportToText } from "../src/utils/reportBuilder.js";
import { buildQuotationPDF } from "../src/utils/pdfGenerator.js";
import { buildProjectReadiness } from "../src/utils/readinessEngine.js";
import { getWorkspaceNavigation } from "../src/utils/workspaceNavigation.js";
import { isTabAllowedForRole } from "../src/platform/accessControl.js";
import { openSizingAuditRuntime } from "./lib/sizingAuditRuntime.mjs";

const results = [];
const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
async function check(label, action) { try { await action(); results.push({ label, status: "PASS" }); console.log(`PASS: ${label}`); }
  catch (error) { results.push({ label, status: "FAIL", error: error.message }); console.error(`FAIL: ${label}\n${error.stack}`); } }
const base = { ...createDefaultWaterHeating(), enabled: true, dailyLitres: 200, inletC: 20, deliveryC: 45, storageC: 60, peakLitres: 100,
  peakHours: 1, tankLitres: 200, cop: 3, ambientC: 20, heatPumpThermalKw: 2, heatPumpMaxInputKw: 1, surgeMultiplier: 2, powerFactor: .95,
  backupKw: 3, collectorAreaM2: 2, collectorEfficiencyPct: 40, monthlyIrradiation: [4, 3, 5, 3, 2, 1, 2, 3, 4, 5, 6, 5], tariffKes: 25 };
const heat = 200 * 4.186 * 25 / 3600;
const systemHeat = heat * 1.15;
const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
await check("Thermal energy and mixed-temperature tank volume match independent hand calculations", () => {
  const r = calculateWaterHeating(base); assert.equal(r.ready, true);
  close(r.demand.usefulKwh, heat); close(r.demand.heatKwh, systemHeat);
  close(r.demand.hotTankDrawLitres, 125); close(r.demand.minimumTankWithoutRecoveryLitres, 78.125);
  close(r.demand.requiredThermalKw, systemHeat / 8);
});
await check("COP converts thermal to electrical energy once; electrical maximum is not mistaken for energy", () => {
  const r = calculateWaterHeating(base); close(r.selected.averageDailyKwh, systemHeat / 3);
  close(r.selected.annualKwh, systemHeat / 3 * 365); close(r.baseline.annualKwh, systemHeat * 365);
  close(r.selected.equivalentHours * r.selected.electricKw, systemHeat / 3);
  close(r.selected.annualSavingKes, systemHeat * (1 - 1 / 3) * 365 * 25);
  close(calculateWaterHeating({ ...base, cop: 1, heatPumpMaxInputKw: 2 }).selected.annualSavingKes, 0);
});
await check("Monthly solar heat is capped at demand, conserves heat and weights actual month lengths", () => {
  const r = calculateWaterHeating({ ...base, method: "SOLAR_THERMAL" }); assert.equal(r.ready, true);
  let expectedAnnual = 0;
  r.selected.monthly.forEach((m, i) => { const solar = Math.min(systemHeat, 2 * base.monthlyIrradiation[i] * .4);
    close(m.solarKwh, solar); close(m.solarKwh + m.residualHeatKwh, systemHeat); close(m.dailyElectricKwh, systemHeat - solar);
    assert.ok(m.solarKwh <= m.heatKwh); expectedAnnual += (systemHeat - solar) * days[i]; });
  close(r.selected.annualKwh, expectedAnnual);
  close(r.selected.worstDailyKwh, systemHeat - .8);
});
await check("Solar plus heat pump uses COP only on residual heat and auxiliaries exactly once", () => {
  const r = calculateWaterHeating({ ...base, method: "SOLAR_HEAT_PUMP", auxiliaryW: 20, auxiliaryHours: 6 });
  assert.equal(r.ready, true);
  r.selected.monthly.forEach(m => close(m.dailyElectricKwh, m.residualHeatKwh / 3 + .12));
  close(r.selected.electricKw, 1.02);
  const without = calculateWaterHeating({ ...base, method: "SOLAR_HEAT_PUMP" }); close(r.selected.annualKwh - without.selected.annualKwh, .12 * 365);
  const row = createWaterHeatingLoad({ ...base, method: "SOLAR_HEAT_PUMP", auxiliaryW: 20, auxiliaryHours: 6, auxiliarySurgeMultiplier: 5 });
  close(row.ratedW / 1000 * row.surgeMultiplier, 1 * 2 + .02 * 5);
});
await check("Zero irradiation gives full backup demand; excessive collectors never create negative electricity", () => {
  const zero = calculateWaterHeating({ ...base, method: "SOLAR_HEAT_PUMP", monthlyIrradiation: Array(12).fill(0) });
  close(zero.selected.annualKwh, systemHeat / 3 * 365); close(zero.selected.solarFraction, 0);
  const huge = calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", collectorAreaM2: 1000 });
  close(huge.selected.annualKwh, 0); close(huge.selected.solarFraction, 1);
  assert.throws(() => createWaterHeatingLoad({ ...huge.input }), /no electrical demand/);
});
await check("Collector sizing derives area from heat target, efficiency and the selected month's resource", () => {
  const r = calculateWaterHeating({ ...base, method: "SOLAR_THERMAL" });
  assert.equal(r.solarSizing.designMonth, "Jun"); close(r.solarSizing.targetAreaM2, systemHeat * .7 / (.4 * 1));
  const feb = calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", solarDesignMonth: "1" }); close(feb.solarSizing.targetAreaM2, systemHeat * .7 / (.4 * 3));
  assert.equal(calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", monthlyIrradiation: Array(12).fill(0) }).solarSizing.targetAreaM2, null);
  assert.equal(calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", solarDesignMonth: "12" }).ready, false);
});
await check("Cloudy-day battery sizing cannot substitute monthly-average solar credit", () => {
  assert.equal(calculateWaterHeating({ ...base, supplyScope: "BACKUP" }).ready, false);
  const r = calculateWaterHeating({ ...base, method: "SOLAR_HEAT_PUMP", collectorAreaM2: 1000, supplyScope: "BACKUP", sizingBasis: "NO_SUN" });
  assert.equal(r.ready, true); close(r.selected.sizingDailyKwh, systemHeat / 3); close(r.selected.annualKwh, 0);
  assert.ok(createWaterHeatingLoad(r.input).ratedW > 0);
});
await check("Blank, non-finite, impossible and unsupported inputs cannot become a design", () => {
  for (const patch of [{ dailyLitres: "" }, { dailyLitres: 0 }, { dailyLitres: true }, { inletC: 45 }, { storageC: 40 }, { peakLitres: 201 },
    { tankLitres: 0 }, { peakHours: 0 }, { usableStoragePct: 0 }, { lossPct: -1 }, { recoveryHours: 0 }, { cop: Infinity }, { cop: 0 },
    { heatPumpMaxInputKw: .1 }, { powerFactor: 0 }, { surgeMultiplier: "" }, { operatingDays: 366 }, { method: "toString" }, { method: "__proto__" },
    { method: "unknown" }, { tariffKes: -1 }, { daytimePct: 101 }, { supplyScope: "unknown" }, { sizingBasis: "unknown" }]) {
    assert.equal(calculateWaterHeating({ ...base, ...patch }).ready, false, JSON.stringify(patch));
  }
  for (const raw of [null, false, [], {}, { monthlyIrradiation: {} }]) assert.equal(calculateWaterHeating(raw).ready, false);
});
await check("Partial solar records fail closed and low-temperature assumptions do not certify an annual yield", () => {
  for (const patch of [{ monthlyIrradiation: [5] }, { monthlyIrradiation: Array(12).fill("") }, { monthlyIrradiation: Array(12).fill(-1) },
    { collectorEfficiencyPct: 101 }, { collectorAreaM2: 0 }]) assert.equal(calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", ...patch }).ready, false);
  assert.ok(calculateWaterHeating({ ...base, method: "SOLAR_HEAT_PUMP", sizingBasis: "ANNUAL_AVERAGE" }).warnings.some(w => w.includes("low-sun")));
});
await check("Recovery and peak-draw constraints reject undersized heat sources or storage", () => {
  assert.equal(calculateWaterHeating({ ...base, heatPumpThermalKw: .5 }).ready, false);
  assert.equal(calculateWaterHeating({ ...base, tankLitres: 10, peakLitres: 200, peakHours: .1 }).ready, false);
  assert.equal(calculateWaterHeating({ ...base, method: "SOLAR_THERMAL", collectorAreaM2: 1000, backupKw: .1 }).ready, false);
});
await check("Annual occupancy scaling and missing costs remain explicit, with no fabricated payback", () => {
  const full = calculateWaterHeating(base), half = calculateWaterHeating({ ...base, operatingDays: 182.5 });
  close(half.selected.annualKwh, full.selected.annualKwh / 2); close(half.selected.averageDailyKwh, full.selected.averageDailyKwh);
  assert.equal(full.selected.installedCostKes, null); assert.equal(full.selected.simplePaybackYears, null);
  assert.equal(calculateWaterHeating({ ...base, tariffKes: "" }).selected.annualSavingKes, null);
  const priced = calculateWaterHeating({ ...base, costs: { HEAT_PUMP: 100000 } }); close(priced.selected.simplePaybackYears, 100000 / priced.selected.annualSavingKes);
});
await check("Grid-only stays outside PV; daytime solar and no-sun backup produce the intended energy and criticality", () => {
  assert.equal(toLegacyLoads([createWaterHeatingLoad(base)]).length, 0);
  const solar = createWaterHeatingLoad({ ...base, supplyScope: "SOLAR" }); const legacy = toLegacyLoads([solar], "Hospitality / Hotel")[0];
  close(legacy.watts * legacy.dayHours / 1000, systemHeat / 3); assert.equal(legacy.critical, false);
  const backup = toLegacyLoads([createWaterHeatingLoad({ ...base, supplyScope: "BACKUP", sizingBasis: "NO_SUN", daytimePct: 0 })])[0];
  close(backup.watts * backup.nightHours / 1000, systemHeat / 3); assert.equal(backup.critical, true);
  assert.equal(calculateWaterHeating({ ...base, supplyScope: "SOLAR", daytimePct: 50 }).ready, false);
});
await check("Replacing an existing heater is explicit, repeatable and preserves unrelated loads", () => {
  const heater = createLoadItem({ id: "old-heater", name: "Water heater" }), lights = createLoadItem({ id: "lights", name: "LED lighting" });
  const original = [heater, lights], snapshot = JSON.stringify(original);
  assert.throws(() => reconcileWaterHeatingLoads(base, original), /separate demand/);
  const once = reconcileWaterHeatingLoads(base, original, [heater.id]); const twice = reconcileWaterHeatingLoads(base, once);
  assert.deepEqual(once, twice); assert.equal(twice.filter(l => l.id === WATER_HEATING_LOAD_ID).length, 1);
  assert.equal(twice.some(l => l.id === heater.id), false); assert.deepEqual(twice.find(l => l.id === lights.id), lights); assert.equal(JSON.stringify(original), snapshot);
  assert.throws(() => reconcileWaterHeatingLoads(base, original, ["missing"]), /no longer exists/);
  assert.equal(reconcileWaterHeatingLoads(base, original, [], true).length, 3);
});
await check("Changing demand, supply or unlinking cannot leave a stale applied PV row marked ready", () => {
  const input = { ...base, supplyScope: "SOLAR", loadIntegration: true }, loads = toLegacyLoads([createWaterHeatingLoad(input)]);
  assert.equal(assessWaterHeatingLoad(input, loads).ready, true);
  for (const patch of [{ dailyLitres: 250 }, { supplyScope: "GRID_ONLY" }, { loadIntegration: false }, { supplyScope: "BACKUP", sizingBasis: "NO_SUN" }]) assert.equal(assessWaterHeatingLoad({ ...input, ...patch }, loads).ready, false);
  assert.equal(assessWaterHeatingLoad({ ...input, supplyScope: "GRID_ONLY" }, []).ready, true);
  assert.equal(assessWaterHeatingLoad(input, []).ready, false);
});
await check("An installed package is quoted once, with explicit price/tax basis and no currency mixing", () => {
  const input = { ...base, includeInQuote: true, costs: { HEAT_PUMP: 100000 }, quoteTaxCode: "VAT_STANDARD", quoteReference: "SYNTHETIC package scope" };
  assert.equal(waterHeatingQuote(base).line, null);
  assert.equal(waterHeatingQuote({ ...input, quoteTaxCode: "" }).ready, false);
  assert.equal(waterHeatingQuote({ ...input, quoteReference: "" }).ready, false);
  assert.equal(waterHeatingQuote({ ...input, costs: {} }).ready, false);
  const lines = projectQuoteLines({ waterHeating: input }, {}); assert.equal(lines.filter(l => l.sku === "WATER-HEATING").length, 1);
  const quote = calculateQuote([waterHeatingQuote(input).line], { contingency_pct: 10 }); close(quote.total_gross, 127600);
  assert.equal(gateWaterHeatingSizing({ waterHeating: input, quoteCurrency: "USD" }, {}).quoteReady, false);
  assert.equal(projectQuoteLines({ waterHeating: input, quoteCurrency: "USD" }, {}).some(l => l.sku === "WATER-HEATING"), false);
});
await check("Aggregate EV/mini-grid and off-grid supply boundaries are visible blockers", () => {
  const waterHeating = { ...base, supplyScope: "SOLAR", loadIntegration: true }, loads = toLegacyLoads([createWaterHeatingLoad(waterHeating)]);
  for (const systemType of ["EV charging", "Mini-grid"]) assert.equal(gateWaterHeatingSizing({ systemType, waterHeating }, {}, loads).quoteReady, false);
  assert.equal(gateWaterHeatingSizing({ systemType: "Off-grid", waterHeating: base }, {}).quoteReady, false);
});
await check("Only engineering roles see the sizing workspace; presentation previews retain their boundaries", () => {
  for (const role of ["engineer", "manager"]) assert.equal(isTabAllowedForRole("water-heating", role), true);
  for (const role of ["client", "bank", "technician", "sales"]) assert.equal(isTabAllowedForRole("water-heating", role), false);
  assert.ok(getWorkspaceNavigation({ viewMode: "engineer" }).some(g => g.items.some(i => i.key === "water-heating")));
  for (const viewMode of ["client", "bank", "technician"]) assert.ok(!getWorkspaceNavigation({ viewMode }).some(g => g.items.some(i => i.key === "water-heating")));
});
await check("Design revisions capture active thermal assumptions without changing disabled legacy designs", async () => {
  const initial = await createDesignRevision({ project: {} }); const disabled = await createDesignRevision({ project: { waterHeating: { ...base, enabled: false } } });
  assert.equal(initial.inputs_hash, disabled.inputs_hash);
  const enabled = await createDesignRevision({ project: { waterHeating: base } });
  for (const patch of [{ cop: 4 }, { dailyLitres: 250 }, { method: "SOLAR_THERMAL" }, { monthlyIrradiation: Array(12).fill(2) }]) assert.notEqual(enabled.inputs_hash, (await createDesignRevision({ project: { waterHeating: { ...base, ...patch } } })).inputs_hash);
});
await check("Reports preserve thermal/electrical units and withhold commercial output on unresolved water-heating inputs", () => {
  const project = { client: "SYNTHETIC water heating", waterHeating: base };
  const report = buildReport("client", { project }); const text = reportToText(report);
  assert.ok(text.includes("kWh thermal/day")); assert.ok(text.includes("Annual electricity estimate")); assert.ok(text.includes("separate from PV financial"));
  assert.equal(waterHeatingReportSection({ enabled: false }), null);
  assert.throws(() => buildReport("lender", { project: { waterHeating: { ...base, dailyLitres: "" } } }), /water-heating/);
  assert.throws(() => buildReport("client", { project: { waterHeating: { ...base, supplyScope: "SOLAR", loadIntegration: true } } }), /water-heating/);
  assert.throws(() => buildQuotationPDF({ waterHeating: { ...base, dailyLitres: "" } }, {}, []), /water-heating/);
});
const runtime = await openSizingAuditRuntime();
try {
  const project = { ...runtime.defaults, client: "SYNTHETIC thermal integration", isDemo: true };
  const loads = [{ id: "other", name: "Other load", qty: 1, watts: 1000, dayHours: 4, nightHours: 1, surge: 1, critical: true }];
  await check("Save/open normalization preserves thermal inputs, pricing and monthly source values", () => {
    const restored = runtime.normalizeRecord(JSON.parse(JSON.stringify({ project: { ...project, waterHeating: base }, loads })));
    assert.deepEqual(restored.project.waterHeating, normalizeWaterHeating(base));
    assert.equal(runtime.normalizeRecord({ project, loads }).project.waterHeating.enabled, false);
  });
  await check("Main and alternative PV sizing include the package exactly once while retaining separate thermal savings", () => {
    const priced = { ...base, includeInQuote: true, costs: { HEAT_PUMP: 100000 }, quoteTaxCode: "VAT_STANDARD", quoteReference: "SYNTHETIC installed package" };
    const withWater = { ...project, waterHeating: priced };
    const mainBefore = runtime.size(project, loads), mainAfter = runtime.size(withWater, loads);
    const optionBefore = computeOptionSizing(project, loads), optionAfter = computeOptionSizing(withWater, loads);
    const expected = 100000 * (1 + project.contingency) * (1 + project.vat);
    close(mainAfter.totalCost - mainBefore.totalCost, expected); close(optionAfter.totalCost - optionBefore.totalCost, expected);
    close(mainAfter.annualSavings, mainBefore.annualSavings); close(optionAfter.annualSavings, optionBefore.annualSavings);
    assert.equal(mainAfter.quote.lines.filter(l => l.sku === "WATER-HEATING").length, 1);
    const pdf = buildQuotationPDF(withWater, mainAfter, loads).output();
    assert.ok(pdf.includes("WATER HEATING")); assert.ok(pdf.includes("installed water-heating package"));
    assert.ok(pdf.includes("DRAFT ESTIMATE")); assert.ok(!pdf.includes("OFFICIAL QUOTATION"));
  });
  await check("A stale linked load blocks both sizing quotes and project proposal readiness", () => {
    const input = { ...base, supplyScope: "SOLAR", loadIntegration: true };
    const withWater = { ...project, waterHeating: input }, sizing = runtime.size(withWater, loads);
    assert.equal(sizing.quoteReady, false); assert.equal(computeOptionSizing(withWater, loads).quoteReady, false);
    const readiness = buildProjectReadiness(withWater, loads, [], {}, sizing);
    assert.equal(readiness.readyForProposal, false); assert.ok(readiness.criticalIssues.some(i => i.actionTab === "water-heating"));
    const applied = [...loads, ...toLegacyLoads([createWaterHeatingLoad(input)])];
    assert.equal(runtime.size(withWater, applied).waterHeating.ready, true);
  });
} finally { await runtime.close(); }
await writeFile("qa/water-heating-results.json", JSON.stringify({ generatedAt: new Date().toISOString(), scope: "Independent hand calculations and local application integration; no field validation, live cloud proof or equipment certification", passed: results.filter(r => r.status === "PASS").length, failed: results.filter(r => r.status === "FAIL").length, results }, null, 2));
console.log(`${results.length} water-heating checks; ${results.filter(r => r.status === "FAIL").length} failing.`);
process.exitCode = results.some(r => r.status === "FAIL") ? 1 : 0;

import assert from "node:assert/strict";
import { solarDayShape, scenarioLoadProfile, solveFlowStep, simulateEnergyDay, mergeEnergyScenarioLoads } from "../src/utils/energyFlow.js";
import { createLoadItem, validateLoadItemsV2 } from "../src/utils/loadEngine.js";
import { isTabAllowedForRole } from "../src/platform/accessControl.js";
import { isTabAllowedInView, VALID_TABS } from "../src/utils/navigation.js";

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log(`PASS: ${name}`); };
const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
const base = { topology: "HYBRID", gridAvailable: true, islandCapable: false, exportAllowed: false, pvAcKw: 0,
  backupKw: 2, solarKw: 1, gridOnlyKw: 1, inverterKw: 5, batteryKwh: 10, batteryPowerKw: 3,
  socPct: 80, reservePct: 20, hours: 1, chargeEfficiency: 0.95, dischargeEfficiency: 0.95 };

check("PSH integrates to irradiation equivalent; night bins and zero resource remain zero", () => {
  for (const psh of [0, 1.7, 5, 8.2, 12]) {
    const shape = solarDayShape(psh, 75);
    near(shape.reduce((a, b) => a + b, 0), psh * 0.75);
    assert.ok(shape.every((value, h) => value >= 0 && (h >= 6 && h < 18 || value === 0)));
  }
});
check("Grid-tied outage cannot energise home even with battery or island flag", () => {
  const result = solveFlowStep({ ...base, topology: "GRID_TIED", pvAcKw: 5, gridAvailable: false, islandCapable: true });
  assert.equal(result.ready, true); near(result.servedKw, 0); near(result.dischargeKw, 0); near(result.chargeKw, 0); near(result.unservedKw, 4); near(result.curtailedKw, 5);
});
check("Hybrid outage without an assumed island arrangement disconnects generation", () => {
  const result = solveFlowStep({ ...base, gridAvailable: false, pvAcKw: 6 });
  near(result.importKw, 0); near(result.servedKw, 0); near(result.curtailedKw, 6);
});
check("Hybrid island powers only designated backup circuits", () => {
  const result = solveFlowStep({ ...base, gridAvailable: false, islandCapable: true, backupKw: 3, solarKw: 2, inverterKw: 2 });
  near(result.dischargeKw, 2); near(result.servedBackupKw, 2); near(result.servedSolarKw, 0); near(result.unservedKw, 4);
});
check("Off-grid never imports or exports and does not energise a grid-only circuit", () => {
  const result = solveFlowStep({ ...base, topology: "OFF_GRID", islandCapable: true, pvAcKw: 1, exportAllowed: true });
  near(result.importKw, 0); near(result.exportKw, 0); near(result.servedKw, 3); near(result.unservedKw, 1);
});
check("Conventional grid-tied battery capacity is not used", () => {
  const result = solveFlowStep({ ...base, topology: "GRID_TIED", pvAcKw: 8, exportAllowed: true, inverterKw: 5 });
  near(result.chargeKw, 0); near(result.dischargeKw, 0); near(result.exportKw, 2); near(result.importKw, 1); near(result.curtailedKw, 3);
});
check("No-export mode curtails surplus after filling battery headroom", () => {
  const result = solveFlowStep({ ...base, pvAcKw: 8, socPct: 100 });
  near(result.chargeKw, 0); near(result.exportKw, 0); near(result.curtailedKw, 5);
});
check("Battery reserve and elapsed time limit discharge without inventing capacity", () => {
  const result = solveFlowStep({ ...base, gridAvailable: false, islandCapable: true, socPct: 21, backupKw: 10, hours: 0.5 });
  near(result.dischargeKw, 0.19); near(result.nextSocPct, 20); near(result.batteryDeltaKwh, -0.1);
  const below = solveFlowStep({ ...base, socPct: 10 }); near(below.dischargeKw, 0); near(below.nextSocPct, 10);
});
check("Charging uses one efficiency deduction and never overfills a battery", () => {
  const result = solveFlowStep({ ...base, pvAcKw: 5, backupKw: 0, solarKw: 0, gridOnlyKw: 0, socPct: 99 });
  near(result.chargeKw, 0.1 / 0.95); near(result.nextStoredKwh, 10); near(result.batteryLossKw, result.chargeKw * 0.05);
});
check("Invalid power, time and efficiency block the scenario", () => {
  for (const patch of [{ hours: 0 }, { batteryKwh: -1 }, { pvAcKw: NaN }, { inverterKw: "" }, { socPct: 101 }, { chargeEfficiency: 1.1 }]) assert.equal(solveFlowStep({ ...base, ...patch }).ready, false);
});
check("Day/night profile conserves appliance energy and distinguishes scopes", () => {
  const items = [createLoadItem({ id: "a", ratedW: 1000, qty: 2, dayHours: 3, nightHours: 2, dutyCyclePct: 50 }), createLoadItem({ id: "b", ratedW: 500, dayHours: 2, nightHours: 0, supply_scope: "GRID_ONLY" })];
  const result = scenarioLoadProfile(items);
  assert.deepEqual(result.errors, []); near(result.hours.reduce((sum, row) => sum + row.backupKw, 0), 5); near(result.hours.reduce((sum, row) => sum + row.gridOnlyKw, 0), 1);
  near(scenarioLoadProfile(items, ["a"]).hours.reduce((sum, row) => sum + row.backupKw, 0), 0);
  assert.ok(scenarioLoadProfile([createLoadItem({ dayHours: 13 })]).errors.length);
});
check("Daily simulation sequentially carries SOC and one PSH/PR resource calculation", () => {
  const config = { ...base, psh: 5, weatherPct: 100, pvKwp: 4, pr: 0.8 };
  const result = simulateEnergyDay(config, [createLoadItem({ ratedW: 1000, dayHours: 6, nightHours: 6 })]);
  assert.equal(result.ready, true); near(result.totals.pvAcKwh, 16); near(result.totals.demandKwh, 12);
  result.rows.slice(1).forEach((row, i) => near(row.startingSocPct, result.rows[i].nextSocPct));
  const cloudy = simulateEnergyDay({ ...config, weatherPct: 50 }, []); near(cloudy.totals.pvAcKwh, 8);
  assert.equal(simulateEnergyDay({ ...config, psh: "" }, []).ready, false);
});
check("Independent conservation invariants hold across mixed topology, SOC and limit cases", () => {
  let seed = 639;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 1800; i++) {
    const input = { ...base, topology: ["HYBRID", "GRID_TIED", "OFF_GRID"][i % 3], pvAcKw: rand() * 15, backupKw: rand() * 8, solarKw: rand() * 4, gridOnlyKw: rand() * 3,
      inverterKw: rand() * 10, batteryKwh: rand() * 20, batteryPowerKw: rand() * 6, socPct: rand() * 100, reservePct: rand() * 100,
      gridAvailable: rand() > 0.5, islandCapable: rand() > 0.5, exportAllowed: rand() > 0.5, hours: 0.1 + rand() * 2 };
    const r = solveFlowStep(input);
    assert.equal(r.ready, true); near(r.balanceErrorKw, 0);
    near(r.batteryDeltaKwh, (r.chargeKw * 0.95 - r.dischargeKw / 0.95) * input.hours);
    assert.ok(r.chargeKw === 0 || r.dischargeKw === 0);
    assert.ok(r.pvToLoadKw + r.dischargeKw <= input.inverterKw + 1e-8);
    assert.ok(r.nextSocPct >= -1e-8 && r.nextSocPct <= 100 + 1e-8);
    near(r.requestedKw, r.servedKw + r.unservedKw);
    if (!r.grid) { near(r.importKw, 0); near(r.exportKw, 0); }
  }
});
check("Preparing appliances is repeatable and preserves prior engineer edits and other planners", () => {
  const added = createLoadItem({ id: "energy_flow_1", origin: "energy-flow", name: "Study lights", ratedW: 100, dayHours: 2, nightHours: 4 });
  const other = createLoadItem({ id: "water-heating", name: "Existing planner" });
  const once = mergeEnergyScenarioLoads([other], [added]); assert.equal(once.length, 2); assert.deepEqual(validateLoadItemsV2(once), []);
  const edited = once.map(row => row.id === added.id ? { ...row, ratedW: 180 } : row);
  const twice = mergeEnergyScenarioLoads(edited, [added]); assert.equal(twice.length, 2); assert.equal(twice[1].ratedW, 180); assert.deepEqual(twice[0], other);
  assert.throws(() => mergeEnergyScenarioLoads([], [{ ...added, id: "water-heating" }]));
  assert.throws(() => mergeEnergyScenarioLoads([{ ...added, origin: "another-planner" }], [added]));
});
check("Energy designer respects current engineering workspace access", () => {
  assert.equal(VALID_TABS.has("energy-flow"), true);
  for (const role of ["manager", "engineer"]) assert.equal(isTabAllowedForRole("energy-flow", role), true);
  for (const role of ["sales", "technician", "client", "bank"]) assert.equal(isTabAllowedForRole("energy-flow", role), false);
  for (const preview of ["technician", "client", "bank"]) assert.equal(isTabAllowedInView("energy-flow", preview), false);
});
console.log(`PASS: ${checks} grouped energy-flow checks, including 1,800 conservation cases.`);

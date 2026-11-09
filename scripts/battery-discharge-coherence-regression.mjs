/**
 * battery-discharge-coherence-regression.mjs — A2: the auto-sized default design
 * must not block itself on the BMS discharge limit (inverter peak battery draw
 * must fit the bank it was sized with). Runs the real App.jsx sizing hook.
 * Run: node scripts/battery-discharge-coherence-regression.mjs
 */
import assert from "node:assert/strict";
import { openSizingAuditRuntime } from "./lib/sizingAuditRuntime.mjs";

const runtime = await openSizingAuditRuntime();
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); console.log("PASS: " + name); pass++; } catch (e) { console.log("FAIL: " + name + "\n      " + e.message); fail++; } };

const project = (over = {}) => ({ ...runtime.defaults, systemType: "Solar PV – Hybrid", batteryChemistry: "LFP", ...over });
// A surge-heavy, low-energy load: a big pump drives a large inverter while the
// backup energy need is small — the classic case that used to leave a single
// small battery unable to feed the inverter's peak draw.
const surgeHeavyLoads = [
  { qty: 1, watts: 2200, dayHours: 2, nightHours: 0, surge: 3.5, critical: false },
  { qty: 8, watts: 10, dayHours: 5, nightHours: 5, surge: 1, critical: true },
];
const lightLoads = [
  { qty: 6, watts: 10, dayHours: 4, nightHours: 5, surge: 1, critical: true },
  { qty: 1, watts: 80, dayHours: 6, nightHours: 2, surge: 1, critical: true },
];

try {
  t("surge-heavy auto design is self-consistent: inverter peak draw ≤ bank BMS discharge", () => {
    const s = runtime.size(project(), surgeHeavyLoads);
    assert.ok(Number.isFinite(s.batteryInputA) && Number.isFinite(s.bmsMaxDischargeA), "metrics present");
    assert.ok(s.batteryInputA <= s.bmsMaxDischargeA + 1e-6,
      `inverter peak ${s.batteryInputA.toFixed(1)}A must fit bank BMS ${s.bmsMaxDischargeA.toFixed(1)}A`);
  });

  t("surge-heavy design bumps battery modules above a single module (A2 actually engaged)", () => {
    const s = runtime.size(project(), surgeHeavyLoads);
    assert.ok(s.batteryModules >= 2, `expected the bank to grow for discharge; got ${s.batteryModules} module(s)`);
  });

  t("light load design stays coherent and is not over-bumped", () => {
    const s = runtime.size(project(), lightLoads);
    assert.ok(s.batteryInputA <= s.bmsMaxDischargeA + 1e-6, "light design also within BMS limit");
    assert.ok(s.batteryModules >= 1 && s.batteryModules <= 3, `reasonable module count; got ${s.batteryModules}`);
  });

  t("coherence holds across chemistries (NMC, VRLA)", () => {
    for (const chem of ["NMC", "VRLA"]) {
      const s = runtime.size(project({ batteryChemistry: chem }), surgeHeavyLoads);
      assert.ok(s.batteryInputA <= s.bmsMaxDischargeA + 1e-6, `${chem}: ${s.batteryInputA.toFixed(1)}A ≤ ${s.bmsMaxDischargeA.toFixed(1)}A`);
    }
  });
} finally {
  await runtime.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

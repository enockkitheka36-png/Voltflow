/**
 * payback-scenarios-regression.mjs — indicative payback scenarios.
 * Run: node scripts/payback-scenarios-regression.mjs
 */
import assert from "node:assert/strict";
import { paybackModel, computePaybackScenarios, PAYBACK_SCENARIOS } from "../src/utils/paybackScenarios.js";

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); console.log("PASS: " + name); pass++; } catch (e) { console.log("FAIL: " + name + "\n      " + e.message); fail++; } };

// A representative residential design: KES 600k, ~KES 60k/yr savings, 1% O&M, 8% escalation.
const base = { investment: 600000, annualSavings: 60000, annualOM: 6000, escalation: 0.08, inflation: 0.06 };

t("escalation-aware payback is shorter than naive simple payback", () => {
  const simple = 600000 / (60000 - 6000); // ~11.1 yrs, no escalation
  const m = paybackModel(base);
  assert.ok(m.years > 0 && m.years < simple, `escalated ${m.years?.toFixed(2)} should be < simple ${simple.toFixed(1)}`);
});

t("zero escalation reproduces simple payback", () => {
  const m = paybackModel({ ...base, escalation: 0, inflation: 0, annualOM: 0 });
  assert.ok(Math.abs(m.years - 600000 / 60000) < 0.02, `got ${m.years}`);
});

t("scenarios are ordered: optimistic ≤ base ≤ conservative payback", () => {
  const { rows } = computePaybackScenarios(base);
  const by = Object.fromEntries(rows.map((r) => [r.key, r.years]));
  assert.ok(by.optimistic <= by.base + 1e-9, `opt ${by.optimistic} ≤ base ${by.base}`);
  assert.ok(by.base <= by.conservative + 1e-9, `base ${by.base} ≤ cons ${by.conservative}`);
});

t("band spans the scenario range and base sits inside it", () => {
  const { bandLow, bandHigh, base: b } = computePaybackScenarios(base);
  assert.ok(bandLow <= b.years + 1e-9 && b.years <= bandHigh + 1e-9, `base ${b.years} in [${bandLow},${bandHigh}]`);
  assert.ok(bandLow < bandHigh, "band has width");
});

t("lifetime net benefit is positive for a viable design and grows in optimistic", () => {
  const { rows } = computePaybackScenarios(base);
  const b = rows.find((r) => r.key === "base"), o = rows.find((r) => r.key === "optimistic");
  assert.ok(b.lifetimeNet > 0, "base lifetime net positive");
  assert.ok(o.lifetimeNet > b.lifetimeNet, "optimistic lifetime net > base");
});

t("a dominant sensitivity lever is identified", () => {
  const { dominantLever } = computePaybackScenarios(base);
  assert.ok(["system cost", "self-consumption", "tariff escalation"].includes(dominantLever), `got ${dominantLever}`);
});

t("non-viable design (no savings) returns null years, not a crash", () => {
  const m = paybackModel({ investment: 600000, annualSavings: 0 });
  assert.strictEqual(m.years, null);
  const { bandLow, base: b } = computePaybackScenarios({ investment: 600000, annualSavings: 0 });
  assert.strictEqual(b.years, null); assert.strictEqual(bandLow, null);
});

t("exactly three named scenarios, base in the middle", () => {
  assert.strictEqual(PAYBACK_SCENARIOS.length, 3);
  assert.strictEqual(PAYBACK_SCENARIOS[1].key, "base");
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

/**
 * bill-estimate-regression.mjs — A1: "KPLC bill estimate" seeds a usable load profile.
 * Run: node scripts/bill-estimate-regression.mjs
 */
import assert from "node:assert";
import { estimateEnergyFromBill, estimateLoadsFromBill, DEFAULT_ENERGY_SHARE } from "../src/utils/billEstimate.js";

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); console.log("PASS: " + name); pass++; } catch (e) { console.log("FAIL: " + name + "\n      " + e.message); fail++; } };

const dailyKwhOf = (loads) =>
  loads.reduce((sum, l) => sum + (l.ratedW * (l.dayHours + l.nightHours) * l.qty) / 1000, 0);

t("energy basis: KES 9000 @ 22/kWh, 80% energy share → ~327 kWh/mo, ~10.9 kWh/day", () => {
  const e = estimateEnergyFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 22 });
  assert.ok(e.ready);
  const expectedMonth = (9000 * DEFAULT_ENERGY_SHARE) / 22; // 327.27
  assert.ok(Math.abs(e.impliedKwhMonth - expectedMonth) < 0.01, `month ${e.impliedKwhMonth}`);
  assert.ok(Math.abs(e.impliedKwhDay - expectedMonth / 30) < 0.01, `day ${e.impliedKwhDay}`);
});

t("seeds exactly two badged, committed-ready load rows", () => {
  const r = estimateLoadsFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 22, siteType: "Residential" });
  assert.ok(r.ready);
  assert.strictEqual(r.loads.length, 2);
  assert.ok(r.loads.every((l) => l.estimatedFromBill === true), "rows flagged estimatedFromBill");
  assert.ok(r.loads.every((l) => /estimated from a kes/i.test(l.notes)), "rows carry an estimate note");
  assert.ok(r.loads.some((l) => l.dayHours > 0 && l.nightHours === 0), "has a daytime row");
  assert.ok(r.loads.some((l) => l.nightHours > 0 && l.dayHours === 0), "has an evening/night row");
});

t("combined daily energy of seeded loads ≈ bill-implied kWh/day", () => {
  const r = estimateLoadsFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 22, siteType: "Residential" });
  assert.ok(Math.abs(dailyKwhOf(r.loads) - r.impliedKwhDay) < 0.05, `got ${dailyKwhOf(r.loads)} vs ${r.impliedKwhDay}`);
});

t("residential leans evening/night; commercial leans daytime", () => {
  const res = estimateLoadsFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 22, siteType: "Residential" });
  const com = estimateLoadsFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 22, siteType: "Commercial" });
  const nightKwh = (loads) => loads.filter((l) => l.nightHours > 0).reduce((s, l) => s + l.ratedW * l.nightHours / 1000, 0);
  assert.ok(res.dayShare < 0.5, "residential day share < 50%");
  assert.ok(com.dayShare > 0.5, "commercial day share > 50%");
  assert.ok(nightKwh(res.loads) > nightKwh(com.loads), "home has more evening/night energy than commercial");
});

t("insufficient inputs fall back to no loads (blank table)", () => {
  assert.strictEqual(estimateLoadsFromBill({ monthlyBillKes: 0, tariffKesPerKwh: 22 }).ready, false);
  assert.strictEqual(estimateLoadsFromBill({ monthlyBillKes: 9000, tariffKesPerKwh: 0 }).ready, false);
  assert.strictEqual(estimateLoadsFromBill({}).loads.length, 0);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

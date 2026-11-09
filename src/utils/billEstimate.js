/**
 * billEstimate.js — Voltflow
 *
 * Turns a "KPLC bill estimate" load source into a usable STARTING load profile so
 * the dashboard is no longer stranded on "Pending load inventory". The output is
 * an explicit, clearly-badged ESTIMATE the user must replace with itemised
 * appliances before quoting — it is not a measured or reconciled load inventory.
 *
 * Method (documented, conservative):
 *   energy charge ≈ monthly bill × energyShare   (the rest is fixed charge,
 *                                                  levies and VAT)
 *   bill-implied kWh/month = energy charge ÷ tariff
 *   kWh/day = kWh/month ÷ billing days
 * The daily energy is split into a daytime and an evening/night block (homes lean
 * evening/night) so battery sizing has a realistic shape. Pure functions — no
 * React, no DOM.
 */
import { createLoadItem } from "./loadEngine.js";

export const BILL_ESTIMATE_METHOD = "VF-BILL-ESTIMATE-1";

// Share of a typical KPLC domestic bill that is the energy charge (remainder is
// fixed charge + levies + VAT). Conservative, documented; the user confirms real
// loads before quoting.
export const DEFAULT_ENERGY_SHARE = 0.80;
const DAY_HOURS = 12;
const NIGHT_HOURS = 6;
const RESIDENTIAL_DAY_SHARE = 0.45; // homes consume more in the evening/night
const COMMERCIAL_DAY_SHARE = 0.80;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

export function estimateEnergyFromBill({ monthlyBillKes, tariffKesPerKwh, energyShare = DEFAULT_ENERGY_SHARE, billingDays = 30 } = {}) {
  const bill = num(monthlyBillKes);
  const tariff = num(tariffKesPerKwh);
  const days = Math.max(1, num(billingDays) || 30);
  if (!(bill > 0) || !(tariff > 0)) return { ready: false, impliedKwhMonth: 0, impliedKwhDay: 0 };
  const share = Math.min(1, Math.max(0.1, num(energyShare) || DEFAULT_ENERGY_SHARE));
  const impliedKwhMonth = (bill * share) / tariff;
  return { ready: true, impliedKwhMonth, impliedKwhDay: impliedKwhMonth / days, energyShare: share, tariffKesPerKwh: tariff, billingDays: days };
}

function dayShareFor(siteType) {
  const s = String(siteType || "").toLowerCase();
  if (["commercial", "industrial", "office", "school", "workshop", "warehouse", "cold"].some((k) => s.includes(k))) return COMMERCIAL_DAY_SHARE;
  return RESIDENTIAL_DAY_SHARE;
}

/**
 * estimateLoadsFromBill → { ready, loads, impliedKwhDay, ... }
 * `loads` are two badged, estimated load rows whose combined daily energy ≈ the
 * bill-implied kWh/day. Returns ready:false (and no loads) when inputs are
 * insufficient, so the caller can fall back to a blank load table.
 */
export function estimateLoadsFromBill({ monthlyBillKes, tariffKesPerKwh, siteType = "Residential", billingDays = 30 } = {}) {
  const energy = estimateEnergyFromBill({ monthlyBillKes, tariffKesPerKwh, billingDays });
  if (!energy.ready || !(energy.impliedKwhDay > 0)) return { ready: false, loads: [], ...energy };
  const dayFrac = dayShareFor(siteType);
  const dayWh = energy.impliedKwhDay * dayFrac * 1000;
  const nightWh = energy.impliedKwhDay * (1 - dayFrac) * 1000;
  const note = `Estimated from a KES ${Math.round(num(monthlyBillKes)).toLocaleString()} monthly bill at ~${tariffKesPerKwh} KES/kWh (≈${Math.round(energy.energyShare * 100)}% energy charge). Replace with itemised appliances before quoting.`;
  const loads = [
    createLoadItem({ name: "Estimated daytime load (from bill)", category: "Other", qty: 1, ratedW: Math.max(1, Math.round(dayWh / DAY_HOURS)), dayHours: DAY_HOURS, nightHours: 0, powerFactor: 0.95, estimatedFromBill: true, notes: note }),
    createLoadItem({ name: "Estimated evening/night load (from bill)", category: "Other", qty: 1, ratedW: Math.max(1, Math.round(nightWh / NIGHT_HOURS)), dayHours: 0, nightHours: NIGHT_HOURS, powerFactor: 0.95, estimatedFromBill: true, notes: note }),
  ];
  return { ready: true, loads, method: BILL_ESTIMATE_METHOD, ...energy, dayShare: dayFrac };
}

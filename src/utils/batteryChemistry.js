/**
 * batteryChemistry.js — shared battery chemistry reference.
 *
 * Extracted from App.jsx so the dashboard sizing (App.jsx) and the canonical
 * design-revision sizing (designRevision.js) use ONE source of truth for the
 * charge/discharge C-rates, DoD, efficiency and BMS indicative settings. Values
 * are unchanged from the original inline definition. Pure data — no logic.
 */
export const batteryChemistries = {
  LFP: { label: "LFP / LiFePO4", dod: 0.87, efficiency: 0.94, cycleLife: 6000, replacementYear: 14, chargeC: 0.5, dischargeC: 1.0, bms: { ovp: "3.65V/cell", uvp: "2.50V/cell", chargeOtp: "45°C", dischargeOtp: "60°C", chargeUtp: "0°C" } },
  NMC: { label: "NMC Lithium", dod: 0.8, efficiency: 0.92, cycleLife: 4000, replacementYear: 10, chargeC: 0.5, dischargeC: 1.0, bms: { ovp: "4.20V/cell", uvp: "2.80V/cell", chargeOtp: "45°C", dischargeOtp: "60°C", chargeUtp: "0°C" } },
  VRLA: { label: "Lead-acid VRLA", dod: 0.5, efficiency: 0.82, cycleLife: 1200, replacementYear: 5, chargeC: 0.2, dischargeC: 0.3, bms: { ovp: "2.40V/cell charge limit", uvp: "1.85V/cell low cut", chargeOtp: "40°C", dischargeOtp: "50°C", chargeUtp: "5°C" } },
  FLOODED: { label: "Lead-acid Flooded", dod: 0.4, efficiency: 0.78, cycleLife: 900, replacementYear: 4, chargeC: 0.15, dischargeC: 0.25, bms: { ovp: "2.45V/cell charge limit", uvp: "1.80V/cell low cut", chargeOtp: "40°C", dischargeOtp: "50°C", chargeUtp: "5°C" } },
};

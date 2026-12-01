// Teaching scenarios at one AC-equivalent bus. Not a wiring or annual-yield model.
import { normalizeSupplyScope } from "./loadEngine.js";

export const ENERGY_FLOW_VERSION = "1.0.0";
export const FLOW_TOPOLOGIES = { HYBRID: "Hybrid", OFF_GRID: "Off-grid", GRID_TIED: "Grid-tied" };
const n = (value, fallback = 0) => value !== "" && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function projectFlowTopology(type) {
  if (type === "Off-grid") return "OFF_GRID";
  if (/grid.?tied/i.test(type || "")) return "GRID_TIED";
  return "HYBRID";
}

// Integral of each one-hour bin of a 06:00–18:00 sine, normalised to PSH.
// PSH is an irradiation equivalent (kWh/m²/day), not hours at rated PV power.
export function solarDayShape(psh = 0, weatherPct = 100) {
  const p = clamp(n(psh), 0, 12), weather = clamp(n(weatherPct), 0, 100) / 100;
  return Array.from({ length: 24 }, (_, h) => h < 6 || h >= 18 ? 0
    : p * weather * (Math.cos((h - 6) * Math.PI / 12) - Math.cos((h - 5) * Math.PI / 12)) / 2);
}

export function scenarioLoadProfile(items = [], disabledIds = []) {
  const disabled = new Set(disabledIds), errors = [];
  const hours = Array.from({ length: 24 }, () => ({ backupKw: 0, solarKw: 0, gridOnlyKw: 0 }));
  for (const item of items) {
    const scope = normalizeSupplyScope(item);
    if (scope === "EXCLUDED" || disabled.has(item.id)) continue;
    const watts = n(item.ratedW, NaN), qty = n(item.qty, NaN);
    const day = n(item.dayHours, NaN), night = n(item.nightHours, NaN);
    const duty = n(item.dutyCyclePct, 100) / 100;
    if (![watts, qty, day, night, duty].every(Number.isFinite) || watts < 0 || qty < 0 || day < 0 || night < 0 || day > 12 || night > 12 || duty < 0 || duty > 1) {
      errors.push(`${item.name || "Load"}: this teaching profile needs valid watts, quantity and 0–12 hours in each day/night window.`);
      continue;
    }
    const key = scope === "BACKUP" ? "backupKw" : scope === "GRID_ONLY" ? "gridOnlyKw" : "solarKw";
    hours.forEach((row, h) => { row[key] += watts * qty / 1000 * duty * (h >= 6 && h < 18 ? day : night) / 12; });
  }
  return { hours, errors };
}

export function solveFlowStep(input = {}) {
  const errors = [];
  const topology = Object.hasOwn(FLOW_TOPOLOGIES, input.topology) ? input.topology : "HYBRID";
  for (const key of ["pvAcKw", "backupKw", "solarKw", "gridOnlyKw", "inverterKw", "batteryKwh", "batteryPowerKw", "socPct", "reservePct", "hours"]) {
    if (!Number.isFinite(Number(input[key])) || input[key] === "" || input[key] == null) errors.push(`Missing or invalid ${key}.`);
  }
  const positive = ["pvAcKw", "backupKw", "solarKw", "gridOnlyKw", "inverterKw", "batteryKwh", "batteryPowerKw"];
  if (positive.some(k => n(input[k]) < 0) || n(input.hours) <= 0 || n(input.hours) > 24 || n(input.socPct) < 0 || n(input.socPct) > 100 || n(input.reservePct) < 0 || n(input.reservePct) > 100) errors.push("Power, energy, time or SOC is outside the scenario range.");
  const etaC = n(input.chargeEfficiency, 0.95), etaD = n(input.dischargeEfficiency, 0.95);
  if (!(etaC > 0 && etaC <= 1 && etaD > 0 && etaD <= 1)) errors.push("Battery efficiencies must be greater than zero and at most one.");
  if (errors.length) return { ready: false, errors };
  const dt = Number(input.hours), inv = Number(input.inverterKw);
  const grid = topology !== "OFF_GRID" && input.gridAvailable === true;
  const island = topology !== "GRID_TIED" && input.islandCapable === true;
  const energised = grid || island;
  const capacity = topology === "GRID_TIED" ? 0 : Number(input.batteryKwh);
  const stored = capacity * Number(input.socPct) / 100;
  const reserve = capacity * Number(input.reservePct) / 100;
  const batteryLimit = topology === "GRID_TIED" ? 0 : Number(input.batteryPowerKw);
  const pvAvailableKw = Number(input.pvAcKw);
  const pvOnlineKw = energised ? Math.min(pvAvailableKw, inv) : 0;
  const wantedBackup = Number(input.backupKw), wantedSolar = Number(input.solarKw), gridOnly = Number(input.gridOnlyKw);
  // During island operation, only designated backup circuits are energised.
  const eligible = wantedBackup + (grid || topology === "OFF_GRID" ? wantedSolar : 0);
  const pvToLoadKw = Math.min(pvOnlineKw, eligible);
  const shortfall = eligible - pvToLoadKw;
  const dischargeKw = energised && capacity > 0 ? Math.max(0, Math.min(shortfall, batteryLimit, inv - pvToLoadKw, (stored - reserve) * etaD / dt)) : 0;
  const servedLocal = pvToLoadKw + dischargeKw;
  const servedBackupKw = Math.min(wantedBackup, servedLocal + (grid ? shortfall - dischargeKw : 0));
  const servedSolarKw = grid ? wantedSolar : topology === "OFF_GRID" ? Math.min(wantedSolar, Math.max(0, servedLocal - servedBackupKw)) : 0;
  const importKw = grid ? Math.max(0, wantedBackup + wantedSolar - servedLocal) + gridOnly : 0;
  const surplus = pvOnlineKw - pvToLoadKw;
  const chargeKw = energised && capacity > 0 && dischargeKw < 1e-10 ? Math.max(0, Math.min(surplus, batteryLimit, (capacity - stored) / (etaC * dt))) : 0;
  const exportKw = grid && input.exportAllowed === true ? Math.max(0, surplus - chargeKw) : 0;
  const curtailedKw = Math.max(0, pvAvailableKw - pvToLoadKw - chargeKw - exportKw);
  const servedKw = servedBackupKw + servedSolarKw + (grid ? gridOnly : 0);
  const unservedKw = Math.max(0, wantedBackup + wantedSolar + gridOnly - servedKw);
  const batteryLossKw = chargeKw * (1 - etaC) + dischargeKw * (1 / etaD - 1);
  const nextStored = clamp(stored + chargeKw * etaC * dt - dischargeKw / etaD * dt, 0, capacity);
  return { ready: true, errors: [], topology, grid, energised, pvAvailableKw, pvOnlineKw, pvToLoadKw, chargeKw, dischargeKw,
    importKw, exportKw, curtailedKw, servedKw, servedBackupKw, servedSolarKw, unservedKw,
    requestedKw: wantedBackup + wantedSolar + gridOnly, batteryLossKw, nextStoredKwh: nextStored,
    nextSocPct: capacity > 0 ? nextStored / capacity * 100 : 0,
    balanceErrorKw: pvAvailableKw + importKw + dischargeKw - servedKw - chargeKw - exportKw - curtailedKw,
    batteryDeltaKwh: nextStored - stored,
  };
}

export function simulateEnergyDay(config, items, disabledIds = []) {
  const profile = scenarioLoadProfile(items, disabledIds);
  const errors = [...profile.errors];
  if (!Object.hasOwn(FLOW_TOPOLOGIES, config.topology)) errors.push("Choose a supported system topology.");
  for (const [key, min, max] of [["psh", 0, 12], ["weatherPct", 0, 100], ["pvKwp", 0, 1000000], ["pr", 0.01, 1]]) {
    if (config[key] === "" || config[key] == null || !Number.isFinite(Number(config[key])) || Number(config[key]) < min || Number(config[key]) > max) errors.push(`Review ${key} before running the scenario.`);
  }
  if (errors.length) return { ready: false, errors, rows: [] };
  const sun = solarDayShape(config.psh, config.weatherPct);
  let soc = n(config.socPct, 80);
  const rows = [];
  for (let hour = 0; hour < 24; hour++) {
    const row = solveFlowStep({ ...config, ...profile.hours[hour], socPct: soc, pvAcKw: Number(config.pvKwp) * sun[hour] * Number(config.pr), hours: 1 });
    if (!row.ready) return { ready: false, errors: row.errors, rows: [] };
    rows.push({ ...row, hour, startingSocPct: soc, irradiation: sun[hour] });
    soc = row.nextSocPct;
  }
  const total = key => rows.reduce((sum, row) => sum + row[key], 0);
  return { ready: true, errors: [], rows, totals: { pvAcKwh: total("pvAvailableKw"), importKwh: total("importKw"), exportKwh: total("exportKw"),
    servedKwh: total("servedKw"), demandKwh: total("requestedKw"), unservedKwh: total("unservedKw"), curtailedKwh: total("curtailedKw"),
    batteryLossKwh: total("batteryLossKw"), endingSocPct: soc } };
}

export function mergeEnergyScenarioLoads(draft = [], additions = []) {
  if (!Array.isArray(additions) || additions.some(item => !String(item.id || "").startsWith("energy_flow_") || item.origin !== "energy-flow")) throw new Error("Only this designer's added appliance rows can be prepared.");
  if (new Set(additions.map(item => item.id)).size !== additions.length) throw new Error("Duplicate scenario load identity.");
  const ids = new Set(draft.map(item => item.id));
  const next = [...draft];
  for (const item of additions) {
    if (ids.has(item.id)) {
      const existing = draft.find(row => row.id === item.id);
      if (existing.origin !== "energy-flow") throw new Error("A scenario row cannot replace another planner's load.");
      // Preserve any engineer edits already made in Load Assessment.
      continue;
    }
    next.push({ ...item }); ids.add(item.id);
  }
  return next;
}

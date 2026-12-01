import { createLoadItem } from "./loadEngine.js";

export const WATER_HEATING_VERSION = "water-heating-1.0";
export const WATER_HEATING_LOAD_ID = "water-heating-planner";
export const WATER_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const WATER_METHODS = Object.freeze({ HEAT_PUMP: "Heat pump", SOLAR_THERMAL: "Solar thermal + electric backup", SOLAR_HEAT_PUMP: "Solar thermal + heat pump" });
export const WATER_HEATING_SOURCES = [
  { title: "EMSD: solar water-heating calculation basis", url: "https://re.emsd.gov.hk/english/solar/solar_wh/solar_wh_ac.html" },
  { title: "ENERGY STAR: heat-pump water-heater technical guide", url: "https://www.energystar.gov/sites/default/files/2024-07/ENERGY%20STAR%20Heat%20Pump%20Water%20Heater%20Technical%20Guide%20508C.pdf" },
];
// Water density is approximated as 1 kg/L; cp = 4.186 kJ/(kg K).
export const WATER_KWH_PER_LITRE_K = 4.186 / 3600;
const numeric = v => (typeof v === "number" || typeof v === "string") && String(v).trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
const text = v => typeof v === "string" ? v.slice(0, 1000) : "";
export function createDefaultWaterHeating() {
  return {
    enabled: false, method: "HEAT_PUMP", dailyLitres: "", inletC: 20, deliveryC: 45, storageC: 60,
    peakLitres: "", peakHours: 1, tankLitres: "", usableStoragePct: 80, lossPct: 15, recoveryHours: 8,
    cop: "", ambientC: "", heatPumpThermalKw: "", heatPumpMaxInputKw: "", surgeMultiplier: "", powerFactor: 0.95,
    performanceReference: "", backupKw: "", backupEfficiencyPct: 100,
    collectorAreaM2: "", collectorEfficiencyPct: "", targetSolarPct: 70, solarDesignMonth: "LOWEST_SUN", monthlyIrradiation: Array(12).fill(""), solarReference: "",
    auxiliaryW: 0, auxiliaryHours: 0, auxiliarySurgeMultiplier: 1, operatingDays: 365, tariffKes: "", baselineEfficiencyPct: 100,
    sizingBasis: "WORST_MONTH", daytimePct: 100, supplyScope: "GRID_ONLY", loadIntegration: false,
    includeInQuote: false, costs: { HEAT_PUMP: "", SOLAR_THERMAL: "", SOLAR_HEAT_PUMP: "" }, quoteTaxCode: "", quoteReference: "",
  };
}
export function normalizeWaterHeating(value) {
  const defaults = createDefaultWaterHeating();
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const out = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key,
    ["monthlyIrradiation", "costs"].includes(key) ? fallback : typeof fallback === "boolean" ? source[key] === true
      : typeof source[key] === "number" || typeof source[key] === "string" ? source[key] : fallback]));
  const scalar = v => typeof v === "string" ? v.slice(0, 40) : typeof v === "number" && Number.isFinite(v) ? v : "";
  out.monthlyIrradiation = Array.from({ length: 12 }, (_, i) => scalar(Array.isArray(source.monthlyIrradiation) ? source.monthlyIrradiation[i] : ""));
  out.costs = Object.fromEntries(Object.keys(WATER_METHODS).map(key => [key, scalar(source.costs?.[key])]));
  for (const key of ["performanceReference", "solarReference", "quoteReference"]) out[key] = text(source[key]);
  return out;
}
function range(errors, input, key, label, low, high, exclusiveLow = false) {
  const n = numeric(input[key]);
  if (n === null || (exclusiveLow ? n <= low : n < low) || n > high) errors.push(`${label}: enter ${exclusiveLow ? "more than " : "at least "}${low} and at most ${high}.`);
  return n;
}
function group(input, specs) {
  const errors = [], values = {};
  for (const [key, label, min, max, exclusive] of specs) values[key] = range(errors, input, key, label, min, max, exclusive);
  return { errors, values };
}
export function calculateWaterHeating(raw = {}) {
  const input = normalizeWaterHeating(raw);
  const common = group(input, [
    ["dailyLitres", "Daily delivered water (L)", 0, 1000000, true], ["inletC", "Incoming water temperature (°C)", 0, 60],
    ["deliveryC", "Delivery temperature (°C)", 5, 80], ["storageC", "Storage temperature (°C)", 5, 90],
    ["peakLitres", "Peak delivered water (L)", 0, 1000000, true], ["peakHours", "Peak draw duration (h)", 0, 24, true],
    ["tankLitres", "Selected tank (L)", 0, 1000000, true], ["usableStoragePct", "Usable tank fraction (%)", 0, 100, true],
    ["lossPct", "Tank and distribution heat uplift (%)", 0, 100], ["recoveryHours", "Available recovery time (h/day)", 0, 24, true],
    ["operatingDays", "Operating days/year", 1, 365], ["baselineEfficiencyPct", "Existing electric heater efficiency (%)", 0, 100, true],
    ["auxiliaryW", "Circulation/control power (W)", 0, 100000], ["auxiliaryHours", "Auxiliary operating hours/day", 0, 24],
    ["auxiliarySurgeMultiplier", "Auxiliary starting multiplier", 1, 10], ["powerFactor", "Combined electrical power factor", 0, 1, true],
    ["daytimePct", "Daytime electrical energy (%)", 0, 100],
  ]);
  const v = common.values, errors = [...common.errors], warnings = [];
  if (v.deliveryC <= v.inletC) errors.push("Delivery temperature must exceed incoming water temperature.");
  if (v.storageC < v.deliveryC) errors.push("Storage temperature must be at least the delivery temperature.");
  if (v.peakLitres > v.dailyLitres) errors.push("Peak draw cannot exceed the whole day's delivered water.");
  if (!Object.hasOwn(WATER_METHODS, input.method)) errors.push("Choose a supported water-heating system.");
  if (!["GRID_ONLY", "SOLAR", "BACKUP"].includes(input.supplyScope)) errors.push("Choose grid, solar offset or backup supply.");
  if (!["WORST_MONTH", "ANNUAL_AVERAGE", "NO_SUN"].includes(input.sizingBasis)) errors.push("Choose a load-sizing basis.");
  if (input.supplyScope === "BACKUP" && input.sizingBasis !== "NO_SUN") errors.push("Backup sizing requires the no-sun electrical demand basis, rather than a monthly solar average.");
  if (input.supplyScope === "SOLAR" && v.daytimePct !== 100) errors.push("Direct solar offset requires 100% daytime operation; choose grid or backup for night operation.");
  if (errors.length) return { enabled: input.enabled, ready: false, errors, warnings, input, demand: null, scenarios: [], selected: null, version: WATER_HEATING_VERSION };
  const usefulKwh = v.dailyLitres * WATER_KWH_PER_LITRE_K * (v.deliveryC - v.inletC);
  const heatKwh = usefulKwh * (1 + v.lossPct / 100);
  const peakKwh = v.peakLitres * WATER_KWH_PER_LITRE_K * (v.deliveryC - v.inletC);
  const storedKwh = v.tankLitres * WATER_KWH_PER_LITRE_K * (v.storageC - v.inletC) * v.usableStoragePct / 100;
  const requiredThermalKw = Math.max(heatKwh / v.recoveryHours, Math.max(0, peakKwh - storedKwh) / v.peakHours);
  const demand = { usefulKwh, heatKwh, peakKwh, storedKwh, requiredThermalKw,
    minimumTankWithoutRecoveryLitres: v.peakLitres * (v.deliveryC - v.inletC) / (v.storageC - v.inletC) / (v.usableStoragePct / 100),
    hotTankDrawLitres: v.dailyLitres * (v.deliveryC - v.inletC) / (v.storageC - v.inletC) };
  const hp = group(input, [["cop", "Site-condition COP", 1, 8], ["ambientC", "Heat-pump ambient temperature (°C)", -20, 55],
    ["heatPumpThermalKw", "Heat-pump thermal output (kW)", 0, 10000, true], ["heatPumpMaxInputKw", "Maximum heat-pump input (kW)", 0, 10000, true],
    ["surgeMultiplier", "Electrical starting multiplier", 1, 10]]);
  if (!hp.errors.length && hp.values.heatPumpMaxInputKw + 1e-9 < hp.values.heatPumpThermalKw / hp.values.cop) hp.errors.push("Maximum electrical input is below thermal output divided by COP. Check the same test conditions and include any resistance booster.");
  const solar = group(input, [["collectorAreaM2", "Installed collector aperture area (m²)", 0, 10000, true], ["collectorEfficiencyPct", "Collector-loop efficiency (%)", 0, 100, true], ["targetSolarPct", "Design-month solar contribution (%)", 0, 100, true]]);
  const irradiation = input.monthlyIrradiation.map(numeric);
  if (irradiation.some(h => h === null || h < 0 || h > 15)) solar.errors.push("Enter all 12 monthly mean daily irradiation values, 0–15 kWh/m²/day, on the collector plane.");
  const solarMonthValid = input.solarDesignMonth === "LOWEST_SUN" || /^(?:[0-9]|1[01])$/.test(String(input.solarDesignMonth));
  if (!solarMonthValid) solar.errors.push("Choose a valid solar design month.");
  let solarSizing = null;
  if (solarMonthValid && irradiation.every(h => h !== null && h >= 0 && h <= 15) && solar.values.collectorEfficiencyPct > 0 && solar.values.collectorEfficiencyPct <= 100 && solar.values.targetSolarPct > 0 && solar.values.targetSolarPct <= 100) {
    const i = input.solarDesignMonth === "LOWEST_SUN" ? irradiation.indexOf(Math.min(...irradiation)) : Number(input.solarDesignMonth);
    solarSizing = { designMonth: WATER_MONTHS[i], irradiation: irradiation[i], targetSolarPct: solar.values.targetSolarPct,
      targetAreaM2: irradiation[i] > 0 ? heatKwh * solar.values.targetSolarPct / 100 / (irradiation[i] * solar.values.collectorEfficiencyPct / 100) : null };
  }
  const backup = group(input, [["backupKw", "Electric backup rating (kW)", 0, 10000, true], ["backupEfficiencyPct", "Backup heater efficiency (%)", 0, 100, true]]);
  const auxDaily = v.auxiliaryW * v.auxiliaryHours / 1000;
  const tariff = numeric(input.tariffKes);
  if (tariff !== null && (tariff < 0 || tariff > 10000)) errors.push("Electricity price must be from 0 to 10,000 KES/kWh.");
  const baselineAnnualKwh = heatKwh / (v.baselineEfficiencyPct / 100) * v.operatingDays;
  const baseline = { id: "BASELINE", label: "Existing electric resistance", annualKwh: baselineAnnualKwh, annualCostKes: tariff === null ? null : baselineAnnualKwh * tariff };
  const scenarios = Object.entries(WATER_METHODS).map(([method, label]) => {
    const usesSolar = method !== "HEAT_PUMP", usesHp = method !== "SOLAR_THERMAL";
    const caseErrors = [...(usesSolar ? solar.errors : []), ...(usesHp ? hp.errors : backup.errors)];
    if (caseErrors.length) return { id: method, label, ready: false, errors: caseErrors };
    const thermalKw = usesHp ? hp.values.heatPumpThermalKw : backup.values.backupKw * backup.values.backupEfficiencyPct / 100;
    const electricKw = (usesHp ? hp.values.heatPumpMaxInputKw : backup.values.backupKw) + v.auxiliaryW / 1000;
    const conversion = usesHp ? hp.values.cop : backup.values.backupEfficiencyPct / 100;
    if (thermalKw + 1e-9 < requiredThermalKw) caseErrors.push(`Available heat output (${thermalKw.toFixed(2)} kW) cannot meet no-sun recovery or peak demand (${requiredThermalKw.toFixed(2)} kW required).`);
    const monthly = WATER_MONTHS.map((month, i) => {
      const solarKwh = usesSolar ? Math.min(heatKwh, input.collectorAreaM2 * irradiation[i] * input.collectorEfficiencyPct / 100) : 0;
      const residualHeatKwh = Math.max(0, heatKwh - solarKwh);
      const dailyElectricKwh = residualHeatKwh / conversion + auxDaily;
      const operatingDays = MONTH_DAYS[i] * v.operatingDays / 365;
      return { month, irradiation: usesSolar ? irradiation[i] : null, heatKwh, solarKwh, residualHeatKwh, dailyElectricKwh, operatingDays, electricKwh: dailyElectricKwh * operatingDays };
    });
    const annualKwh = monthly.reduce((sum, m) => sum + m.electricKwh, 0);
    const averageDailyKwh = annualKwh / v.operatingDays;
    const worstDailyKwh = Math.max(...monthly.map(m => m.dailyElectricKwh));
    const noSunDailyKwh = heatKwh / conversion + auxDaily;
    const sizingDailyKwh = input.sizingBasis === "NO_SUN" ? noSunDailyKwh : input.sizingBasis === "WORST_MONTH" ? worstDailyKwh : averageDailyKwh;
    const equivalentHours = sizingDailyKwh / electricKw;
    if (equivalentHours > 24 + 1e-9 || equivalentHours * v.daytimePct / 100 > 12 + 1e-9 || equivalentHours * (1 - v.daytimePct / 100) > 12 + 1e-9) caseErrors.push("The equivalent electrical run hours do not fit the selected 12-hour day/night windows. Review rating and operating schedule.");
    const installedCost = numeric(input.costs[method]);
    if (installedCost !== null && (installedCost < 0 || installedCost > 1e12)) caseErrors.push("Installed package cost must be non-negative and at most KES 1 trillion.");
    const annualCostKes = tariff === null ? null : annualKwh * tariff;
    const annualSavingKes = tariff === null ? null : (baselineAnnualKwh - annualKwh) * tariff;
    return { id: method, label, ready: caseErrors.length === 0, errors: caseErrors, monthly, annualKwh, averageDailyKwh, worstDailyKwh, noSunDailyKwh, sizingDailyKwh,
      electricKw, equivalentHours, thermalKw, noSunRecoveryHours: heatKwh / thermalKw, installedCostKes: installedCost, annualCostKes, annualSavingKes,
      simplePaybackYears: installedCost !== null && annualSavingKes > 0 ? installedCost / annualSavingKes : null,
      solarFraction: monthly.reduce((sum, m) => sum + m.solarKwh * m.operatingDays, 0) / (heatKwh * v.operatingDays) };
  });
  const selected = scenarios.find(s => s.id === input.method) || null;
  if (selected) errors.push(...selected.errors);
  if (input.method !== "SOLAR_THERMAL" && !input.performanceReference.trim()) warnings.push("Heat-pump performance is an entered assumption until a manufacturer curve or measured site reference is recorded. COP, output and maximum input must describe the same conditions; include booster demand in the maximum input.");
  if (input.method !== "HEAT_PUMP" && !input.solarReference.trim()) warnings.push("Monthly solar resource and collector-loop efficiency are entered assumptions; record the location, tilt/shading and source.");
  if (input.method !== "HEAT_PUMP" && solarSizing?.targetAreaM2 === null) warnings.push("The design month has zero irradiation: no finite collector area meets the target. Provide full backup heat.");
  if (input.sizingBasis === "ANNUAL_AVERAGE" && input.method !== "HEAT_PUMP") warnings.push("Annual-average load sizing can understate low-sun backup electricity. Review the worst month before PV/battery selection.");
  if (tariff === null) warnings.push("Enter a reviewed electricity price to compare operating costs. No current Kenya tariff is assumed.");
  if (v.operatingDays < 365) warnings.push("Operating days are distributed evenly across months; a seasonal occupancy schedule needs a separate detailed model.");
  return { enabled: input.enabled, ready: errors.length === 0, errors, warnings, input, demand, solarSizing, baseline, scenarios, selected, version: WATER_HEATING_VERSION };
}
export function createWaterHeatingLoad(raw) {
  const result = calculateWaterHeating(raw);
  if (!result.ready) throw new Error(result.errors.join(" "));
  const { input, selected } = result;
  if (selected.sizingDailyKwh <= 0) throw new Error("This scenario has no electrical demand to add.");
  return createLoadItem({ id: WATER_HEATING_LOAD_ID, name: `Water heating — ${selected.label}`, category: "Water heating", qty: 1,
    ratedW: selected.electricKw * 1000, dayHours: selected.equivalentHours * input.daytimePct / 100, nightHours: selected.equivalentHours * (1 - input.daytimePct / 100),
    dutyCyclePct: 100, demandFactorPct: 100, diversityFactorPct: 100, phase: "UNKNOWN", powerFactor: Number(input.powerFactor),
    surgeMultiplier: ((selected.electricKw - input.auxiliaryW / 1000) * (input.method === "SOLAR_THERMAL" ? 1 : Number(input.surgeMultiplier)) + input.auxiliaryW / 1000 * Number(input.auxiliarySurgeMultiplier)) / selected.electricKw,
    startingMethod: "Unknown", supply_scope: input.supplyScope, criticality: "NON_CRITICAL",
    waterHeatingVersion: WATER_HEATING_VERSION, notes: `${WATER_HEATING_VERSION}. Energy-equivalent hours; ${input.sizingBasis}; not a time-series dispatch model. Maximum electrical input includes booster; review phase and start current.` });
}
export function waterHeatingLoadCandidates(loads = []) {
  return (Array.isArray(loads) ? loads : []).filter(l => l?.id !== WATER_HEATING_LOAD_ID && /water\s*heat|heat\s*pump|geyser|calorifier/i.test(String(l?.name || "")));
}
export function reconcileWaterHeatingLoads(raw, loads, replacementIds = [], confirmAdditional = false) {
  if (!Array.isArray(loads) || !Array.isArray(replacementIds) || new Set(replacementIds).size !== replacementIds.length) throw new Error("Reload the current load inventory before preparing water heating.");
  const candidates = waterHeatingLoadCandidates(loads);
  if (replacementIds.some(id => !candidates.some(l => l.id === id))) throw new Error("A replacement load no longer exists. Review this project's load inventory.");
  if (candidates.some(l => !replacementIds.includes(l.id)) && !confirmAdditional) throw new Error("Confirm the remaining heaters serve separate demand, or select the heaters being replaced.");
  const row = createWaterHeatingLoad(raw);
  return [...loads.filter(l => l?.id !== WATER_HEATING_LOAD_ID && !replacementIds.includes(l?.id)), row];
}
export function assessWaterHeatingLoad(raw, committedLegacyLoads = []) {
  const input = normalizeWaterHeating(raw);
  const rows = committedLegacyLoads.filter(l => l?.id === WATER_HEATING_LOAD_ID);
  if (!input.enabled) return { ready: true, errors: [] };
  if (!input.loadIntegration || input.supplyScope === "GRID_ONLY") return { ready: rows.length === 0,
    errors: rows.length ? ["A water-heating row is still applied to PV/backup sizing. Re-prepare the grid-only row or explicitly remove the old planner row, then Update Sizing."] : [] };
  let expected;
  try { expected = createWaterHeatingLoad(input); } catch (error) { return { ready: false, errors: [error.message] }; }
  const row = rows[0];
  const matches = rows.length === 1 && row && Number(row.qty) === 1 && Math.abs(Number(row.watts) - expected.ratedW) < 1e-6
    && Math.abs(Number(row.dayHours) - expected.dayHours) < 1e-6 && Math.abs(Number(row.nightHours) - expected.nightHours) < 1e-6
    && Number(row.surge) === expected.surgeMultiplier && row.critical === (input.supplyScope === "BACKUP");
  return { ready: !!matches, errors: matches ? [] : ["Water-heating inputs and applied electrical loads differ. Prepare the replacement row, then Update Sizing in Load Assessment."] };
}
export function waterHeatingQuote(raw) {
  const result = calculateWaterHeating(raw), input = result.input;
  if (!input.enabled || !input.includeInQuote) return { ready: true, included: false, errors: [], line: null };
  const errors = [...result.errors];
  const cost = numeric(input.costs[input.method]);
  if (cost === null || cost < 0) errors.push("Enter the selected water-heating installed package price before including it in the quote.");
  if (!["VAT_STANDARD", "VAT_ZERO", "VAT_EXEMPT"].includes(input.quoteTaxCode)) errors.push("Review and select the water-heating tax treatment.");
  if (!input.quoteReference.trim()) errors.push("Record the water-heating package price reference and scope.");
  return { ready: errors.length === 0, included: true, errors, line: errors.length ? null : {
    sku: "WATER-HEATING", description: `${WATER_METHODS[input.method]} — installed water-heating package`, category: "EQUIPMENT", qty: 1,
    unit_price: cost, discount_pct: 0, tax_code: input.quoteTaxCode,
  } };
}
export function gateWaterHeatingSizing(project, sizing, loads = []) {
  if (!project.waterHeating?.enabled) return sizing;
  const result = calculateWaterHeating(project.waterHeating), quote = waterHeatingQuote(project.waterHeating), link = assessWaterHeatingLoad(project.waterHeating, loads);
  const errors = [...result.errors, ...quote.errors, ...link.errors];
  if (quote.included && (project.quoteCurrency || "KES") !== "KES") errors.push("Water-heating prices are entered in KES. Use a KES project quote or keep the package separate.");
  if (["EV charging", "Mini-grid"].includes(project.systemType) && result.input.loadIntegration && result.input.supplyScope !== "GRID_ONLY") errors.push("This project uses aggregate EV or mini-grid demand. Keep water heating separate and review its contribution in the aggregate demand model; an appliance row is not automatically added there.");
  if (project.systemType === "Off-grid" && result.input.supplyScope === "GRID_ONLY") errors.push("An off-grid project cannot supply water heating from a grid-only connection. Review solar/backup supply or keep this module outside the project.");
  return { ...sizing, waterHeating: { ready: errors.length === 0, errors, method: result.input.method, quoteIncluded: quote.included },
    ...(errors.length ? { quoteReady: false, quoteBlockedReason: "Water-heating assumptions or applied loads require review" } : {}) };
}
export function waterHeatingReportSection(raw, technical = false) {
  const r = calculateWaterHeating(raw);
  if (!r.input.enabled) return null;
  if (!r.ready) return { heading: "Water heating — review required", type: "list", items: r.errors };
  const items = [["System", r.selected.label], ["Delivered hot water", `${Number(r.input.dailyLitres).toLocaleString()} L/day at ${r.input.deliveryC} °C`],
    ["Useful heat / including losses", `${r.demand.usefulKwh.toFixed(2)} / ${r.demand.heatKwh.toFixed(2)} kWh thermal/day`],
    ["Tank / storage temperature", `${r.input.tankLitres} L / ${r.input.storageC} °C`],
    ["Annual electricity estimate", `${r.selected.annualKwh.toFixed(0)} kWh/year`], ["Solar thermal fraction", `${(r.selected.solarFraction * 100).toFixed(1)}%`],
    ["Electrical sizing basis", `${r.input.sizingBasis === "NO_SUN" ? "No-sun day" : r.input.sizingBasis === "WORST_MONTH" ? "Worst monthly mean" : "Annual average"}: ${r.selected.sizingDailyKwh.toFixed(2)} kWh/day; ${r.input.supplyScope}; ${r.input.loadIntegration ? "check committed load row" : "separate from PV load inventory"}`]];
  if (technical) items.push(["Thermal output required / available", `${r.demand.requiredThermalKw.toFixed(2)} / ${r.selected.thermalKw.toFixed(2)} kW`],
    ["Heat-pump basis", r.input.method === "SOLAR_THERMAL" ? "Electric resistance backup" : `COP ${r.input.cop} at ambient ${r.input.ambientC} °C; ${r.input.performanceReference || "entered assumption"}`],
    ["Solar resource basis", r.input.method === "HEAT_PUMP" ? "No solar thermal" : `${r.input.collectorAreaM2} m²; loop efficiency ${r.input.collectorEfficiencyPct}%; ${r.input.solarReference || "entered assumption"}`]);
  return { heading: "Water heating", type: "kv", items,
    note: `${WATER_HEATING_VERSION}. Preliminary daily/monthly balance with capped usable solar heat; no hourly tank simulation or certified equipment selection. Water-heating savings are separate from PV financial returns. Final hydraulic, hygiene, mixing/pressure safety and electrical design require qualified review.` };
}
export function assertWaterHeatingForExport(project = {}, sizing = {}, loads = []) {
  if (!project.waterHeating?.enabled) return;
  const checked = gateWaterHeatingSizing(project, sizing, loads);
  if (!checked.waterHeating.ready) throw new Error(`Resolve water-heating assumptions, pricing and applied electrical loads before generating a commercial report: ${checked.waterHeating.errors[0]}`);
}

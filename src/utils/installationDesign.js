import { resolveEquipmentProject, normalizeEquipmentSelection } from "./equipmentMatching.js";
import { getDocumentedAsset } from "./equipmentCatalogue.js";

export const INSTALLATION_DESIGN_VERSION = "1.0.0";
export const INSTALLATION_STEPS = [
  { id: "survey", title: "Survey & setting out", text: "Locate the roof zones, equipment positions and cable routes. Check access, structure, weather exposure and service arrangement.", target: "site-survey" },
  { id: "roof", title: "Rails & PV modules", text: "Reveal the planned array and mounting quantities. Verify fixing method, rail spans, manufacturer clamp zones, torque, setbacks and structural loads.", target: "roof-layout" },
  { id: "dc", title: "Strings & DC protection", text: "Follow independent PV circuits to their assigned MPPTs. Review polarity, cold voltage, hot operating voltage, current limits, isolation and surge protection.", target: "installer-sim" },
  { id: "equipment", title: "Inverter & battery placement", text: "Review model, capacity, clearances, ventilation, access and equipment compatibility. Positions in this drawing are schematic, not surveyed mounting coordinates.", target: "inverter" },
  { id: "battery", title: "Battery power & BMS", text: "Separate the battery power circuit from BMS communication. Select protection, isolation, conductors and communication pinout against the actual battery/inverter manuals.", target: "battery" },
  { id: "ac", title: "AC distribution & utility", text: "Separate ordinary and backup circuits for a hybrid arrangement. Review service capacity, meter/CT direction, protective devices and isolation. Export and backup capability are not established by the drawing.", target: "electrical" },
  { id: "pe", title: "Bonding & surge paths", text: "Show functional protective-bonding and SPD shunt paths. Neutral switching, earthing system and any N–PE bond require a site- and equipment-specific approved design.", target: "eng-compliance" },
  { id: "handover", title: "Tests, monitoring & handover", text: "Record the commissioning plan, measured results, final settings, labels, monitoring checks and as-built documents in the existing evidence workflow.", target: "delivery" },
];
export const INSTALLATION_LAYERS = { dc: "PV DC", battery: "Battery DC", ac: "AC distribution", pe: "Protective bonding / SPD", data: "BMS / monitoring" };
export const INSTALLATION_REFERENCE = { title: "GoodWe ES/SBP G2 installation manual — example reference only", url: "https://emea.goodwe.com/Ftp/EN/Downloads/User%20Manual/GW_ES%2C%20SBP%203.0-6.0kW%20G2_User%20Manual-EN.pdf", note: "Applies only to its listed models and regional diagrams. Confirm the current manual for the actual equipment. Not a universal wiring standard." };
const num = value => value !== "" && value != null && Number.isFinite(Number(value)) ? Number(value) : null;
const positive = value => num(value) > 0 ? Number(value) : null;
const integer = value => Number.isInteger(num(value)) && Number(value) > 0 ? Number(value) : null;
export function installationTopology(type) {
  if (type === "Solar PV – Hybrid" || type === "Hybrid") return "HYBRID";
  if (type === "Off-grid") return "OFF_GRID";
  if (/^(Solar PV [–-] )?Grid[- ]?tied$/i.test(type || "")) return "GRID_TIED";
  return "UNKNOWN";
}

export function buildInstallationDesign({ project = {}, sizing = {}, stringPlan = {}, roofGeometry = {}, panelLayout = {}, simulation = {}, accessoriesBoQ = {}, hasUnappliedLoadChanges = false } = {}) {
  const p = resolveEquipmentProject(project), selection = normalizeEquipmentSelection(project.equipmentSelection);
  const inverter = selection.enabled ? getDocumentedAsset(selection.inverterId, "inverters") : null;
  const panel = selection.enabled ? getDocumentedAsset(selection.panelId, "panels") : null;
  const battery = selection.enabled ? getDocumentedAsset(selection.batteryId, "batteries") : null;
  const topology = installationTopology(project.systemType), hasBattery = ["HYBRID", "OFF_GRID"].includes(topology), hasGrid = ["HYBRID", "GRID_TIED"].includes(topology);
  const issues = [], add = (code, message, severity = "review") => issues.push({ code, message, severity });
  if (topology === "UNKNOWN") add("TOPOLOGY", "Choose a supported hybrid, off-grid or grid-tied project before using its electrical paths.", "conflict");
  if (hasUnappliedLoadChanges) add("DRAFT_LOADS", "Load changes are awaiting Update Sizing. This drawing uses the applied design.", "conflict");
  const panels = integer(sizing.panels);
  if (!panels) add("PV_QUANTITY", "No valid applied PV quantity is available.", "conflict");
  if (!inverter) add("INVERTER_MODEL", "Inverter model and exact terminals are unverified. The functional ports are placeholders.");
  if (hasBattery && !battery) add("BATTERY_MODEL", "Confirm the battery model, BMS compatibility and manufacturer protection requirements.");
  const mpptCount = inverter?.mppts || integer(project.inverterMpptCount);
  const stringsPerMppt = inverter?.stringsPerMppt || integer(project.inverterStringsPerMppt);
  const moduleVoc = positive(p.moduleVoc), moduleVmp = positive(p.moduleVmp), moduleIsc = positive(p.moduleIsc), moduleImp = positive(p.moduleImp);
  const coefficient = num(p.tempCoeffVoc), minTemp = num(p.minTemp), maxDcV = inverter?.maxDcV || positive(p.inverterMaxDcV);
  if (minTemp == null || coefficient == null || !moduleVoc) add("VOC_INPUTS", "Cold-Voc calculation requires a reviewed minimum temperature, module Voc and temperature coefficient.");
  if (!panel) add("MODULE_TOLERANCE", "PV values use project entries; manufacturing tolerances and module references remain unverified.");
  const sourceStrings = panels && Array.isArray(stringPlan.strings) ? stringPlan.strings : [];
  if (sourceStrings.length > 128) add("DIAGRAM_SCOPE", "This residential/commercial walkthrough is limited to 128 string channels; a larger plant needs a separate drawing.", "conflict");
  const seen = new Set();
  const strings = sourceStrings.slice(0, 128).map((s, index) => {
    const id = String(s.id || `S${index + 1}`), count = integer(s.panelCount), mppt = integer(s.mpptNumber), rowIssues = [];
    const issue = message => rowIssues.push(message);
    if (seen.has(id)) issue("Duplicate string identity"); seen.add(id);
    if (!count) issue("Invalid module count");
    if (!mppt || !mpptCount || mppt > mpptCount) issue("MPPT assignment is missing or outside the entered input count");
    const coldVoc = moduleVoc && count && coefficient != null && minTemp != null ? moduleVoc * count * (1 + coefficient * (minTemp - 25)) * (1 + (panel?.voltageTolerance || 0)) : null;
    if (coldVoc != null && (!(coldVoc > 0) || !maxDcV || coldVoc > maxDcV)) issue("Cold Voc does not fit the entered maximum DC voltage");
    const hotVmp = selection.enabled && positive(selection.hotModuleVmp) && selection.hotVmpEvidence && count ? Number(selection.hotModuleVmp) * count : null;
    if (inverter && coldVoc >= inverter.standbyV) issue("Cold Voc reaches the inverter standby boundary");
    if (inverter && hotVmp != null && (hotVmp < inverter.mpptMinV || hotVmp > inverter.mpptMaxV)) issue("Reviewed hot Vmp is outside the documented MPPT window");
    return { id, panelCount: count, mppt, roof: String(s.roofFaceName || "Roof face unconfirmed"), coldVoc, stcVmp: count && moduleVmp ? count * moduleVmp : null,
      hotVmp, imp: moduleImp, isc: moduleIsc, issues: rowIssues, originalWarnings: Array.isArray(s.warnings) ? s.warnings.map(w => typeof w === "string" ? w : w.msg).filter(Boolean) : [] };
  });
  const assigned = strings.reduce((sum, row) => sum + (row.panelCount || 0), 0);
  if (!strings.length || assigned !== panels || sourceStrings.length !== strings.length) add("STRING_QUANTITY", `Applied PV quantity ${panels || "unknown"}; string schedule assigns ${assigned}. Review the string plan.`, "conflict");
  const counts = new Map();
  strings.forEach(row => counts.set(row.mppt, (counts.get(row.mppt) || 0) + 1));
  for (const [mppt, count] of counts) {
    if (!stringsPerMppt || count > stringsPerMppt) add("MPPT_CAPACITY", `MPPT ${mppt || "unknown"}: ${count} strings need an input and parallel-current review.`, "conflict");
    const rows = strings.filter(s => s.mppt === mppt);
    if (new Set(rows.map(s => s.panelCount)).size > 1) add("UNEQUAL_STRINGS", `MPPT ${mppt}: unequal string lengths need correction or a documented independent-input arrangement.`, "conflict");
    if (inverter && rows.some(s => s.imp == null || s.isc == null)) add("CURRENT_INPUTS", `MPPT ${mppt}: current inputs are incomplete.`);
    else if (inverter && (rows.reduce((sum, s) => sum + s.imp, 0) * 1.03 > inverter.maxMpptCurrentA || rows.reduce((sum, s) => sum + s.isc, 0) * 1.03 > inverter.maxMpptIscA)) add("MPPT_CURRENT", `MPPT ${mppt}: summed current with the documented module tolerance exceeds an input limit.`, "conflict");
  }
  if (strings.some(s => s.hotVmp == null)) add("HOT_VMP", "Worst-case hot-module Vmp is unverified; STC voltage does not establish MPPT operation.");
  strings.forEach(s => { for (const message of s.issues) add("STRING_CHECK", `${s.id}: ${message}.`, "conflict"); });
  if (selection.enabled && (selection.modulesPerString * selection.stringCount !== panels || strings.some(s => s.panelCount !== selection.modulesPerString) || strings.length !== selection.stringCount)) add("SELECTION_PLAN", "The applied string plan and documented equipment selection disagree. Reconcile them in the engineering workspace.", "conflict");
  if (integer(panelLayout.estimatedPanelsThatFit) && panels > panelLayout.estimatedPanelsThatFit) add("ROOF_FIT", "The applied array exceeds the estimated roof fit.", "conflict");
  if (hasBattery && positive(sizing.bmsMaxDischargeA) && positive(sizing.batteryInputA) > sizing.bmsMaxDischargeA) add("BMS_CURRENT", "The existing sizing result exceeds the entered BMS discharge-current limit.", "conflict");
  if (sizing.dcCableAmpacityOk === false || sizing.acCableAmpacityOk === false) add("CABLE_AMPACITY", "An existing cable-ampacity check fails. Reconcile conductor sizing before installation design.", "conflict");
  if (num(sizing.dcDropPct) > .015) add("DC_DROP", "The existing DC drop exceeds the project's 1.5% planning target; review the route and conductor.", "conflict");
  if (num(sizing.acDropPct) > .03) add("AC_DROP", "The existing AC drop exceeds the project's 3% planning target; review the route and conductor.", "conflict");
  const dcRoute = positive(simulation.dcRouteCustomM) || positive(project.dcCableLengthM), acRoute = positive(simulation.acRouteCustomM) || positive(project.acCableLengthM);
  const dcRouteMatches = dcRoute != null && dcRoute === positive(project.dcCableLengthM), acRouteMatches = acRoute != null && acRoute === positive(project.acCableLengthM);
  if (!dcRouteMatches) add("DC_ROUTE_BASIS", "The installation DC route differs from the electrical calculation route, or its basis is missing. Recalculate voltage drop.", "conflict");
  if (!acRouteMatches) add("AC_ROUTE_BASIS", "The installation AC route differs from the electrical calculation route, or its basis is missing. Recalculate voltage drop.", "conflict");
  for (const message of stringPlan.panWarnings || []) add("EXISTING_PLAN", typeof message === "string" ? message : message.msg || "Existing string-plan warning");
  add("PROTECTION", "Breaker/fuse ratings, pole counts, RCD requirements, SPD specification, fault duty and coordination require design selection.");
  add("EARTHING", "Earthing arrangement, conductor sizing, neutral switching and any N–PE connection are intentionally unspecified.");
  add("COMMISSIONING", "Commissioning values and installation status are not verified by playing the animation.");

  const nodes = [{ id: "pv", title: "PV strings / roof", stage: 1, x: 35, y: 115, w: 270, h: 220 },
    { id: "dc", title: "PV DC protection", stage: 2, x: 355, y: 155, w: 170, h: 105 },
    { id: "inverter", title: "Inverter", stage: 3, x: 590, y: 135, w: 185, h: 200 },
    { id: "earth", title: "Protective-bonding bar", stage: 6, x: 425, y: 605, w: 425, h: 50 },
    { id: "monitor", title: "Logger / monitoring", stage: 7, x: 45, y: 430, w: 200, h: 80 }];
  const edges = [];
  const edge = (id, from, to, kind, stage, path, label, relation = "power") => edges.push({ id, from, to, kind, stage, path, label, relation });
  if (topology !== "UNKNOWN") {
    edge("pv_dc_in", "pv", "dc", "dc", 2, "M305 205 H355", "PV + / −, independent channels");
    edge("pv_dc_out", "dc", "inverter", "dc", 2, "M525 205 H590", "MPPT");
    edge("pv_pe", "pv", "earth", "pe", 6, "M70 335 H20 V630 H425", "Frames / rails", "bonding");
    edge("dc_spd_pe", "dc", "earth", "pe", 6, "M440 260 V285 H325 V630 H425", "SPD shunt", "shunt");
    edge("inv_pe", "inverter", "earth", "pe", 6, "M755 335 H790 V630", "Chassis PE", "bonding");
    if (hasBattery) {
      nodes.push({ id: "battery", title: "Battery bank", stage: 3, x: 365, y: 430, w: 165, h: 80 }, { id: "battery_protection", title: "Battery DC protection", stage: 4, x: 590, y: 430, w: 185, h: 80 });
      edge("battery_dc_in", "battery", "battery_protection", "battery", 4, "M530 480 H590", "Battery + / −");
      edge("battery_dc_out", "battery_protection", "inverter", "battery", 4, "M720 430 V335", "BAT DC");
      edge("bms", "battery", "inverter", "data", 4, "M450 430 V375 H645 V335", "BMS · model-specific pinout", "communications");
      edge("battery_pe", "battery", "earth", "pe", 6, "M385 510 V630 H425", "Chassis / rack per manual", "bonding");
    }
    if (hasGrid) {
      nodes.push({ id: "utility", title: "Utility supply", stage: 5, x: 1025, y: 70, w: 145, h: 75 }, { id: "meter", title: "Meter / CT", stage: 5, x: 850, y: 70, w: 130, h: 75 },
        { id: "grid_protection", title: "Inverter AC protection", stage: 5, x: 830, y: 200, w: 170, h: 80 }, { id: "normal_db", title: "Main DB / ordinary loads", stage: 5, x: 1035, y: 225, w: 170, h: 90 });
      edge("utility_meter", "utility", "meter", "ac", 5, "M1025 107 H980", "Utility");
      edge("meter_protection", "meter", "grid_protection", "ac", 5, "M915 145 V200", "AC branch");
      edge("grid_inverter", "grid_protection", "inverter", "ac", 5, "M830 240 H775", "GRID AC");
      edge("ordinary_branch", "meter", "normal_db", "ac", 5, "M950 145 V175 H1120 V225", "Protected service branch");
      edge("meter_data", "meter", "inverter", "data", 7, "M850 107 H805 V165 H775", "Meter data", "communications");
      edge("ac_spd_pe", "grid_protection", "earth", "pe", 6, "M980 280 H1015 V630 H850", "AC SPD shunt", "shunt");
      edge("main_db_pe", "normal_db", "earth", "pe", 6, "M1205 285 H1220 V630 H850", "Main DB PE", "bonding");
    }
    if (hasBattery) {
      nodes.push({ id: "load_db", title: topology === "HYBRID" ? "Backup DB / protection" : "Load DB / protection", stage: 5, x: 825, y: 400, w: 175, h: 90 },
        { id: "backup_loads", title: topology === "HYBRID" ? "Designated backup loads" : "Off-grid loads", stage: 5, x: 1040, y: 410, w: 165, h: 75 });
      edge("backup_output", "inverter", "load_db", "ac", 5, "M775 300 H805 V445 H825", topology === "HYBRID" ? "BACKUP AC · isolated circuits" : "AC output");
      edge("backup_load_branch", "load_db", "backup_loads", "ac", 5, "M1000 445 H1040", "Final circuits");
      edge("backup_db_pe", "load_db", "earth", "pe", 6, "M910 490 V630 H850", "DB PE", "bonding");
    }
    edge("logger_data", "inverter", "monitor", "data", 7, "M590 300 H565 V555 H145 V510", "Monitoring link", "communications");
  }
  const rows = Object.values(accessoriesBoQ.categories || {}).flatMap(value => Array.isArray(value) ? value : []).filter(row => positive(row.qty));
  const cables = [
    { id: "pv-cable", title: "PV DC circuit", sizeMm2: positive(project.dcCableSizeMm2), lengthM: dcRoute, calculatedLengthM: positive(project.dcCableLengthM), dropPct: dcRouteMatches && num(sizing.dcDropPct) != null ? Number(sizing.dcDropPct) * 100 : null, currentA: moduleImp, source: "Project DC entries; verify route and ampacity", kind: "dc" },
    { id: "ac-cable", title: "Inverter AC circuit", sizeMm2: positive(project.acCableSizeMm2), lengthM: acRoute, calculatedLengthM: positive(project.acCableLengthM), dropPct: acRouteMatches && num(sizing.acDropPct) != null ? Number(sizing.acDropPct) * 100 : null, currentA: positive(sizing.acCurrent), source: "Existing project AC calculation; verify route, PF and service", kind: "ac" },
    ...(hasBattery ? [{ id: "battery-cable", title: "Battery power circuit", sizeMm2: null, lengthM: positive(simulation.batteryRouteCustomM), dropPct: null, currentA: positive(sizing.batteryInputA), source: "Battery manufacturer and actual DC route required", kind: "battery" }] : []),
  ];
  return { version: INSTALLATION_DESIGN_VERSION, status: "DRAFT_REVIEW_REQUIRED", topology, hasBattery, hasGrid, panels, assignedPanels: assigned,
    inverterKw: positive(sizing.inverterKw), pvKwp: positive(sizing.actualKwp), batteryKwh: hasBattery ? positive(sizing.batteryKwh) : null,
    models: { inverter: inverter?.model || null, battery: hasBattery ? battery?.model || null : null, panel: panel?.model || null },
    roof: { usableAreaM2: positive(roofGeometry.roofAreaUsableM2), fit: integer(panelLayout.estimatedPanelsThatFit), pitch: num(roofGeometry.roofPitchDeg) },
    strings, cables, bos: rows.map(row => ({ code: String(row.itemCode || ""), name: String(row.name || "BOS item"), qty: Number(row.qty), unit: String(row.unit || "item"), source: String(row.source || "planning") })),
    nodes, edges, issues, conflicts: issues.filter(item => item.severity === "conflict").length,
    expectedMaxDcV: maxDcV, minimumTemperatureC: minTemp,
    disclaimer: "Draft functional single-line concept, not a construction or energisation instruction. Device poles, conductor count, terminal numbers and neutral/earth design require approved model-specific drawings." };
}

export function installationScheduleCsv(model) {
  const escape = value => { const s = String(value ?? ""); return '"' + (/^\s*[=+\-@]|^[\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"'; };
  const rows = [["Voltflow installation design", "DRAFT — REVIEW REQUIRED", model.version], ["System", model.topology], ["Boundary", model.disclaimer],
    ["String", "Modules", "MPPT", "Roof", "Cold Voc V", "STC Vmp V", "Reviewed hot Vmp V", "Imp A", "Isc A"],
    ...model.strings.map(s => [s.id, s.panelCount, s.mppt, s.roof, s.coldVoc, s.stcVmp, s.hotVmp, s.imp, s.isc]),
    [], ["Circuit", "Project size mm2", "Project route m", "Existing voltage drop %", "Existing current A", "Basis"],
    ...model.cables.map(c => [c.title, c.sizeMm2, c.lengthM, c.dropPct, c.currentA, c.source]),
    [], ["BOS code", "Planning item", "Quantity", "Unit", "Source — rating not approved"], ...model.bos.map(r => [r.code, r.name, r.qty, r.unit, r.source]),
    [], ["Review code", "Severity", "Outstanding requirement"], ...model.issues.map(r => [r.code, r.severity, r.message])];
  return rows.map(row => row.map(escape).join(",")).join("\r\n");
}

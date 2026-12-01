import assert from "node:assert/strict";
import { buildInstallationDesign, INSTALLATION_STEPS, installationTopology, installationScheduleCsv } from "../src/utils/installationDesign.js";
import { isTabAllowedForRole } from "../src/platform/accessControl.js";
import { VALID_TABS, isTabAllowedInView } from "../src/utils/navigation.js";

let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`PASS: ${label}`); };
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);
const source = {
  project: { systemType: "Solar PV – Hybrid", moduleVoc: 40, moduleVmp: 33, moduleIsc: 14, moduleImp: 13, tempCoeffVoc: -.003, minTemp: 0, inverterMaxDcV: 600, inverterMpptCount: 2, inverterStringsPerMppt: 1, dcCableSizeMm2: 6, dcCableLengthM: 20, acCableSizeMm2: 10, acCableLengthM: 15 },
  sizing: { panels: 12, actualKwp: 5.16, inverterKw: 5, batteryKwh: 10.24, acCurrent: 21.74, dcDropPct: .012, acDropPct: .01, batteryInputA: 110 },
  stringPlan: { strings: [{ id: "S1", panelCount: 6, mpptNumber: 1, roofFaceName: "East" }, { id: "S2", panelCount: 6, mpptNumber: 2, roofFaceName: "West" }] },
  panelLayout: { estimatedPanelsThatFit: 16 }, roofGeometry: { roofAreaUsableM2: 42, roofPitchDeg: 15 },
  accessoriesBoQ: { categories: { dc: [{ itemCode: "DC-01", name: "PV cable", qty: 25, unit: "m", source: "auto" }] } },
};
const build = patch => buildInstallationDesign({ ...source, ...patch });
check("Topology recognition never guesses a hybrid for unsupported systems", () => {
  assert.equal(installationTopology("Solar PV – Hybrid"), "HYBRID"); assert.equal(installationTopology("Off-grid"), "OFF_GRID");
  assert.equal(installationTopology("Solar PV – Grid-tied"), "GRID_TIED");
  for (const type of ["", "Mini-grid", "Genset hybrid", "EV charging", "unknown"]) assert.equal(installationTopology(type), "UNKNOWN");
  const model = build({ project: { ...source.project, systemType: "Mini-grid" } }); assert.equal(model.edges.length, 0); assert.ok(model.issues.some(i => i.code === "TOPOLOGY"));
});
check("Cold Voc preserves a true zero minimum temperature and current project inputs", () => {
  const model = build(); near(model.strings[0].coldVoc, 40 * 6 * 1.075); near(model.strings[0].stcVmp, 198);
  assert.equal(model.minimumTemperatureC, 0); assert.equal(model.strings[0].hotVmp, null);
  const invalid = build({ project: { ...source.project, minTemp: "" } }); assert.equal(invalid.strings[0].coldVoc, null);
});
check("Applied module quantities are reconciled against actual schedule, not its stale total", () => {
  const model = build({ stringPlan: { totalPanels: 12, strings: [{ id: "S1", panelCount: 5, mpptNumber: 1 }] } });
  assert.equal(model.assignedPanels, 5); assert.ok(model.issues.some(i => i.code === "STRING_QUANTITY" && i.severity === "conflict"));
  const empty = build({ sizing: { panels: 0 } }); assert.equal(empty.strings.length, 0); assert.ok(empty.issues.some(i => i.code === "PV_QUANTITY"));
});
check("Duplicate string IDs, out-of-range MPPTs and excessive cold voltage are visible", () => {
  const model = build({ stringPlan: { strings: [{ id: "S1", panelCount: 6, mpptNumber: 1 }, { id: "S1", panelCount: 6, mpptNumber: 4 }] }, project: { ...source.project, inverterMaxDcV: 200 } });
  assert.ok(model.strings[1].issues.some(s => /Duplicate/.test(s))); assert.ok(model.strings[1].issues.some(s => /MPPT/.test(s)));
  assert.ok(model.strings[0].issues.some(s => /Cold Voc/.test(s)));
});
check("Shared MPPT input capacity and unequal string lengths require correction", () => {
  const model = build({ stringPlan: { strings: [{ id: "S1", panelCount: 5, mpptNumber: 1 }, { id: "S2", panelCount: 7, mpptNumber: 1 }] } });
  for (const code of ["MPPT_CAPACITY", "UNEQUAL_STRINGS"]) assert.ok(model.issues.some(i => i.code === code));
});
check("Supported equipment limits override generic MPPT count and reconcile selection", () => {
  const project = { ...source.project, inverterMpptCount: 9, inverterStringsPerMppt: 9, equipmentSelection: { enabled: true, inverterId: "gw5000_es20", panelId: "longi_430_hth", batteryId: "lx_u54_20", batteryQuantity: 2, modulesPerString: 6, stringCount: 2, minAmbientC: 0, hotModuleVmp: 27, hotVmpEvidence: "Synthetic manufacturer point" } };
  const model = build({ project }); near(model.strings[0].coldVoc, 39.13 * 6 * (1 + -.0023 * -25) * 1.03); near(model.strings[0].hotVmp, 162);
  assert.equal(model.models.inverter, "GW5000-ES-20");
  const bad = build({ project, stringPlan: { strings: [{ id: "S1", panelCount: 6, mpptNumber: 1 }, { id: "S2", panelCount: 6, mpptNumber: 1 }] } }); assert.ok(bad.issues.some(i => i.code === "MPPT_CAPACITY"));
});
check("Grid-tied drawing has no battery or backup distribution paths", () => {
  const model = build({ project: { ...source.project, systemType: "Grid-tied" } });
  assert.equal(model.hasBattery, false); assert.equal(model.batteryKwh, null);
  assert.ok(!model.nodes.some(n => /battery|load_db|backup_loads/.test(n.id)));
  assert.ok(!model.edges.some(e => e.kind === "battery" || e.id === "backup_output"));
});
check("Off-grid drawing has no utility, meter or ordinary-grid supply branch", () => {
  const model = build({ project: { ...source.project, systemType: "Off-grid" } });
  assert.equal(model.hasGrid, false); assert.ok(!model.nodes.some(n => ["utility", "meter", "normal_db", "grid_protection"].includes(n.id)));
  assert.ok(model.nodes.some(n => n.id === "load_db" && n.title.startsWith("Load DB")));
});
check("Power and data are distinct; SPD is a shunt and there is no neutral/DC-pole earth bond", () => {
  const model = build(), ids = new Set(model.nodes.map(n => n.id));
  for (const edge of model.edges) { assert.ok(ids.has(edge.from) && ids.has(edge.to)); assert.ok(edge.stage >= 0 && edge.stage < INSTALLATION_STEPS.length); }
  assert.equal(model.edges.find(e => e.id === "bms").kind, "data"); assert.equal(model.edges.find(e => e.id === "bms").relation, "communications");
  const spds = model.edges.filter(e => /spd/.test(e.id)); assert.equal(spds.length, 2); assert.ok(spds.every(e => e.relation === "shunt" && e.to === "earth"));
  assert.ok(!model.edges.some(e => /neutral|pv_negative|battery_negative/.test(e.from + e.to)));
});
check("Protective-bonding routes do not disappear behind unrelated equipment boxes", () => {
  for (const topology of ["Solar PV – Hybrid", "Off-grid", "Grid-tied"]) {
    const model = build({ project: { ...source.project, systemType: topology } });
    for (const edge of model.edges.filter(e => e.kind === "pe")) {
      let x = 0, y = 0;
      for (const part of edge.path.match(/[MHV][^MHV]*/g)) {
        const values = part.slice(1).trim().split(/[ ,]+/).map(Number);
        const oldX = x, oldY = y;
        if (part[0] === "M") { [x,y] = values; continue; }
        if (part[0] === "H") x = values[0]; else y = values[0];
        for (const node of model.nodes.filter(n => n.id !== edge.from && n.id !== edge.to)) {
          const crosses = oldX === x ? x > node.x && x < node.x + node.w && Math.max(oldY,y) > node.y && Math.min(oldY,y) < node.y + node.h
            : y > node.y && y < node.y + node.h && Math.max(oldX,x) > node.x && Math.min(oldX,x) < node.x + node.w;
          assert.equal(crosses, false, `${topology}: ${edge.id} crosses ${node.id}`);
        }
      }
    }
  }
});
check("Voltage-drop fractions become percent once; changed route suppresses stale result", () => {
  const original = build(); near(original.cables[0].dropPct, 1.2); near(original.cables[1].dropPct, 1);
  const model = build({ hasUnappliedLoadChanges: true, simulation: { dcRouteCustomM: 65 } });
  assert.ok(model.issues.some(i => i.code === "DRAFT_LOADS")); assert.equal(model.cables[0].lengthM, 65); assert.equal(model.cables[0].dropPct, null); assert.equal(model.cables[0].calculatedLengthM, 20);
  assert.ok(model.issues.some(i => i.code === "DC_ROUTE_BASIS"));
  assert.equal(model.cables.find(c => c.kind === "battery").sizeMm2, null);
});
check("Known BMS and cable failures remain visible in technical design", () => {
  const model = build({ sizing: { ...source.sizing, bmsMaxDischargeA: 100, dcCableAmpacityOk: false, dcDropPct: .03, acDropPct: .04 } });
  for (const code of ["BMS_CURRENT", "CABLE_AMPACITY", "DC_DROP", "AC_DROP"]) assert.ok(model.issues.some(i => i.code === code && i.severity === "conflict"));
});
check("No view or playback becomes installation approval or supplies invented breaker ratings", () => {
  const model = build(); assert.equal(model.status, "DRAFT_REVIEW_REQUIRED");
  for (const code of ["PROTECTION", "EARTHING", "COMMISSIONING"]) assert.ok(model.issues.some(i => i.code === code));
  assert.ok(model.nodes.every(n => !Object.hasOwn(n, "breakerAmps"))); assert.equal(INSTALLATION_STEPS.length, 8);
});
check("Exports preserve draft status and neutralise CSV formula inputs", () => {
  const model = build({ accessoriesBoQ: { categories: { dc: [{ name: " =HYPERLINK(\"untrusted\")", itemCode: "DC-01", qty: 2, unit: "item" }] } } });
  const csv = installationScheduleCsv(model); assert.match(csv, /DRAFT — REVIEW REQUIRED/); assert.match(csv, /"' =HYPERLINK/); assert.match(csv, /"Cold Voc V"/); assert.match(csv, /"PROTECTION"/);
});
check("Plan generation is read-only and bounded for large string schedules", () => {
  const copy = JSON.parse(JSON.stringify(source)); buildInstallationDesign(copy); assert.deepEqual(copy, source);
  const huge = build({ stringPlan: { strings: Array.from({ length: 140 }, (_, i) => ({ id: `S${i}`, panelCount: 1, mpptNumber: 1 })) } });
  assert.equal(huge.strings.length, 128); assert.ok(huge.issues.some(i => i.code === "DIAGRAM_SCOPE"));
});
check("Installation design follows existing engineering role and preview boundaries", () => {
  assert.equal(VALID_TABS.has("installation-design"), true);
  for (const role of ["engineer", "manager"]) assert.equal(isTabAllowedForRole("installation-design", role), true);
  for (const role of ["client", "bank", "sales", "technician"]) assert.equal(isTabAllowedForRole("installation-design", role), false);
  for (const role of ["client", "bank", "technician"]) assert.equal(isTabAllowedInView("installation-design", role), false);
});
console.log(`PASS: ${passed} grouped installation-design checks.`);

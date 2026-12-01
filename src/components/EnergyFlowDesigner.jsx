import React, { useEffect, useMemo, useState } from "react";
import { createLoadItem } from "../utils/loadEngine.js";
import { assessEquipment } from "../utils/equipmentMatching.js";
import { FLOW_TOPOLOGIES, projectFlowTopology, simulateEnergyDay, mergeEnergyScenarioLoads } from "../utils/energyFlow.js";
import "./EnergyFlowDesigner.css";

const fmt = (value, places = 2) => Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, { maximumFractionDigits: places }) : "—";
const rating = (value, unit) => Number(value) > 0 ? `${fmt(value)} ${unit}` : "Review sizing";
const hourLabel = h => `${String(h).padStart(2, "0")}:00`;
const baseline = (project, sizing, battery) => ({
  topology: projectFlowTopology(project.systemType), psh: project.psh ?? 5, weatherPct: 100,
  pvKwp: sizing.actualKwp || 0, inverterKw: sizing.inverterKw || 0,
  batteryKwh: sizing.batteryKwh || 0, batteryPowerKw: battery?.available_continuous_power_kw || 0,
  pr: sizing.pr > 0 && sizing.pr <= 1 ? sizing.pr : 0.8,
  socPct: 80, reservePct: 20, chargeEfficiency: 0.95, dischargeEfficiency: 0.95,
  gridAvailable: true, exportAllowed: false, islandCapable: false,
});
const DETAILS = {
  pv: ["The roof is your energy source", "PSH describes daily solar irradiation equivalent to full sun. It is not the number of daylight hours. The roof animation uses a simplified 06:00–18:00 solar shape, with the project's performance ratio applied once.", "generation", "Review PV and losses"],
  inverter: ["The inverter sets a power limit", "PV conversion and battery discharge share the scenario inverter limit. Operating mode, phase, startup surge and grid-forming capability still need the selected manufacturer's review. This diagram is an AC-equivalent teaching model, not DC wiring.", "inverter", "Review inverter and safety"],
  battery: ["The battery shifts energy through time", "Storage follows each hour in sequence, starting at midnight. Reserve SOC, the scenario power ceiling and 95% charge / 95% discharge efficiencies limit its contribution. This ceiling needs review against both charge and discharge ratings.", "battery", "Review battery and BMS"],
  grid: ["The utility fills the gap", "Grid import serves remaining demand when available. Export is off unless you enable the scenario assumption. A conventional grid-tied inverter stops in an outage; a hybrid needs an explicitly assumed island-capable, isolated backup arrangement. Grid service and fault limits are not modelled.", "electrical", "Review utility and electrical service"],
  home: ["Appliances become an energy profile", "Day and night hours are spread across 12-hour windows. This helps explain energy use, but it cannot establish motor-starting peaks or exact coincidence. Added appliances reach the actual design only through draft loads and Update Sizing.", "loads", "Review load assessment"],
};

function NumberField({ label, value, onChange, min = 0, max, step = "any" }) {
  return <label className="ef-field"><span>{label}</span><input type="number" min={min} max={max} step={step} value={value} onChange={e => onChange(e.target.value)} /></label>;
}

function FlowDiagram({ row, config, panelCount, onSelect, selected, moving }) {
  const r = row || {}, power = key => `${fmt(r[key] || 0)} kW`;
  const node = (key, x, y, title, value, children) => <g key={key} className={`ef-node ${selected === key ? "ef-node-selected" : ""}`} role="button" tabIndex="0" aria-label={`Explain ${title}`} onClick={() => onSelect(key)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(key); } }} transform={`translate(${x},${y})`}>
    <rect className="ef-node-bg" width="192" height="116" rx="18" />{children}<text className="ef-node-label" x="96" y="80" textAnchor="middle">{title}</text><text className="ef-node-value" x="96" y="102" textAnchor="middle">{value}</text></g>;
  const path = (d, active, kind, reverse = false) => <path d={d} className={`ef-wire ${active > 0.00001 ? "ef-wire-active" : ""} ef-wire-${kind} ${reverse ? "ef-wire-reverse" : ""}`} />;
  return <div className="ef-diagram" data-moving={moving ? "yes" : "no"}>
    <svg className="ef-scene" viewBox="0 0 900 410" role="group" aria-label="Interactive simulated home energy flows">
      <title>PV, inverter, battery, utility and household</title><desc>Choose a component for an explanation. All values are simulated hourly average AC-equivalent power. A text flow table follows.</desc>
      <defs><linearGradient id="ef-sky" x2="0" y2="1"><stop stopColor="#eefbff" /><stop offset="1" stopColor="#f9fcf8" /></linearGradient></defs>
      <rect width="900" height="410" rx="24" fill="url(#ef-sky)" />
      <circle cx="279" cy="47" r="24" fill={r.irradiation > 0 ? "#ffce53" : "#d6dfed"} />
      <text x="279" y="91" textAnchor="middle" className="ef-note-label">{r.irradiation > 0 ? "Daylight" : "Night"}</text>
      {path("M 215 107 C 310 107 275 190 354 190", r.pvOnlineKw, "solar")}
      {path("M 215 312 C 300 312 285 233 354 233", (r.chargeKw || 0) + (r.dischargeKw || 0), "battery", r.chargeKw > 0)}
      {path("M 691 107 C 603 107 620 190 546 190", (r.importKw || 0) + (r.exportKw || 0), "grid", r.exportKw > 0)}
      {path("M 546 233 C 620 233 605 312 691 312", r.servedKw, "home")}
      <text x="274" y="159" textAnchor="middle" className="ef-flow-label">{power("pvOnlineKw")}</text>
      <text x="281" y="340" textAnchor="middle" className="ef-flow-label">{r.chargeKw > 0 ? "Charging" : "Discharging"} {fmt((r.chargeKw || 0) + (r.dischargeKw || 0))} kW</text>
      <text x="620" y="159" textAnchor="middle" className="ef-flow-label">{r.exportKw > 0 ? "Export" : "Import"} {fmt((r.importKw || 0) + (r.exportKw || 0))} kW</text>
      <text x="622" y="340" textAnchor="middle" className="ef-flow-label">{power("servedKw")} served</text>
      {node("pv", 23, 50, "PV roof", `${fmt(config.pvKwp)} kWp scenario`, <><path d="M 31 54 L 65 15 H 152 L 169 54 Z" fill="#33586f" /><g fill="#20bacc" stroke="#a3edf0">{Array.from({ length: 8 }, (_, i) => <rect key={i} x={61 + i % 4 * 23} y={22 + Math.floor(i / 4) * 13} width="20" height="10" rx="1" />)}</g></>)}
      {node("inverter", 354, 153, "Inverter", `${fmt(config.inverterKw)} kW ceiling`, <><rect x="72" y="12" width="48" height="47" rx="8" fill="#123c54" /><path d="M 80 38 Q 88 21 96 38 T 112 38" fill="none" stroke="#4ee0b0" strokeWidth="3" /></>)}
      {node("battery", 23, 254, "Battery", `${fmt(r.startingSocPct)}% → ${fmt(r.nextSocPct)}%`, <><rect x="65" y="18" width="61" height="33" rx="5" fill="#e9f8f0" stroke="#1a9866" strokeWidth="2" /><rect x="126" y="28" width="5" height="12" fill="#1a9866" /><rect x="69" y="22" width={Math.max(0, Math.min(53, (r.nextSocPct || 0) * 0.53))} height="25" rx="2" fill="#31c28b" /></>)}
      {node("grid", 691, 50, "Utility", r.grid ? "Grid available" : "Grid disconnected", <><path d="M 96 9 L 72 58 M 96 9 L 120 58 M 77 45 H 115 M 82 30 H 110 M 66 22 H 126 M 96 9 V 58" fill="none" stroke="#7181a0" strokeWidth="3" /></>)}
      {node("home", 691, 254, "Home loads", `${power("requestedKw")} requested`, <><path d="M 65 33 L 96 9 L 127 33 V 59 H 65 Z" fill="#e9f2ff" stroke="#5573a4" strokeWidth="2" /><rect x="89" y="39" width="14" height="20" fill="#5573a4" /><rect x="74" y="33" width="9" height="9" fill="#ffce53" /></>)}
      <text x="450" y="390" textAnchor="middle" className="ef-note-label">{r.unservedKw > 0.001 ? `${fmt(r.unservedKw)} kW unserved — review backup and demand` : "Demand served in this scenario"}</text>
    </svg>
    <div className="ef-mobile-nodes">{[["pv", "PV roof", `${fmt(config.pvKwp)} kWp`], ["inverter", "Inverter", `${fmt(config.inverterKw)} kW`], ["battery", "Battery", `${fmt(r.nextSocPct)}% SOC`], ["grid", "Utility", r.grid ? `${power("importKw")} import` : "Disconnected"], ["home", "Home loads", `${power("servedKw")} served`]].map(([key, label, value]) => <button type="button" aria-pressed={selected === key} key={key} onClick={() => onSelect(key)}><span>{label}</span><strong>{value}</strong></button>)}</div>
  </div>;
}

export default function EnergyFlowDesigner({ project, sizing, batteryHardware, panelLayout, loads = [], draftLoads = [], hasUnappliedLoadChanges, onPrepareLoads, onNavigate }) {
  const [config, setConfig] = useState(() => baseline(project, sizing, batteryHardware));
  const [hour, setHour] = useState(12), [playing, setPlaying] = useState(false), [moving, setMoving] = useState(true);
  const [selected, setSelected] = useState("pv"), [disabledIds, setDisabledIds] = useState([]), [additions, setAdditions] = useState([]);
  const [message, setMessage] = useState("");
  const [appliance, setAppliance] = useState({ name: "", watts: "", day: "", night: "" });
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => { if (media.matches) { setMoving(false); setPlaying(false); } };
    changed(); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => { if (!playing) return; const timer = window.setInterval(() => setHour(h => (h + 1) % 24), 1800); return () => window.clearInterval(timer); }, [playing]);
  const combined = useMemo(() => [...loads, ...additions.filter(item => !loads.some(row => row.id === item.id))], [loads, additions]);
  const day = useMemo(() => simulateEnergyDay(config, combined, disabledIds), [config, combined, disabledIds]);
  const row = day.rows[hour];
  const comparison = useMemo(() => simulateEnergyDay(config, loads), [config, loads]);
  const equipment = useMemo(() => assessEquipment(project, sizing), [project, sizing]);
  const update = (key, value) => { setConfig(previous => ({ ...previous, [key]: value })); setMessage(""); };
  const addAppliance = event => {
    event.preventDefault();
    const { name, watts, day: dh, night } = appliance;
    if (!name.trim() || watts === "" || dh === "" || night === "" || ![watts, dh, night].every(v => Number.isFinite(Number(v))) || Number(watts) < 1 || Number(watts) > 100000 || Number(dh) < 0 || Number(dh) > 12 || Number(night) < 0 || Number(night) > 12 || Number(dh) + Number(night) <= 0) { setMessage("Enter an appliance name, 1–100,000 W, and 0–12 hours in each window with some operating time."); return; }
    const item = createLoadItem({ id: `energy_flow_${Date.now()}_${additions.length}`, origin: "energy-flow", name: name.trim().slice(0, 100), ratedW: Number(watts), dayHours: Number(dh), nightHours: Number(night), phase: "UNKNOWN", supply_scope: "BACKUP", surgeMultiplier: 1, powerFactor: 0.95,
      notes: "Energy flow designer estimate. Review phase, starting surge, power factor and backup suitability before applying sizing." });
    setAdditions(previous => [...previous, item]); setAppliance({ name: "", watts: "", day: "", night: "" }); setMessage("Added to this scenario. Prepare added appliances when you want to review them in draft loads.");
  };
  const prepare = () => {
    try {
      const next = mergeEnergyScenarioLoads(draftLoads, additions);
      if (next.length === draftLoads.length) { setMessage("These appliances are already in draft loads. Review them in Load Assessment and Update Sizing."); return; }
      onPrepareLoads(next); setMessage("Added appliances prepared once in draft loads. Review scope, phase and surge, then click Update Sizing. Scenario switches and equipment sliders are not applied.");
    } catch (error) { setMessage(error.message); }
  };
  const detail = DETAILS[selected];
  return <div className="ef-designer">
    <section className="card ef-intro"><div><span className="ef-eyebrow">EXPLORE · UNDERSTAND · REVIEW</span><h2>Your home. Your energy.</h2><p>Watch the roof, battery and utility work together. Add an appliance, try a cloudy day or test an outage.</p></div><span className="ef-simulation-tag">Simulated · no live devices connected</span><button type="button" className="btn btn-secondary" onClick={() => onNavigate("installation-design")}>Explore the technical installation →</button></section>
    <section className="card ef-workbench" aria-label="Energy flow designer">
      <div className="ef-toolbar"><label className="ef-field"><span>Explore a system</span><select value={config.topology} onChange={e => update("topology", e.target.value)}>{Object.entries(FLOW_TOPOLOGIES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <div className="ef-playback"><button type="button" className="btn btn-secondary" onClick={() => { setPlaying(v => !v); setMoving(true); }}>{playing ? "Pause day playback" : "Play through the day"}</button><button type="button" className="btn btn-secondary" onClick={() => { setPlaying(false); setHour(h => (h + 1) % 24); }}>Next hour</button><button type="button" className="btn btn-secondary" aria-pressed={!moving} onClick={() => { setMoving(v => !v); setPlaying(false); }}>{moving ? "Pause motion" : "Resume motion"}</button></div></div>
      <label className="ef-time"><span>Time of day <strong>{hourLabel(hour)}</strong></span><input aria-label="Scenario hour" type="range" min="0" max="23" step="1" value={hour} onChange={e => { setHour(Number(e.target.value)); setPlaying(false); }} /><span className="ef-time-ends"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></span></label>
      {day.ready ? <><FlowDiagram row={row} config={config} panelCount={sizing.panels} onSelect={setSelected} selected={selected} moving={moving} /><div className="ef-metrics" aria-label="Scenario day results"><div><span>Solar before curtailment</span><strong>{fmt(day.totals.pvAcKwh)} kWh/day</strong></div><div><span>Grid import</span><strong>{fmt(day.totals.importKwh)} kWh/day</strong></div><div><span>Demand not served</span><strong>{fmt(day.totals.unservedKwh)} kWh/day</strong></div><div><span>Battery at midnight</span><strong>{fmt(day.totals.endingSocPct, 1)}%</strong></div></div></> : <div className="ef-alert" role="status"><strong>Review scenario inputs</strong><ul>{day.errors.map(error => <li key={error}>{error}</li>)}</ul></div>}
      <div className="ef-explainer" aria-live="polite"><h3>{detail[0]}</h3><p>{detail[1]}</p><button type="button" className="ef-link" onClick={() => onNavigate(detail[2])}>{detail[3]} →</button></div>
      <p className="ef-caption">Energy paths, not a wiring diagram. Hourly averages do not represent startup peaks. The day starts with stored energy; a lower ending SOC means that day cannot repeat indefinitely. Scenario controls do not change the approved design or quotation.</p>
    </section>
    <section className="card"><h3>Change the conditions</h3><div className="ef-grid"><NumberField label="Peak sun hours (PSH/day)" value={config.psh} max={12} onChange={v => update("psh", v)} /><NumberField label="Available solar resource (%)" value={config.weatherPct} max={100} onChange={v => update("weatherPct", v)} /><NumberField label="Starting battery SOC (%)" value={config.socPct} max={100} onChange={v => update("socPct", v)} /><NumberField label="Battery reserve (%)" value={config.reservePct} max={100} onChange={v => update("reservePct", v)} /></div>
      <div className="ef-checks"><label><input type="checkbox" checked={config.gridAvailable} disabled={config.topology === "OFF_GRID"} onChange={e => update("gridAvailable", e.target.checked)} /> Utility available</label><label><input type="checkbox" checked={config.islandCapable} disabled={config.topology === "GRID_TIED"} onChange={e => update("islandCapable", e.target.checked)} /> Assume reviewed island-capable backup arrangement</label><label><input type="checkbox" checked={config.exportAllowed} disabled={config.topology === "OFF_GRID"} onChange={e => update("exportAllowed", e.target.checked)} /> Assume export permitted</label></div>
      {(!row?.grid && !row?.energised) && day.ready && <p className="ef-alert">PV is disconnected: this scenario has no available grid reference or assumed island-capable arrangement.</p>}
      <p className="ef-caption">PSH starts from the project value; weather percentage scales it for this example. This is not measured roof irradiance or a seasonal reliability study. Export and islanding assumptions need equipment and utility approval.</p>
      <details><summary>Explore a larger system</summary><div className="ef-grid"><NumberField label="Scenario PV capacity (kWp)" value={config.pvKwp} onChange={v => update("pvKwp", v)} /><NumberField label="Scenario inverter ceiling (kW)" value={config.inverterKw} onChange={v => update("inverterKw", v)} /><NumberField label="Scenario battery capacity (kWh)" value={config.batteryKwh} onChange={v => update("batteryKwh", v)} /><NumberField label="Scenario battery power ceiling (kW)" value={config.batteryPowerKw} onChange={v => update("batteryPowerKw", v)} /></div><p className="ef-caption">Capacities start from project sizing; battery power starts from its available continuous rating, or zero when unknown. Both charging and discharging need a reviewed limit. Larger scenario hardware is not automatically a compatible product selection.</p><button type="button" className="btn btn-secondary" onClick={() => { setConfig(baseline(project, sizing, batteryHardware)); setHour(12); setPlaying(false); }}>Reset conditions to project sizing</button></details>
    </section>
    <section className="card"><h3>Build the appliance picture</h3><p className="ef-caption">Switch a load out of this scenario to explore its contribution. Existing design rows stay intact. New appliance estimates start in backup scope and need review.</p>
      <div className="ef-loads">{combined.map(item => <label key={item.id}><input type="checkbox" checked={!disabledIds.includes(item.id)} onChange={e => setDisabledIds(ids => e.target.checked ? ids.filter(id => id !== item.id) : [...ids, item.id])} /><span>{item.name}<small>{fmt(item.ratedW, 0)} W × {fmt(item.qty, 0)} · {fmt(item.dayHours)} day h / {fmt(item.nightHours)} night h{item.origin === "energy-flow" ? " · added estimate" : ""}</small></span></label>)}</div>
      <form onSubmit={addAppliance} className="ef-appliance-form"><label className="ef-field"><span>Appliance name</span><input maxLength="100" value={appliance.name} onChange={e => setAppliance(a => ({ ...a, name: e.target.value }))} placeholder="e.g. Study lights" /></label><NumberField label="Appliance rated power (W)" value={appliance.watts} min={1} max={100000} onChange={v => setAppliance(a => ({ ...a, watts: v }))} /><NumberField label="Appliance day hours" value={appliance.day} max={12} onChange={v => setAppliance(a => ({ ...a, day: v }))} /><NumberField label="Appliance night hours" value={appliance.night} max={12} onChange={v => setAppliance(a => ({ ...a, night: v }))} /><button type="submit" className="btn btn-secondary">Add to scenario</button></form>
      {day.ready && comparison.ready && <p>Scenario appliance demand: <strong>{fmt(day.totals.demandKwh)} kWh/day</strong> · change from current loads: <strong>{fmt(day.totals.demandKwh - comparison.totals.demandKwh)} kWh/day</strong>.</p>}
      <div className="ef-actions"><button type="button" className="btn btn-primary" disabled={!additions.length || !day.ready} onClick={prepare}>Prepare added appliances</button><button type="button" className="btn btn-secondary" onClick={() => onNavigate("loads")}>Open Load Assessment</button></div><p className="ef-caption">Preparation includes all added appliance rows, even if switched off for a scenario. Existing-load switches and larger-system sliders are exploration only. Review draft rows and click Update Sizing to refresh the actual equipment recommendations.</p><div role="status" className="ef-message">{message}</div>
    </section>
    <section className="card"><h3>The equipment behind the design</h3><p className="ef-caption">These cards use the current project sizing, not the exploration sliders. {hasUnappliedLoadChanges ? "Draft load changes are waiting for Update Sizing." : "Apply reviewed load changes to refresh these recommendations."}</p><div className="ef-equipment">
      {[["PV array", rating(sizing.actualKwp, "kWp"), `${sizing.panels || 0} panels · roof fit ${panelLayout?.estimatedPanelsThatFit ?? "not confirmed"}.`, "roof-layout", "Review roof layout"], ["Inverter", rating(sizing.inverterKw, "kW"), equipment.models?.inverter || "Model, phase, surge and compatibility need review.", "inverter", "Review inverter"], ["Battery", rating(sizing.batteryKwh, "kWh"), equipment.models?.battery || "Review usable energy, power, BMS and reserve.", "battery", "Review battery"], ["Breakers & protection", "Engineering selection needed", "Cable ampacity, fault level, DC ratings, earthing and discrimination determine device ratings.", "eng-compliance", "Review protection"], ["Cables & metering", "Build the installation pack", "Use the electrical assessment and BOS list to review routes, meter/CT placement and quantities.", "accessories", "Review BOS list"], ["Commission & deliver", "Evidence before handover", "Record the as-built system, tests, settings and customer handover.", "delivery", "Open delivery"]].map(([title, value, note, target, label]) => <article key={title}><span>{title}</span><strong>{value}</strong><p>{note}</p><button type="button" className="ef-link" onClick={() => onNavigate(target)}>{label} →</button></article>)}
    </div></section>
    <section className="card"><h3>Bring in measured energy</h3><p>Use an energy-meter export to build the sizing basis. LG ThinQ can add supported appliance status and historical energy detail; actual devices, permissions and country support still need checking.</p><div className="ef-actions"><button type="button" className="btn btn-secondary" onClick={() => onNavigate("energy-import")}>Open Energy Data Import</button><a href="https://www.home-assistant.io/integrations/lg_thinq/" target="_blank" rel="noreferrer">LG ThinQ data capabilities ↗</a></div><p className="ef-caption">No device connection or remote control is enabled here. ThinQ's documented energy totals are historical, updated through the previous day. They do not provide the fast demand or starting-surge measurement needed to prove inverter capacity.</p></section>
    {row && <details className="card"><summary>Check the numbers and model boundaries</summary><div className="ef-table-wrap"><table><caption>{hourLabel(hour)}–{hourLabel((hour + 1) % 24)} · simulated hourly average power at the AC-equivalent bus</caption><thead><tr><th>Energy path</th><th>kW</th></tr></thead><tbody>{[["PV available after project performance ratio", row.pvAvailableKw], ["Grid import", row.importKw], ["Battery discharge", row.dischargeKw], ["Loads served", row.servedKw], ["Battery charge", row.chargeKw], ["Grid export", row.exportKw], ["PV curtailed / clipped", row.curtailedKw], ["Demand not served", row.unservedKw], ["AC balance residual", row.balanceErrorKw]].map(([label, value]) => <tr key={label}><th>{label}</th><td>{fmt(value, 6)}</td></tr>)}</tbody></table></div><p className="ef-caption">Charge and discharge efficiencies are each 95% assumptions; storage loss is tracked separately from the AC bus. Profiles spread duty-adjusted appliance energy across 06:00–18:00 and 18:00–06:00; they do not apply the sizing engine's diversity factors or resolve actual schedules. Generator dispatch, three-phase imbalance, reactive power, battery degradation and transient/fault behaviour are outside this teaching model. Project engineering pages and their existing checks remain the sizing authority.</p></details>}
  </div>;
}

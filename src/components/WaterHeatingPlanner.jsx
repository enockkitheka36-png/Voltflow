import React, { useState } from "react";
import {
  calculateWaterHeating, normalizeWaterHeating, WATER_METHODS, WATER_MONTHS, WATER_HEATING_SOURCES,
  WATER_HEATING_LOAD_ID, waterHeatingLoadCandidates, reconcileWaterHeatingLoads, waterHeatingQuote, waterHeatingReportSection,
} from "../utils/waterHeating.js";
import "./WaterHeatingPlanner.css";

const number = (n, d = 2) => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d }) : "—";
const money = n => Number.isFinite(n) ? `KES ${number(n, 0)}` : "Price not entered";
function Numeric({ label, value, onChange, min = 0, max, hint }) {
  return <label className="wh-field"><span>{label}</span><input type="number" step="any" min={min} max={max} value={value} onChange={e => onChange(e.target.value)} />{hint && <small>{hint}</small>}</label>;
}
function Select({ label, value, onChange, options }) {
  return <label className="wh-field"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}>{options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>;
}
export function WaterHeatingSummary({ input, technical = false }) {
  const section = waterHeatingReportSection(input, technical);
  if (!section) return null;
  return <section className="wh-report"><h3>{section.heading}</h3>{section.type === "kv" ? <dl>{section.items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : <ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul>}{section.note && <p>{section.note}</p>}</section>;
}
export default function WaterHeatingPlanner({ project, onChange, draftLoads = [], committedLoads = [], onPrepareLoads, onNavigate }) {
  const input = normalizeWaterHeating(project.waterHeating);
  const result = calculateWaterHeating(input), quote = waterHeatingQuote(input);
  const [replacementIds, setReplacementIds] = useState([]);
  const [confirmAdditional, setConfirmAdditional] = useState(false);
  const [message, setMessage] = useState("");
  const candidates = waterHeatingLoadCandidates(draftLoads);
  const update = (key, value) => { onChange({ ...input, [key]: value }); setMessage(""); };
  const field = (key, label, extra = {}) => <Numeric key={key} label={label} value={input[key]} onChange={value => update(key, value)} {...extra} />;
  const isSolar = input.method !== "HEAT_PUMP", isHp = input.method !== "SOLAR_THERMAL";
  const linked = committedLoads.some(l => l.id === WATER_HEATING_LOAD_ID);
  const example = () => {
    onChange({ ...input, enabled: true, dailyLitres: 200, inletC: 20, deliveryC: 45, storageC: 60, peakLitres: 100, peakHours: 1,
      tankLitres: 200, usableStoragePct: 80, lossPct: 15, recoveryHours: 8, cop: 3, ambientC: 20, heatPumpThermalKw: 2,
      heatPumpMaxInputKw: 1, surgeMultiplier: 2, powerFactor: 0.95, backupKw: 3, collectorAreaM2: 4, collectorEfficiencyPct: 40,
      monthlyIrradiation: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5], performanceReference: "Synthetic worked example; replace with supplier/site evidence",
      solarReference: "Synthetic constant resource, not measured Kenya weather", loadIntegration: false, includeInQuote: false });
    setMessage("Worked example loaded. Its demand, climate and performance are illustrative. Replace them before using the design.");
  };
  const prepare = () => {
    try {
      const rows = reconcileWaterHeatingLoads(input, draftLoads, replacementIds, confirmAdditional);
      onChange({ ...input, loadIntegration: true }); onPrepareLoads(rows);
      setReplacementIds([]);
      setMessage("One water-heating row is prepared in draft loads. Open Load Assessment and click Update Sizing to apply it. Repeating this step replaces that row.");
    } catch (error) { setMessage(error.message); }
  };
  return <div className="wh-planner" aria-label="Water heating planner">
    <section className="card wh-intro"><div><p className="wh-eyebrow">Demand → equipment → electrical loads</p><h2>Water heating</h2><p>Compare heat pumps and solar thermal for domestic or commercial hot water. This first version sizes water heating; space heating and swimming pools need separate models.</p></div>
      <div className="wh-actions"><label className="wh-check"><input type="checkbox" checked={input.enabled} onChange={e => update("enabled", e.target.checked)} />Include water heating in this project</label><button type="button" className="btn btn-secondary" onClick={example}>Try a worked example</button></div>
      {!input.enabled && <p className="wh-note">Exploration mode. Enable the module to include it in project readiness and reports. Existing electrical load rows are retained until you explicitly remove or replace them.</p>}
    </section>
    <section className="card"><h3>1. Hot-water demand and storage</h3><p className="wh-caption">Water volumes are measured at the delivery temperature, after mixing. Temperatures and loss allowances below are editable planning assumptions.</p>
      <div className="wh-grid">{field("dailyLitres", "Delivered water (L/day)")}{field("inletC", "Incoming water (°C)", { max: 60 })}{field("deliveryC", "Delivery temperature (°C)", { max: 80 })}{field("storageC", "Tank storage temperature (°C)", { max: 90 })}
        {field("peakLitres", "Water used in peak draw (L)")}{field("peakHours", "Peak draw duration (hours)", { max: 24 })}{field("tankLitres", "Selected tank size (L)")}{field("usableStoragePct", "Usable stored-water fraction (%)", { max: 100 })}
        {field("lossPct", "Tank / pipe heat uplift (%)", { max: 100, hint: "Adds this percentage to useful heat demand; avoid counting it again in collector-loop efficiency." })}{field("recoveryHours", "Recovery time available (hours/day)", { max: 24 })}{field("operatingDays", "Operating days per year", { min: 1, max: 365 })}
      </div>
      {result.demand && <div className="wh-metrics" aria-label="Hot-water demand results"><div><span>Useful heat</span><strong>{number(result.demand.usefulKwh)} kWh thermal/day</strong></div><div><span>Including heat losses</span><strong>{number(result.demand.heatKwh)} kWh thermal/day</strong></div><div><span>No-sun heat output required</span><strong>{number(result.demand.requiredThermalKw)} kW thermal</strong></div><div><span>Tank needed if no peak recovery</span><strong>{number(result.demand.minimumTankWithoutRecoveryLitres, 0)} L</strong></div></div>}
    </section>
    <section className="card"><h3>2. Select the heating system</h3><div className="wh-grid"><Select label="System to use" value={input.method} onChange={value => update("method", value)} options={Object.entries(WATER_METHODS)} />
      {field("auxiliaryW", "Circulation and control power (W)")}{field("auxiliaryHours", "Auxiliary operating time (hours/day)", { max: 24 })}{field("auxiliarySurgeMultiplier", "Auxiliary electrical starting multiplier", { min: 1, max: 10 })}{field("powerFactor", "Combined electrical power factor", { min: 0, max: 1 })}</div>
      <details open={isHp}><summary>Heat-pump performance at site conditions</summary><p className="wh-caption">Use output and COP at the same ambient and tank-water conditions. Maximum electrical input must include any integral resistance booster. A COP is an operating-point assumption, not an annual performance guarantee.</p><div className="wh-grid">
        {field("cop", "COP at selected conditions", { min: 1, max: 8 })}{field("ambientC", "Ambient temperature for rating (°C)", { min: -20, max: 55 })}{field("heatPumpThermalKw", "Available heat-pump output (kW thermal)")}{field("heatPumpMaxInputKw", "Maximum heat-pump electrical input (kW)")}{field("surgeMultiplier", "Heat-pump electrical starting multiplier", { min: 1, max: 10 })}
        <label className="wh-field wh-wide"><span>Performance source / model and water-temperature conditions</span><input value={input.performanceReference} onChange={e => update("performanceReference", e.target.value)} placeholder="Manufacturer model, curve/test point, water temperatures, source date" /></label></div></details>
      <details open={isSolar}><summary>Solar collectors and monthly resource</summary><p className="wh-caption">Enter monthly mean daily irradiation on the collector plane, including orientation and shading assumptions. The PV project's peak-sun-hours setting is not silently substituted here.</p><div className="wh-grid">
        {field("collectorAreaM2", "Installed collector aperture area (m²)")}{field("collectorEfficiencyPct", "Net collector-loop efficiency (%)", { max: 100, hint: "Heat delivered to tank / incident solar energy; confirm against operating conditions." })}{field("targetSolarPct", "Design-month solar contribution target (%)", { max: 100 })}
        <Select label="Solar collector design month" value={String(input.solarDesignMonth)} onChange={value => update("solarDesignMonth", value)} options={[["LOWEST_SUN", "Lowest irradiation month"], ...WATER_MONTHS.map((month, i) => [String(i), month])]} />
        {field("backupKw", "Electric resistance backup rating (kW)")}{field("backupEfficiencyPct", "Electric backup efficiency (%)", { max: 100 })}
        <label className="wh-field wh-wide"><span>Solar resource / collector-performance source</span><input value={input.solarReference} onChange={e => update("solarReference", e.target.value)} placeholder="Site, tilt, weather source and period; collector test data" /></label></div>
        <div className="wh-months">{WATER_MONTHS.map((month, i) => <Numeric key={month} label={`${month} (kWh/m²/day)`} min={0} max={15} value={input.monthlyIrradiation[i]} onChange={value => update("monthlyIrradiation", input.monthlyIrradiation.map((h, j) => j === i ? value : h))} />)}</div>
        {result.solarSizing && <div className="wh-note">For {number(result.solarSizing.targetSolarPct, 0)}% of mean daily heat in {result.solarSizing.designMonth}, the estimated collector aperture area is <strong>{result.solarSizing.targetAreaM2 === null ? "not achievable with zero irradiation" : `${number(result.solarSizing.targetAreaM2)} m²`}</strong>. Confirm actual panel aperture dimensions, available roof space and storage behaviour.
          {result.solarSizing.targetAreaM2 > 0 && result.solarSizing.targetAreaM2 <= 10000 && <div className="wh-actions"><button type="button" className="btn btn-secondary" onClick={() => update("collectorAreaM2", Math.ceil(result.solarSizing.targetAreaM2 * 100) / 100)}>Use estimated collector area</button></div>}</div>}
      </details>
    </section>
    <section className="card"><h3>3. Compare energy and running cost</h3><div className="wh-grid">{field("tariffKes", "Reviewed electricity price (KES/kWh)")}{field("baselineEfficiencyPct", "Existing electric heater efficiency (%)", { max: 100 })}
      <div className="wh-field"><span>Project electricity-price reference</span><button type="button" className="btn btn-secondary" onClick={() => update("tariffKes", Number.isFinite(Number(project.gridTariff)) ? project.gridTariff : "")}>Copy project price ({number(Number(project.gridTariff))} KES/kWh)</button><small>Confirm the applicable marginal price. This does not validate a tariff.</small></div></div>
      <div className="wh-table-wrap"><table><caption>Same water demand; alternative equipment assumptions</caption><thead><tr><th>System</th><th>Electricity / year</th><th>Energy cost / year</th><th>Saving vs existing heater</th><th>Installed package price, excl. tax (KES)</th><th>Simple payback</th></tr></thead><tbody>
        {result.baseline && <tr><th>{result.baseline.label}</th><td>{number(result.baseline.annualKwh, 0)} kWh</td><td>{money(result.baseline.annualCostKes)}</td><td>Reference</td><td>Existing system</td><td>—</td></tr>}
        {Object.entries(WATER_METHODS).map(([key, label]) => { const scenario = result.scenarios.find(s => s.id === key); return <tr key={key} className={input.method === key ? "wh-selected" : ""}><th>{label}{input.method === key && <span className="wh-badge">Selected</span>}</th>
          <td>{scenario?.ready ? `${number(scenario.annualKwh, 0)} kWh` : <span title={scenario?.errors?.join(" ")}>Inputs / capacity review needed</span>}</td><td>{scenario?.ready ? money(scenario.annualCostKes) : "—"}</td><td>{scenario?.ready ? money(scenario.annualSavingKes) : "—"}</td>
          <td><input aria-label={`${label} installed package price (KES)`} type="number" min="0" step="any" value={input.costs[key]} onChange={e => update("costs", { ...input.costs, [key]: e.target.value })} /></td><td>{scenario?.ready && scenario.simplePaybackYears !== null ? `${number(scenario.simplePaybackYears, 1)} years` : "Not established"}</td></tr>; })}
      </tbody></table></div><p className="wh-caption">Water-heating comparison only, against an existing electric resistance heater. Flat entered electricity price; uniform operating days; no maintenance, financing or PV savings included. Payback uses the entered package price before tax. These savings are not added to the PV financial model.</p>
      {result.errors.length > 0 && <div className="wh-errors" role="status"><strong>Complete or review these inputs</strong><ul>{result.errors.map(error => <li key={error}>{error}</li>)}</ul></div>}
      {result.warnings.length > 0 && <ul className="wh-notes">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      {isSolar && result.selected?.monthly && <details><summary>Monthly heat balance</summary><div className="wh-table-wrap"><table><caption>Average operating day in each month; excess solar heat is not credited</caption><thead><tr><th>Month</th><th>Irradiation kWh/m²/day</th><th>Heat needed kWh/day</th><th>Usable solar heat kWh/day</th><th>Backup heat kWh/day</th><th>Electricity kWh/day</th></tr></thead><tbody>{result.selected.monthly.map(m => <tr key={m.month}><th>{m.month}</th><td>{number(m.irradiation)}</td><td>{number(m.heatKwh)}</td><td>{number(m.solarKwh)}</td><td>{number(m.residualHeatKwh)}</td><td>{number(m.dailyElectricKwh)}</td></tr>)}</tbody></table></div></details>}
    </section>
    <section className="card"><h3>4. Connect to PV / battery sizing</h3><p className="wh-caption">An explicit load row carries electrical energy into Load Assessment. Thermal collector area is separate from PV area. Review the shared roof space and coincident electrical peak.</p><div className="wh-grid">
      <Select label="Heater electrical supply" value={input.supplyScope} onChange={value => update("supplyScope", value)} options={[["GRID_ONLY", "Grid only — exclude from PV / battery"], ["SOLAR", "Daytime solar offset"], ["BACKUP", "Include in backup sizing"]]} />
      <Select label="Electrical energy for load sizing" value={input.sizingBasis} onChange={value => update("sizingBasis", value)} options={[["WORST_MONTH", "Worst monthly mean"], ["NO_SUN", "No-sun day — required for backup"], ["ANNUAL_AVERAGE", "Annual average — review low-sun demand"]]} />{field("daytimePct", "Daytime share of electricity (%)", { max: 100 })}</div>
      {["EV charging", "Mini-grid"].includes(project.systemType) && <p className="wh-note">This project uses aggregate EV or community demand. Water-heating appliance rows do not automatically change those totals. Keep this scenario separate and review any contribution within that aggregate model.</p>}
      {result.ready && <p className="wh-note">Selected case: <strong>{number(result.selected.sizingDailyKwh)} kWh electrical/day</strong>, {number(result.selected.electricKw)} kW maximum input; no-sun heat recovery {number(result.selected.noSunRecoveryHours)} hours. Load rows use energy-equivalent hours, with phase and electrical starting data requiring review.</p>}
      {candidates.length > 0 && <fieldset className="wh-replacement"><legend>Existing heaters — prevent double counting</legend><p>Select only loads replaced by this system. Other appliance loads are retained.</p>{candidates.map(row => <label className="wh-check" key={row.id}><input type="checkbox" checked={replacementIds.includes(row.id)} onChange={e => setReplacementIds(ids => e.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} />Replace {row.name}</label>)}<label className="wh-check"><input type="checkbox" checked={confirmAdditional} onChange={e => setConfirmAdditional(e.target.checked)} />Any heaters left unselected serve additional, separate hot-water demand.</label></fieldset>}
      <div className="wh-actions"><button type="button" className="btn btn-primary" disabled={!input.enabled || !result.ready || !(result.selected?.sizingDailyKwh > 0)} onClick={prepare}>Prepare water-heating load</button><button type="button" className="btn btn-secondary" onClick={() => onNavigate("loads")}>Open Load Assessment</button>
        {(linked || draftLoads.some(l => l.id === WATER_HEATING_LOAD_ID)) && <button type="button" className="btn btn-secondary" onClick={() => { onPrepareLoads(draftLoads.filter(l => l.id !== WATER_HEATING_LOAD_ID)); onChange({ ...input, loadIntegration: false }); setMessage("Planner row removed from draft loads. Open Load Assessment and Update Sizing to apply removal."); }}>Remove planner row from draft loads</button>}</div>
      <p className="wh-caption">{input.loadIntegration ? "Load connection requested. Re-prepare and Update Sizing whenever these inputs change." : "Currently separate: water-heating demand is not automatically added to PV/battery sizing."}</p>
    </section>
    <section className="card"><h3>5. Quote and review</h3><label className="wh-check"><input type="checkbox" checked={input.includeInQuote} onChange={e => update("includeInQuote", e.target.checked)} />Include the selected installed package in the project quote</label><p className="wh-caption">Use a KES package price above. It should cover the water-heating equipment, tank, collectors where selected, plumbing and installation; exclude costs already priced in the PV package. The existing project contingency and the selected tax treatment apply once.</p>
      {input.includeInQuote && <div className="wh-grid"><Select label="Reviewed water-heating tax treatment" value={input.quoteTaxCode} onChange={value => update("quoteTaxCode", value)} options={[["", "Select after review"], ["VAT_STANDARD", "Project standard VAT rate"], ["VAT_ZERO", "Zero-rated — supporting basis required"], ["VAT_EXEMPT", "Exempt — supporting basis required"]]} /><label className="wh-field wh-wide"><span>Price reference, package scope and tax basis</span><input value={input.quoteReference} onChange={e => update("quoteReference", e.target.value)} /></label></div>}
      {input.includeInQuote && !quote.ready && <ul className="wh-errors">{quote.errors.filter(error => !result.errors.includes(error)).map(error => <li key={error}>{error}</li>)}</ul>}
      <p className="wh-note">Preliminary thermal balance. Final selection needs review of the actual draw schedule, cold-condition performance, tank stratification, water hygiene, mixing/scald and pressure protection, roof loading, airflow, water quality and electrical service. No product certification or local approval is implied.</p>
      <details><summary>Calculation basis and references</summary><p className="wh-caption">Useful heat = litres × 4.186 × temperature rise / 3,600. Heat losses are an explicit uplift. Storage accounts for mixing temperatures and usable fraction. Monthly solar heat = collector aperture area × collector-plane irradiation × loop efficiency, capped at demand. Heat-pump electricity = residual heat / entered COP, plus auxiliaries. Backup is checked for a no-sun recovery day.</p><ul>{WATER_HEATING_SOURCES.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul></details>
    </section>
    {message && <p className="wh-message" role="status">{message}</p>}
  </div>;
}

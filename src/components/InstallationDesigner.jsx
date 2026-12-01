import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildInstallationDesign, INSTALLATION_STEPS, INSTALLATION_LAYERS, INSTALLATION_REFERENCE, installationScheduleCsv } from "../utils/installationDesign.js";
import "./InstallationDesigner.css";

const format = (n, digits = 2) => n != null && Number.isFinite(Number(n)) ? Number(n).toLocaleString(undefined, { maximumFractionDigits: digits }) : "Not entered";
const value = (n, unit) => n == null ? "Needs review" : `${format(n)} ${unit}`;
const SVG_STYLE = `
 .iw-bg{fill:#f4f8fc}.iw-node-box{fill:#fff;stroke:#a7bdcc;stroke-width:1.6}.iw-future{opacity:.15}.iw-part{transition:opacity .5s}
 .iw-current .iw-node-box{stroke:#087c70;stroke-width:3}.iw-part[role=button]{cursor:pointer}.iw-part[role=button]:focus-visible .iw-node-box{stroke:#087dad;stroke-width:4}
 .iw-node-title{font:700 13px system-ui,sans-serif;fill:#18374c}.iw-node-text{font:11px system-ui,sans-serif;fill:#456074}.iw-label{font:11px system-ui,sans-serif;fill:#284a60;paint-order:stroke;stroke:#f4f8fc;stroke-width:4;stroke-linejoin:round}
 .iw-caption{font:12px system-ui,sans-serif;fill:#4a6478}.iw-heading{font:700 23px system-ui,sans-serif;fill:#17364b}.iw-draft{font:700 12px system-ui,sans-serif;fill:#956019}
 .iw-wire{fill:none;stroke-width:3;stroke-linejoin:round}.iw-wire-dc{stroke:#c95545}.iw-wire-battery{stroke:#9b6142}.iw-wire-ac{stroke:#5a6faf}.iw-wire-pe{stroke:#15834d;stroke-dasharray:10 3}.iw-wire-data{stroke:#008e9d;stroke-dasharray:5 5}
 .iw-active-wire{stroke-dasharray:1300;stroke-dashoffset:1300;animation:iw-draw 1.8s ease forwards}.iw-active-wire.iw-wire-data{stroke-dasharray:5 5;stroke-dashoffset:0;animation:iw-appear .8s ease}
 .iw-panel{fill:#2c6c88;stroke:#a9dce7;stroke-width:1}.iw-module-line{stroke:#8ac9db;stroke-width:.5}.iw-roof{fill:#dfe8f0;stroke:#7e99ac;stroke-width:2}
 .iw-hidden{display:none}svg[data-export=yes] .iw-future{opacity:1}svg[data-export=yes] .iw-hidden{display:initial}svg[data-export=yes] *{animation:none!important;transition:none!important;stroke-dashoffset:0!important}
 @keyframes iw-draw{to{stroke-dashoffset:0}}@keyframes iw-appear{from{opacity:0}to{opacity:1}}
 @media(prefers-reduced-motion:reduce){.iw-part{transition:none}.iw-active-wire{animation:none;stroke-dashoffset:0;stroke-dasharray:none}.iw-active-wire.iw-wire-data{stroke-dasharray:5 5}}
`;

function InstallationDiagram({ model, stage, layers, motion, onNode, svgRef, projectName }) {
  const nodeText = node => {
    switch (node.id) {
      case "pv": return [`${model.panels || "?"} modules · ${value(model.pvKwp, "kWp")}`, model.models.panel || "Module model unconfirmed"];
      case "dc": return ["Per-string isolation / protection", "Independent MPPT channels", "SPD shunt · ratings: review"];
      case "inverter": return [model.models.inverter || "Model unconfirmed", value(model.inverterKw, "kW applied sizing"), "PV / GRID / AC OUT / BAT", "Functional ports only"];
      case "battery": return [model.models.battery || "Model unconfirmed", value(model.batteryKwh, "kWh applied sizing")];
      case "battery_protection": return ["DC-rated fuse / breaker", "Isolation and cable: review"];
      case "utility": return ["Service / export: review"];
      case "meter": return ["CT direction / phase: review"];
      case "normal_db": return ["Main / final protection", "Circuit ratings: review"];
      case "grid_protection": return ["AC breaker / RCD review", "AC SPD shunt shown"];
      case "load_db": return ["Breaker / RCD selection", "Neutral arrangement: review"];
      case "backup_loads": return ["Reviewed circuit schedule"];
      case "earth": return ["No neutral bond or DC-pole earth connection specified"];
      default: return ["Connectivity / portal / settings", "No live connection enabled"];
    }
  };
  return <svg ref={svgRef} className="iw-svg" viewBox="0 0 1240 735" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Animated draft installation single-line concept" data-motion={motion ? "yes" : "no"}>
    <style>{SVG_STYLE}</style><title>Voltflow draft installation design</title><desc>Stages reveal roof modules, independent PV circuits, protection, inverter, battery, AC distribution, protective bonding and communications. This is not an energisation sequence or a construction drawing. Circuit and string schedules follow.</desc>
    <rect className="iw-bg" width="1240" height="735" rx="18" /><text className="iw-heading" x="35" y="37">Installation design · {model.topology.replaceAll("_", " ")}</text><text className="iw-caption" x="35" y="61">{String(projectName || "Project").slice(0, 70)} · Functional single-line concept · Not to scale</text><text className="iw-draft" x="35" y="85">DRAFT — ENGINEERING REVIEW REQUIRED · {model.conflicts} detected conflicts</text>
    <path d="M25 345 V130 L170 100 L315 130 V345 Z" className="iw-roof" opacity=".5" /><text x="45" y="365" className="iw-caption">Roof area {value(model.roof.usableAreaM2, "m² usable")} · fit {model.roof.fit ?? "unconfirmed"} modules</text>
    {model.edges.map(edge => <g key={edge.id} className={`iw-part ${edge.stage > stage ? "iw-future" : ""} ${!layers[edge.kind] ? "iw-hidden" : ""}`} data-install-stage={edge.stage} data-kind={edge.kind}>
      <path d={edge.path} pathLength="1300" className={`iw-wire iw-wire-${edge.kind} ${motion && edge.stage === stage ? "iw-active-wire" : ""}`} />
      <title>{`${edge.label} · ${edge.relation}`}</title>
    </g>)}
    {model.nodes.map(node => <g key={node.id} role="button" tabIndex="0" aria-label={`Inspect ${node.title}`} className={`iw-part ${node.stage > stage ? "iw-future" : ""} ${node.stage === stage ? "iw-current" : ""}`} data-install-stage={node.stage}
      onClick={() => onNode(node)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNode(node); } }} transform={`translate(${node.x},${node.y})`}>
      <rect width={node.w} height={node.h} rx="12" className="iw-node-box" />
      <text className="iw-node-title" x={node.w / 2} y="25" textAnchor="middle">{node.title}</text>
      {node.id === "pv" ? <>
        {model.strings.slice(0, 4).map((s, row) => <g key={`${s.id}_${row}`} transform={`translate(14,${44 + row * 35})`}><text x="0" y="17" className="iw-node-text">{s.id.slice(0, 8)}</text>
          {Array.from({ length: Math.min(s.panelCount || 0, 6) }, (_, i) => <g key={i} transform={`translate(${43 + i * 23},0)`}><rect className="iw-panel" x="0" y="0" width="20" height="27" rx="2" /><path className="iw-module-line" d="M10 0 V27 M0 9 H20 M0 18 H20" /></g>)}
          <text x="235" y="17" textAnchor="end" className="iw-node-text">{s.panelCount || "?"} ×</text></g>)}
        {!model.strings.length && <text x="15" y="70" className="iw-node-text">String plan needs review</text>}
        <text x="14" y="193" className="iw-node-text">{model.strings.length} strings · first 4 shown symbolically</text><text x="14" y="210" className="iw-node-text">{model.panels || "?"} modules · {value(model.pvKwp, "kWp")}</text>
      </> : nodeText(node).map((line, i) => <text key={i} x={node.w / 2} y={node.id === "earth" ? 43 : 46 + i * 19} textAnchor="middle" className="iw-node-text">{line}</text>)}
      {node.id === "inverter" && <g className="iw-node-text"><circle cx="0" cy="70" r="4" fill="#c95545" /><text x="8" y="128">PV</text>{model.hasGrid && <><circle cx="185" cy="105" r="4" fill="#5a6faf" /><text x="177" y="128" textAnchor="end">GRID</text></>}{model.hasBattery && <><circle cx="185" cy="165" r="4" fill="#5a6faf" /><text x="177" y="158" textAnchor="end">AC OUT</text><circle cx="130" cy="200" r="4" fill="#9b6142" /><text x="130" y="188" textAnchor="middle">BAT</text><circle cx="55" cy="200" r="4" fill="#008e9d" /><text x="55" y="188" textAnchor="middle">BMS</text></>}<circle cx="165" cy="200" r="4" fill="#15834d" /><text x="165" y="188" textAnchor="middle">PE</text></g>}
    </g>)}
    <text x="312" y="187" className="iw-label">PV ±</text><text x="533" y="187" className="iw-label">MPPT</text>
    {model.hasBattery && <><text x="537" y="499" className="iw-label">BAT ±</text><text x="471" y="367" className="iw-label">BMS data · separate cable</text><text x="808" y="382" className="iw-label">{model.topology === "HYBRID" ? "BACKUP · isolated circuits" : "AC OUTPUT"}</text></>}
    {model.hasGrid && <text x="793" y="193" className="iw-label">GRID AC</text>}
    <text x="35" y="690" className="iw-caption">Functional circuits, not conductor counts. SPD paths are shunts; no DC pole is bonded to PE. Crossings without dots are not junctions.</text>
    <text x="35" y="711" className="iw-draft">Stage playback explains the design. It does not prescribe connection, isolation, testing or energisation order.</text>
  </svg>;
}

function download(text, type, filename) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function InstallationDesigner({ project, sizing, stringPlan, roofGeometry, panelLayout, simulation, accessoriesBoQ, hasUnappliedLoadChanges, onNavigate }) {
  const model = useMemo(() => buildInstallationDesign({ project, sizing, stringPlan, roofGeometry, panelLayout, simulation, accessoriesBoQ, hasUnappliedLoadChanges }), [project, sizing, stringPlan, roofGeometry, panelLayout, simulation, accessoriesBoQ, hasUnappliedLoadChanges]);
  const [stage, setStage] = useState(0), [playing, setPlaying] = useState(false), [motion, setMotion] = useState(true), [reduced, setReduced] = useState(false), [zoom, setZoom] = useState(0);
  const [layers, setLayers] = useState({ dc: true, battery: true, ac: true, pe: true, data: true });
  const [inspected, setInspected] = useState(""); const svgRef = useRef(null);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => { setReduced(query.matches); if (query.matches) { setPlaying(false); setMotion(false); } };
    changed(); query.addEventListener("change", changed); return () => query.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (stage >= INSTALLATION_STEPS.length - 1) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setStage(s => s + 1), 3200); return () => window.clearTimeout(timer);
  }, [stage, playing]);
  const choose = index => { setPlaying(false); setStage(index); setInspected(""); };
  const exportSvg = () => {
    const cloned = svgRef.current.cloneNode(true); cloned.setAttribute("data-export", "yes");
    cloned.querySelectorAll("[tabindex]").forEach(el => { el.removeAttribute("tabindex"); el.removeAttribute("role"); });
    download(new XMLSerializer().serializeToString(cloned), "image/svg+xml;charset=utf-8", "voltflow-draft-installation.svg");
  };
  const step = INSTALLATION_STEPS[stage];
  return <div className="iw-designer">
    <section className="card iw-intro"><div><span className="iw-eyebrow">TECHNICAL DESIGN · STAGED WALKTHROUGH</span><h2>See the installation take shape.</h2><p>Build up the roof, circuits and equipment, then inspect the string plan, cable basis and materials.</p></div><span className="iw-badge">Draft · review required</span><div className="iw-actions"><button className="btn btn-secondary" onClick={() => onNavigate("energy-flow")}>Open operating energy flows</button><button className="btn btn-secondary" onClick={() => onNavigate("installer-sim")}>Open roof & as-built tools</button></div></section>
    <div className="iw-basis" aria-label="Applied installation design basis">{[["PV array", value(model.pvKwp, "kWp")], ["Inverter", value(model.inverterKw, "kW")], ["Battery", model.hasBattery ? value(model.batteryKwh, "kWh") : "Outside this topology"], ["String allocation", `${model.assignedPanels} / ${model.panels || "?"} modules`]].map(([label, text]) => <div key={label}><span>{label}</span><strong>{text}</strong></div>)}</div>
    <section className="card iw-workbench" aria-label="Installation animation">
      <div className="iw-controls"><button type="button" className="btn btn-primary" disabled={reduced} onClick={() => { if (playing) { setPlaying(false); setMotion(false); } else { if (stage === 7) setStage(0); setMotion(true); setPlaying(true); } }}>{playing ? "Pause walkthrough" : "Animate installation"}</button><button type="button" className="btn btn-secondary" disabled={stage === 0} onClick={() => choose(stage - 1)}>Previous stage</button><button type="button" className="btn btn-secondary" disabled={stage === 7} onClick={() => choose(stage + 1)}>Next stage</button><button type="button" className="btn btn-secondary" onClick={() => choose(7)}>Show full design</button><button type="button" className="btn btn-secondary" aria-pressed={!motion} disabled={reduced} onClick={() => { setMotion(m => !m); setPlaying(false); }}>{motion ? "Disable drawing motion" : "Enable drawing motion"}</button></div>
      <p className="iw-caption">Presentation stages only — not the safe connection or energisation order. Playback never marks work completed or changes project settings.{reduced ? " Reduced motion is active; select stages manually." : ""}</p>
      <div className="iw-stage-nav" aria-label="Installation design stages">{INSTALLATION_STEPS.map((s, i) => <button type="button" key={s.id} aria-current={stage === i ? "step" : undefined} onClick={() => choose(i)}><span>{String(i + 1).padStart(2, "0")}</span>{s.title}</button>)}</div>
      <div className="iw-layer-controls"><fieldset><legend>Drawing layers</legend>{Object.entries(INSTALLATION_LAYERS).filter(([id]) => id !== "battery" || model.hasBattery).map(([id, label]) => <label key={id}><input type="checkbox" checked={layers[id]} onChange={e => setLayers(previous => ({ ...previous, [id]: e.target.checked }))} /><span className={`iw-key iw-key-${id}`} />{label}</label>)}</fieldset><div className="iw-zoom"><button type="button" className="btn btn-secondary" onClick={() => setZoom(0)}>Fit diagram</button><button type="button" className="btn btn-secondary" onClick={() => setZoom(1)}>Actual size</button><button type="button" className="btn btn-secondary" aria-label="Zoom in installation diagram" onClick={() => setZoom(z => Math.min(2, (z || 1) + .25))}>＋</button><button type="button" className="btn btn-secondary" aria-label="Zoom out installation diagram" onClick={() => setZoom(z => Math.max(.75, (z || 1) - .25))}>−</button></div></div>
      <div className="iw-canvas" role="region" aria-label="Scrollable technical installation diagram" tabIndex="0"><div style={{ width: zoom === 0 ? "100%" : `${1240 * zoom}px` }}><InstallationDiagram model={model} stage={stage} layers={layers} motion={motion && !reduced} svgRef={svgRef} projectName={project.client} onNode={node => { choose(node.stage); setInspected(node.title); }} /></div></div>
      <p className="iw-caption">Use Actual size or zoom and scroll to read the drawing. The schedules below provide the same technical basis in text. Grey components belong to later presentation stages.</p>
      <div className="iw-stage-detail" aria-live="polite"><span>STAGE {stage + 1} OF {INSTALLATION_STEPS.length}{inspected ? ` · ${inspected}` : ""}</span><h3>{step.title}</h3><p>{step.text}</p><button type="button" className="iw-link" onClick={() => onNavigate(step.target)}>Open engineering review →</button></div>
      <div className="iw-actions"><button type="button" className="btn btn-secondary" onClick={exportSvg}>Download full draft schematic (SVG)</button><button type="button" className="btn btn-secondary" onClick={() => download(installationScheduleCsv(model), "text/csv;charset=utf-8", "voltflow-draft-installation-schedule.csv")}>Download technical schedule (CSV)</button></div><p className="iw-caption">Exports contain the full draft, including currently hidden layers, and retain the review labels. They are not issued construction documents.</p>
    </section>
    <section className="card"><h3>String and MPPT schedule</h3><p className="iw-caption">Read from the current project string plan; voltages are recalculated from current module and minimum-temperature inputs. Cold Voc includes documented module tolerance when a supported module is selected. Hot operation, startup, temperature-adjusted currents and all inverter limits still need a complete equipment review.</p><div className="iw-table"><table><caption>Each row remains an independent PV circuit; a common combiner is not assumed.</caption><thead><tr><th>String / roof</th><th>Modules</th><th>MPPT</th><th>Cold Voc</th><th>STC Vmp</th><th>Hot Vmp</th><th>Imp / Isc</th><th>Review</th></tr></thead><tbody>{model.strings.map((s, i) => <tr key={`${s.id}_${i}`}><th>{s.id}<small>{s.roof}</small></th><td>{s.panelCount ?? "?"}</td><td>{s.mppt ?? "?"}</td><td>{value(s.coldVoc, "V")}</td><td>{value(s.stcVmp, "V")}</td><td>{value(s.hotVmp, "V")}</td><td>{format(s.imp)} / {format(s.isc)} A</td><td>{s.issues.length ? s.issues.join("; ") : "Model / site review needed"}{s.originalWarnings.length > 0 && <small>{s.originalWarnings.join("; ")}</small>}</td></tr>)}</tbody></table></div>{!model.strings.length && <p>No valid applied string schedule is available.</p>}<button type="button" className="iw-link" onClick={() => onNavigate("installer-sim")}>Review string assignments and as-built measurements →</button></section>
    <section className="card"><h3>Circuit and protection design basis</h3><div className="iw-table"><table><caption>Existing project entries are not an approval of conductor size or protective device.</caption><thead><tr><th>Circuit</th><th>Cable size</th><th>Route</th><th>Existing current result</th><th>Existing drop</th><th>Protection</th></tr></thead><tbody>{model.cables.map(c => <tr key={c.id}><th>{c.title}<small>{c.source}</small></th><td>{value(c.sizeMm2, "mm²")}</td><td>{value(c.lengthM, "m")}</td><td>{value(c.currentA, "A")}</td><td>{value(c.dropPct, "%")}</td><td>Rating / poles / fault duty unselected</td></tr>)}</tbody></table></div><p className="iw-caption">A changed sketch route suppresses an old voltage-drop result until its electrical calculation basis matches. Existing calculations still require conductor, temperature and loading review. AC conductor counts, phase allocation, N–PE treatment, RCD type and SPD selection depend on the actual installation.</p><button type="button" className="iw-link" onClick={() => onNavigate("eng-compliance")}>Open engineering compliance →</button></section>
    <section className="card"><h3>Materials linked to the project</h3><p className="iw-caption">Planning BOS quantities from the existing project. Some item descriptions contain catalogue defaults; they do not establish approved equipment ratings, suitability or availability.</p><details><summary>View {model.bos.length} planning material lines</summary><div className="iw-table"><table><thead><tr><th>Code</th><th>Planning item</th><th>Quantity</th><th>Basis</th></tr></thead><tbody>{model.bos.map((r, i) => <tr key={`${r.code}_${i}`}><td>{r.code}</td><th>{r.name}</th><td>{format(r.qty)} {r.unit}</td><td>{r.source} · design review</td></tr>)}</tbody></table></div></details><button type="button" className="iw-link" onClick={() => onNavigate("accessories")}>Review quantities and BOS assumptions →</button></section>
    <section className="card iw-review"><h3>Outstanding design review</h3><p><strong>{model.conflicts} detected conflicts</strong> · {model.issues.length} review items. This is not a complete compliance check.</p><ul>{model.issues.map((issue, index) => <li key={`${issue.code}_${index}`}><span className={issue.severity === "conflict" ? "iw-conflict" : ""}>{issue.severity === "conflict" ? "Conflict" : "Review"}</span> {issue.message}</li>)}</ul><p className="iw-caption">{model.disclaimer}</p><a href={INSTALLATION_REFERENCE.url} target="_blank" rel="noreferrer">{INSTALLATION_REFERENCE.title} ↗</a><p className="iw-caption">{INSTALLATION_REFERENCE.note}</p></section>
  </div>;
}

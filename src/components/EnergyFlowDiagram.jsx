import React, { useEffect, useRef } from "react";

/**
 * EnergyFlowDiagram — a bright, animated power-flow illustration driven by the
 * live design numbers (PV generation, daily load, battery, inverter, tariff).
 *
 * It runs a simple day-long energy balance (solar first -> battery -> grid/genset)
 * so the user can scrub through a day, change cloud cover and switch the backup
 * source, and watch energy flow as particles. It is a FEASIBILITY ILLUSTRATION,
 * not metered data. Pure presentational component; it never mutates the project.
 */
const LP = [.30,.26,.25,.25,.32,.55,.95,1.35,1.05,.70,.60,.62,.70,.68,.60,.62,.72,1.05,1.65,1.95,1.80,1.40,.92,.52];
const LP_SUM = LP.reduce((a, b) => a + b, 0);
const HALF_SINE_INTEGRAL = 12 * 2 / Math.PI; // ∫ sin(π(t-6)/12) dt, 6..18 ≈ 7.639
const lerp = (a, b, t) => a + (b - a) * t;
const nn = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export default function EnergyFlowDiagram({ project = {}, sizing = {} }) {
  const rootRef = useRef(null);
  // persistent interaction state (survives re-inits on design change)
  const minuteRef = useRef(360);
  const cloudRef = useRef(0.12);
  const backupRef = useRef(null);
  const playingRef = useRef(false);
  const nowRef = useRef({ pv: 0, bk: 0, home: 0, charge: 0, discharge: 0, exp: 0, soc: 0 });

  // ---- derive real parameters from the design ----
  const systemType = String(project.systemType || "");
  const loadDaily = Math.max(0.5, nn(sizing.dailyKwh, nn(sizing.designDailyKwh, 10)));
  const genDaily = Math.max(0, nn(sizing.annualEnergy, 0) / 365);
  const pvPeak = Math.max(0.1, genDaily / HALF_SINE_INTEGRAL);
  const cap = Math.max(0.5, nn(sizing.batteryKwh, 5));
  const dod = Math.min(1, Math.max(0.3, nn(project.dod, 0.9)));
  const invKw = Math.max(0.5, nn(sizing.inverterKw, 3));
  const bmsKw = nn(sizing.bmsMaxDischargeA, 50) * nn(project.batteryVoltage, 48) / 1000;
  const battKw = Math.max(0.3, Math.min(invKw, bmsKw > 0 ? bmsKw : invKw));
  const tariff = Math.max(1, nn(project.gridTariff, 26));
  const defaultBackup = systemType === "Genset hybrid" ? "genset" : "grid";
  const key = [loadDaily, genDaily, cap, dod, invKw, battKw, tariff, systemType].map(x => typeof x === "number" ? x.toFixed(3) : x).join("|");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (backupRef.current == null) backupRef.current = defaultBackup;
    const q = (s) => root.querySelector(s);
    const COLORS = { pv: "#f59e0b", batt: "#10b981", home: "#3b82f6", grid: "#8aa0bd", genset: "#f97316", export: "#84cc16" };
    const paths = { pv: q(".vef_p_pv"), bk: q(".vef_p_bk"), batt: q(".vef_p_batt"), home: q(".vef_p_home") };
    const len = {}; for (const k in paths) len[k] = paths[k].getTotalLength();

    // particle pool
    const POOL = 9, part = {}, pg = q(".vef_particles");
    pg.innerHTML = "";
    for (const k in paths) { part[k] = []; for (let i = 0; i < POOL; i++) {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("r", 4); c.setAttribute("fill", "url(#vef-gdot)"); c.style.opacity = 0; pg.appendChild(c);
      part[k].push({ el: c, off: i / POOL }); } }

    const loadAt = (h) => { h = (h % 24 + 24) % 24; const i = Math.floor(h), f = h - i; return lerp(LP[i], LP[(i + 1) % 24], f) * (loadDaily / LP_SUM); };
    const pvAt = (h, cloud) => (h < 6 || h > 18) ? 0 : pvPeak * Math.sin(Math.PI * (h - 6) / 12) * (1 - cloud * 0.9);
    function simulate(cloud) {
      const dt = 0.1, series = []; let soc = cap * 0.45, solarGen = 0, bkImp = 0, exp = 0, save = 0; const floor = cap * (1 - dod);
      for (let h = 0; h <= 24 + 1e-9; h += dt) {
        const pv = pvAt(h, cloud), load = loadAt(h), s2l = Math.min(pv, load);
        let surplus = pv - s2l, deficit = load - s2l, charge = 0, discharge = 0, bk = 0, e = 0;
        if (surplus > 0) { charge = Math.min(surplus, battKw, Math.max(0, (cap - soc)) / dt); soc += charge * dt; e = surplus - charge; }
        if (deficit > 0) { discharge = Math.min(deficit, battKw, Math.max(0, (soc - floor)) / dt); soc -= discharge * dt; bk = deficit - discharge; }
        series.push({ h, pv, load, charge, discharge, bk, exp: e, soc });
        if (h > 0) { solarGen += pv * dt; bkImp += bk * dt; exp += e * dt; save += (s2l + discharge) * dt * tariff; }
      }
      const selfPct = solarGen > 0 ? Math.min(100, Math.round((solarGen - exp) / solarGen * 100)) : 0;
      return { series, dt, solarGen, bkImp, selfPct, save };
    }
    let model = simulate(cloudRef.current);

    const sampleAt = (h) => { const s = model.series, idx = Math.min(s.length - 1, Math.max(0, h / model.dt)); const i = Math.floor(idx), f = idx - i;
      const a = s[i], b = s[Math.min(s.length - 1, i + 1)]; return { pv: lerp(a.pv, b.pv, f), load: lerp(a.load, b.load, f), charge: lerp(a.charge, b.charge, f), discharge: lerp(a.discharge, b.discharge, f), bk: lerp(a.bk, b.bk, f), exp: lerp(a.exp, b.exp, f), soc: lerp(a.soc, b.soc, f) }; };
    const tgt = { ...nowRef.current };
    const fmt = (x) => (Math.abs(x) < 0.05 ? "0.0" : x.toFixed(1)) + " kW";

    const stage = q(".vef_stage"), sun = q(".vef_sun");
    function skyFor(h) {
      const K = [[0,"#e9eef7","#e2e9f4"],[6,"#f6eee9","#efe7f1"],[8,"#eef6ff","#e3eefc"],[12,"#eaf5ff","#dcecfe"],[16.5,"#eef6ff","#e3eefc"],[18.5,"#f8ece6","#ece6f4"],[21,"#e9eef7","#e4ebf5"],[24,"#e9eef7","#e2e9f4"]];
      let a = K[0], b = K[K.length - 1]; for (let i = 0; i < K.length - 1; i++) if (h >= K[i][0] && h <= K[i + 1][0]) { a = K[i]; b = K[i + 1]; break; }
      const t = (h - a[0]) / Math.max(1e-6, b[0] - a[0]), p = (x) => parseInt(x, 16);
      const mix = (c1, c2) => `rgb(${Math.round(lerp(p(c1.slice(1,3)),p(c2.slice(1,3)),t))},${Math.round(lerp(p(c1.slice(3,5)),p(c2.slice(3,5)),t))},${Math.round(lerp(p(c1.slice(5,7)),p(c2.slice(5,7)),t))})`;
      stage.style.background = `linear-gradient(180deg, ${mix(a[1],b[1])}, ${mix(a[2],b[2])})`;
    }
    function sunFor(h) { const day = h >= 5.5 && h <= 18.5, frac = (h - 5.5) / 13, x = 10 + frac * 80, y = 74 - Math.sin(Math.max(0,Math.min(1,frac))*Math.PI)*52;
      sun.style.left = (day ? x : (h < 5.5 ? 8 : 92)) + "%"; sun.style.top = (day ? y : 12) + "%";
      sun.style.background = day ? "radial-gradient(circle at 38% 36%,#fff3cf,#ffc24d 58%,#ff9e21)" : "radial-gradient(circle at 40% 38%,#ffffff,#dbe4f2 72%,#b7c6de)";
      sun.style.boxShadow = day ? "0 0 42px 13px #ffc24d66" : "0 0 22px 7px #c9d6ea77";
    }
    function setMinute(m) { minuteRef.current = (m % 1440 + 1440) % 1440; const h = minuteRef.current / 60, s = sampleAt(h);
      Object.assign(tgt, { pv: s.pv, home: s.load, charge: s.charge, discharge: s.discharge, exp: s.exp, soc: s.soc, bk: s.bk });
      q(".vef_clock").textContent = String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.floor(minuteRef.current % 60)).padStart(2, "0");
      q(".vef_phase").textContent = h < 6 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : h < 19 ? "dusk" : "night";
      q(".vef_scrub").value = minuteRef.current; skyFor(h); sunFor(h);
    }
    function renderTotals() { const isG = backupRef.current === "genset";
      q(".vef_k_solar").textContent = model.solarGen.toFixed(1) + " kWh";
      q(".vef_k_self").textContent = model.selfPct + "%";
      q(".vef_k_grid_l").textContent = isG ? "Genset backup / day" : "Grid import / day";
      const kg = q(".vef_k_grid"); kg.textContent = model.bkImp.toFixed(1) + " kWh"; kg.style.color = isG ? COLORS.genset : COLORS.grid;
      q(".vef_k_save").textContent = "KES " + Math.round(model.save).toLocaleString();
    }
    function flowState() { const n = nowRef.current, isG = backupRef.current === "genset"; return {
      pv: { kw: n.pv, dir: 1, color: COLORS.pv },
      bk: n.exp > 0.05 ? { kw: n.exp, dir: -1, color: COLORS.export } : { kw: n.bk, dir: 1, color: isG ? COLORS.genset : COLORS.grid },
      batt: n.charge > 0.05 ? { kw: n.charge, dir: 1, color: COLORS.batt } : { kw: n.discharge, dir: -1, color: COLORS.batt },
      home: { kw: n.home, dir: 1, color: COLORS.home } };
    }
    function renderFlows() { const n = nowRef.current, isG = backupRef.current === "genset";
      q(".vef_bk_name").textContent = isG ? "Genset" : "Grid"; q(".vef_bk_icon").textContent = isG ? "⛽" : "🔌";
      q(".vef_bk_sub").textContent = isG ? "diesel backup" : "grid supply"; q(".vef_v_bk").setAttribute("fill", isG ? COLORS.genset : COLORS.grid);
      const e = 0.18; for (const k of ["pv","home","charge","discharge","exp","soc","bk"]) n[k] += (tgt[k] - n[k]) * e;
      q(".vef_v_pv").textContent = fmt(n.pv); q(".vef_v_home").textContent = fmt(n.home); q(".vef_v_bk").textContent = fmt(n.bk);
      const socPct = cap > 0 ? Math.round(n.soc / cap * 100) : 0;
      q(".vef_v_soc").textContent = "SOC " + socPct + "%" + (n.discharge > 0.05 ? " ▼" : n.charge > 0.05 ? " ▲" : "");
      const fh = Math.max(1, 50 * (cap > 0 ? n.soc / cap : 0)); const socEl = q(".vef_soc"); socEl.setAttribute("y", 434 - fh); socEl.setAttribute("height", fh);
      q(".vef_r_pv").classList.toggle("on", n.pv > 0.05);
      const rbk = q(".vef_r_bk"); rbk.classList.toggle("on", n.bk > 0.05 || n.exp > 0.05); rbk.setAttribute("stroke", isG ? COLORS.genset : COLORS.grid);
      q(".vef_r_batt").classList.toggle("on", n.charge > 0.05 || n.discharge > 0.05);
      q(".vef_r_home").classList.toggle("on", n.home > 0.05);
    }

    let phase = 0, raf = 0;
    function animate() {
      phase += 0.010; const fs = flowState();
      for (const k in paths) { const f = fs[k], L = len[k], active = f.kw > 0.05;
        const nShow = active ? Math.max(2, Math.min(POOL, Math.round(f.kw * 3.2))) : 0, speed = active ? (0.05 + f.kw * 0.06) : 0;
        part[k].forEach((pt, i) => { if (i >= nShow) { pt.el.style.opacity = 0; return; }
          let u = (pt.off + phase * speed * 6 * f.dir) % 1; if (u < 0) u += 1; const P = paths[k].getPointAtLength(L * u);
          pt.el.setAttribute("cx", P.x); pt.el.setAttribute("cy", P.y); pt.el.setAttribute("fill", f.color);
          pt.el.style.opacity = Math.min(1, Math.min(u, 1 - u) * 7).toFixed(2); pt.el.setAttribute("r", (3.4 + f.kw * 0.5).toFixed(1)); });
      }
      renderFlows();
      if (playingRef.current) { let m = minuteRef.current + 1.4; if (m >= 1440) m -= 1440; setMinute(m); }
      raf = requestAnimationFrame(animate);
    }

    // controls
    const scrub = q(".vef_scrub"), play = q(".vef_play"), cloud = q(".vef_cloud"), bkBtn = q(".vef_bk_toggle");
    const onScrub = (ev) => { playingRef.current = false; play.textContent = "▶ Play the day"; setMinute(+ev.target.value); };
    const onPlay = () => { playingRef.current = !playingRef.current; play.textContent = playingRef.current ? "⏸ Pause" : "▶ Play the day"; };
    const onCloud = (ev) => { cloudRef.current = +ev.target.value / 100; model = simulate(cloudRef.current); renderTotals(); setMinute(minuteRef.current); };
    const onBk = () => { backupRef.current = backupRef.current === "grid" ? "genset" : "grid"; bkBtn.textContent = "Backup: " + (backupRef.current === "grid" ? "Grid" : "Genset"); renderTotals(); };
    scrub.addEventListener("input", onScrub); play.addEventListener("click", onPlay); cloud.addEventListener("input", onCloud); bkBtn.addEventListener("click", onBk);
    cloud.value = Math.round(cloudRef.current * 100); bkBtn.textContent = "Backup: " + (backupRef.current === "grid" ? "Grid" : "Genset");

    renderTotals(); setMinute(minuteRef.current); raf = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(raf);
      scrub.removeEventListener("input", onScrub); play.removeEventListener("click", onPlay); cloud.removeEventListener("input", onCloud); bkBtn.removeEventListener("click", onBk);
      if (pg) pg.innerHTML = ""; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="vef-root" ref={rootRef}>
      <style>{`
        .vef-root{--ink:#1e2a44;--muted:#6b7a95;--hair:#e6ecf5;--card:#fff;--solar:#f59e0b;--battery:#10b981;--grid:#8aa0bd;--load:#3b82f6;}
        .vef-root .vef_stage{position:relative;border:1px solid var(--hair);border-radius:16px;overflow:hidden;transition:background .8s linear;box-shadow:0 14px 40px -26px #3a557d55}
        .vef-root .vef_sun{position:absolute;width:48px;height:48px;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);transition:left .4s linear,top .4s linear,background .6s,box-shadow .6s;z-index:1}
        .vef-root svg{position:relative;z-index:2;width:100%;height:auto;display:block}
        .vef-root .vef_nlabel{fill:var(--ink);font-weight:800;font-size:16px}
        .vef-root .vef_nsub{fill:var(--muted);font-size:12px}
        .vef-root .vef_nval{font-weight:800;font-size:18px;font-variant-numeric:tabular-nums}
        .vef-root .vef_icon{font-size:23px}
        .vef-root .vef_conn{fill:none;stroke-width:3;stroke:#dbe4f0;opacity:.9}
        .vef-root .vef_ring{fill:none;stroke-width:2.5;opacity:0;transition:opacity .4s}
        .vef-root .vef_ring.on{opacity:.5}
        .vef-root .vef_ctrl{margin-top:12px;background:var(--card);border:1px solid var(--hair);border-radius:12px;padding:12px 14px;box-shadow:0 10px 30px -24px #3a557d55}
        .vef-root .vef_timerow{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
        .vef-root .vef_time{font-variant-numeric:tabular-nums;font-weight:800;font-size:1.25rem;min-width:130px;color:var(--ink)}
        .vef-root .vef_time small{color:var(--muted);font-weight:600;font-size:.78rem}
        .vef-root .vef_btn{cursor:pointer;border:1px solid #bdeadd;background:linear-gradient(180deg,#eafaf4,#d9f5ea);color:#0b7d5e;padding:8px 15px;border-radius:999px;font-weight:700;font-size:.86rem}
        .vef-root .vef_btn.sec{border-color:var(--hair);background:#f3f7fc;color:#48597a}
        .vef-root input[type=range]{-webkit-appearance:none;appearance:none;height:6px;border-radius:999px;background:#dde6f2;outline:none;flex:1;min-width:120px}
        .vef-root input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#fff;border:1px solid #cdd8e8;cursor:pointer;box-shadow:0 2px 8px #3a557d44}
        .vef-root input[type=range]::-moz-range-thumb{width:18px;height:18px;border:1px solid #cdd8e8;border-radius:50%;background:#fff;cursor:pointer}
        .vef-root .vef_subrow{display:flex;align-items:center;gap:12px;margin-top:11px;flex-wrap:wrap}
        .vef-root .vef_subrow label{color:var(--muted);font-size:.78rem;font-weight:600;min-width:92px}
        .vef-root .vef_totals{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px}
        .vef-root .vef_kpi{background:var(--card);border:1px solid var(--hair);border-radius:12px;padding:11px 13px;box-shadow:0 10px 30px -24px #3a557d55}
        .vef-root .vef_kpi .v{font-weight:800;font-size:1.12rem;font-variant-numeric:tabular-nums}
        .vef-root .vef_kpi .l{color:var(--muted);font-size:.66rem;text-transform:uppercase;letter-spacing:.5px;margin-top:3px}
        .vef-root .vef_note{color:var(--muted);font-size:.76rem;margin-top:11px;line-height:1.55;border-left:3px solid var(--hair);padding-left:11px}
        @media(max-width:620px){.vef-root .vef_totals{grid-template-columns:repeat(2,1fr)}.vef-root .vef_time{min-width:0}}
      `}</style>

      <div className="vef_stage">
        <div className="vef_sun" />
        <svg viewBox="0 0 940 440">
          <defs>
            <filter id="vef-card" x="-30%" y="-40%" width="160%" height="180%"><feDropShadow dx="0" dy="7" stdDeviation="11" floodColor="#60789f" floodOpacity="0.26" /></filter>
            <radialGradient id="vef-gdot" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#fff" stopOpacity=".98" /><stop offset="55%" stopColor="#fff" stopOpacity=".9" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
            <linearGradient id="vef-batt" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stopColor="#0ea371" /><stop offset="100%" stopColor="#34e3a8" /></linearGradient>
          </defs>
          <path className="vef_conn vef_p_pv" d="M 232 150 C 316 168 338 236 404 256" />
          <path className="vef_conn vef_p_bk" d="M 232 352 C 316 336 338 296 404 282" />
          <path className="vef_conn vef_p_batt" d="M 470 326 L 470 372" />
          <path className="vef_conn vef_p_home" d="M 578 262 L 700 262" />
          <circle className="vef_ring vef_r_pv" cx="152" cy="150" r="58" stroke="var(--solar)" />
          <circle className="vef_ring vef_r_bk" cx="152" cy="352" r="58" stroke="var(--grid)" />
          <circle className="vef_ring vef_r_batt" cx="470" cy="408" r="52" stroke="var(--battery)" />
          <circle className="vef_ring vef_r_home" cx="782" cy="262" r="58" stroke="var(--load)" />
          <circle className="vef_ring on" cx="470" cy="258" r="62" stroke="#6aa5ea" />
          <g className="vef_particles" />
          <g>
            <rect filter="url(#vef-card)" x="82" y="106" width="150" height="90" rx="16" fill="#fff" stroke="var(--hair)" />
            <text className="vef_icon" x="112" y="144" textAnchor="middle">☀️</text>
            <text className="vef_nlabel" x="152" y="142" textAnchor="middle" dx="14">Solar PV</text>
            <text className="vef_nsub" x="166" y="162" textAnchor="middle">generation</text>
            <text className="vef_nval vef_v_pv" x="166" y="185" textAnchor="middle" fill="var(--solar)">0.0 kW</text>
          </g>
          <g>
            <rect filter="url(#vef-card)" x="82" y="308" width="150" height="90" rx="16" fill="#fff" stroke="var(--hair)" />
            <text className="vef_icon vef_bk_icon" x="112" y="346" textAnchor="middle">🔌</text>
            <text className="vef_nlabel vef_bk_name" x="150" y="344" textAnchor="middle" dx="14">Grid</text>
            <text className="vef_nsub vef_bk_sub" x="166" y="364" textAnchor="middle">grid supply</text>
            <text className="vef_nval vef_v_bk" x="166" y="387" textAnchor="middle" fill="var(--grid)">0.0 kW</text>
          </g>
          <g>
            <rect filter="url(#vef-card)" x="392" y="206" width="156" height="104" rx="18" fill="#fbfdff" stroke="#cfe0f5" strokeWidth="1.5" />
            <text className="vef_icon" x="470" y="246" textAnchor="middle">⚡</text>
            <text className="vef_nlabel" x="470" y="274" textAnchor="middle">Hybrid inverter</text>
            <text className="vef_nsub" x="470" y="294" textAnchor="middle">the hub</text>
          </g>
          <g>
            <rect filter="url(#vef-card)" x="388" y="372" width="164" height="74" rx="14" fill="#fff" stroke="var(--hair)" />
            <text className="vef_icon" x="416" y="418" textAnchor="middle">🔋</text>
            <text className="vef_nlabel" x="470" y="402" textAnchor="middle" dx="2">Battery</text>
            <text className="vef_nsub vef_v_soc" x="470" y="421" textAnchor="middle" dx="2">SOC 45%</text>
            <rect x="512" y="384" width="16" height="50" rx="4" fill="#eef3fa" stroke="#d7e1ee" />
            <rect className="vef_soc" x="512" y="411" width="16" height="23" rx="4" fill="url(#vef-batt)" />
          </g>
          <g>
            <rect filter="url(#vef-card)" x="702" y="206" width="156" height="104" rx="16" fill="#fff" stroke="var(--hair)" />
            <text className="vef_icon" x="734" y="248" textAnchor="middle">🏠</text>
            <text className="vef_nlabel" x="782" y="250" textAnchor="middle" dx="14">Home load</text>
            <text className="vef_nsub" x="790" y="270" textAnchor="middle">what the house uses</text>
            <text className="vef_nval vef_v_home" x="790" y="294" textAnchor="middle" fill="var(--load)">0.0 kW</text>
          </g>
        </svg>
      </div>

      <div className="vef_ctrl">
        <div className="vef_timerow">
          <div className="vef_time"><span className="vef_clock">06:00</span> <small className="vef_phase">dawn</small></div>
          <button className="vef_btn vef_play" type="button">▶ Play the day</button>
          <input className="vef_scrub" type="range" min="0" max="1439" defaultValue="360" step="1" aria-label="Time of day" />
        </div>
        <div className="vef_subrow">
          <label>☁️ Cloud cover</label>
          <input className="vef_cloud" type="range" min="0" max="100" defaultValue="12" step="1" aria-label="Cloud cover" />
          <button className="vef_btn sec vef_bk_toggle" type="button">Backup: Grid</button>
        </div>
      </div>

      <div className="vef_totals">
        <div className="vef_kpi"><div className="v vef_k_solar" style={{ color: "#f59e0b" }}>0 kWh</div><div className="l">Solar generated / day</div></div>
        <div className="vef_kpi"><div className="v vef_k_self" style={{ color: "#10b981" }}>0%</div><div className="l">Self-consumption</div></div>
        <div className="vef_kpi"><div className="v vef_k_grid" style={{ color: "#8aa0bd" }}>0 kWh</div><div className="l vef_k_grid_l">Grid import / day</div></div>
        <div className="vef_kpi"><div className="v vef_k_save" style={{ color: "#0b7d5e" }}>KES 0</div><div className="l">Est. saving / day</div></div>
      </div>

      <div className="vef_note">
        Feasibility illustration from a day-long energy balance (solar → battery → grid/genset) using this design's
        numbers — not metered data. A representative daily load shape is used unless measured data is imported.
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import SharedProjectWorkspace from "../src/components/workspace/SharedProjectWorkspace.jsx";
import { BrandLogo } from "../src/components/BrandLogo.jsx";

const versions = [{ id: "SYNTHETIC-QA-VERSION", version_no: 2, issued_at: "2026-10-24T10:00:00.000Z", snapshot: { project: { client: "SYNTHETIC solar project — not a real customer", location: "Demonstration site" }, sizing: { actualKwp: 5, batteryKwh: 10, totalCost: 800000, annualSavings: 90000, payback: 8.9 } } }];
function Preview() {
  const [role, setRole] = useState("bank");
  const [state, setState] = useState("unavailable");
  return <><header style={{background:"#1a2b35",color:"#fff",padding:"1rem",display:"flex",flexWrap:"wrap",gap:"1rem",alignItems:"center"}}><BrandLogo style={{height:"36px"}} /><strong>Synthetic concept preview — no accounts, invitations or live data</strong><label>Preview audience <select value={role} onChange={(event) => setRole(event.target.value)}><option value="bank">Financier</option><option value="client">Client</option></select></label><label>Provider state <select value={state} onChange={(event) => setState(event.target.value)}><option value="unavailable">Current Catalyst: sharing unavailable</option><option value="empty">Shared service: empty</option><option value="ready">Illustrative shared package</option><option value="loading">Loading</option><option value="error">Load failure</option></select></label></header><SharedProjectWorkspace role={role} support={{available:state!=="unavailable",message:"Current Catalyst sharing has not been implemented or proven."}} loading={state==="loading"} error={state==="error"} versions={state==="empty"?[]:versions} onRefresh={() => setState("empty")} /></>;
}
createRoot(document.getElementById("root")).render(<Preview />);

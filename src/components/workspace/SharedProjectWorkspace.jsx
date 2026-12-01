import React from "react";
import { getWorkspaceProfile, getSharedWorkspaceState } from "../../platform/workspaceProfiles.js";
import { projectSnapshotForAudience } from "../../platform/audienceProjection.js";
import "./RoleWorkspaces.css";

const amount = (value, unit = "") => typeof value === "number" && Number.isFinite(value) && value >= 0 ? `${value.toLocaleString("en-KE", { maximumFractionDigits: 2 })}${unit}` : "Not included";
const currency = (value, allowNegative = false) => typeof value === "number" && Number.isFinite(value) && (allowNegative || value >= 0) ? `KES ${value.toLocaleString("en-KE", { maximumFractionDigits: 2 })}` : "Not included";

export default function SharedProjectWorkspace({ role, support, loading = false, error = null, versions = [], onRefresh }) {
  const profile = getWorkspaceProfile(role);
  const state = getSharedWorkspaceState({ role, support, loading, error, versions });
  if (state === "blocked") return <main className="vfr-workspace"><div role="alert" className="vfr-panel"><h1>Workspace access not configured</h1><p>Ask your organisation administrator to confirm your assigned role.</p></div></main>;
  const financier = profile.kind === "financier";
  return <main className="vfr-workspace" aria-label={profile.title}>
    <header className="vfr-heading"><div><p className="vfr-eyebrow">VOLTFLOW · ONE PROJECT, YOUR WORKSPACE</p><h1>{profile.title}</h1><p>{profile.description}</p></div><span className="vfr-badge">Invite-only · Read-only packages</span></header>
    <section className="vfr-panel vfr-intro"><h2>{financier ? "Funding review, not design editing" : "Your project, without the engineering complexity"}</h2><p>{financier ? "Internal financial modelling remains with the project team. A shared package supports your own review; it is not a credit approval or lending decision." : "See the quoted system and issued project information shared with you. Working designs, supplier costs and internal margins are not part of this workspace."}</p><p>Issuing a package does not, by itself, certify engineering approval. Qualified review and financing decisions are separate.</p></section>
    {state === "unavailable" && <section className="vfr-panel" role="status"><h2>Project invitations are not enabled yet</h2><p>{support?.message || "External project sharing is not enabled in this workspace."}</p><p>The project team must enable and test approved-version sharing before inviting external clients or financiers. This is not an empty project list.</p></section>}
    {state === "loading" && <section className="vfr-panel" role="status" aria-live="polite">Loading your shared project packages…</section>}
    {state === "error" && <section className="vfr-panel" role="alert"><h2>Shared projects could not be loaded</h2><p>No previous project information is shown. Refresh the list or ask the project team to check your invitation.</p>{onRefresh && <button type="button" onClick={onRefresh}>Refresh shared projects</button>}</section>}
    {state === "empty" && <section className="vfr-panel" role="status"><h2>No shared packages yet</h2><p>Ask the project team to share a specific issued version with your account. You cannot browse their other projects.</p>{onRefresh && <button type="button" onClick={onRefresh}>Refresh shared projects</button>}</section>}
    {state === "ready" && <section aria-label="Shared issued packages" className="vfr-packages">{versions.map((row, index) => {
      const candidate = row && typeof row === "object" ? row : {};
      const snapshot = projectSnapshotForAudience(candidate.snapshot || candidate.public_snapshot || {}, profile.role);
      const sizing = snapshot.sizing || {};
      const issuedAt = candidate.issued_at || snapshot.issuedAt;
      const validIssueDate = typeof issuedAt === "string" && Number.isFinite(Date.parse(issuedAt));
      const metrics = financier
        ? [["Quoted investment", currency(sizing.totalCost)], ["Modelled annual savings", currency(sizing.annualSavings, true)], ["Modelled payback", amount(sizing.payback, " years")], ["Issued", validIssueDate ? new Date(issuedAt).toLocaleDateString("en-KE") : "Not recorded"]]
        : [["Proposed solar", amount(sizing.actualKwp, " kWp")], ["Proposed battery", amount(sizing.batteryKwh, " kWh")], ["Quoted investment", currency(sizing.totalCost)], ["Issued", validIssueDate ? new Date(issuedAt).toLocaleDateString("en-KE") : "Not recorded"]];
      return <article className="vfr-panel" key={candidate.project_version_id || candidate.id || `package-${index}`}><div className="vfr-package-heading"><div><h2>{typeof snapshot.project?.client === "string" ? snapshot.project.client : "Shared project package"}</h2><p>{typeof snapshot.project?.location === "string" ? snapshot.project.location : "Location not included"}</p></div><span className="vfr-badge">Version {typeof candidate.version_no === "number" || typeof candidate.version_no === "string" ? candidate.version_no : "not recorded"}</span></div><dl className="vfr-metrics">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{typeof snapshot.billLoadReconciliation?.message === "string" && <p className="vfr-note">{snapshot.billLoadReconciliation.message}</p>}<p className="vfr-note">Read-only issued snapshot. New design changes require a new reviewed version and a fresh sharing decision.</p></article>;
    })}</section>}
  </main>;
}

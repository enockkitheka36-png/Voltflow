import React, { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CloudReviewWorkflow, CloudVersionHistory } from "../src/App.jsx";
import { UnavailableCloudReviewRepository } from "../src/platform/unavailableRepositories.js";

const version = { id: "SYNTHETIC-OLDER-VERSION", versionNo: 1, lifecycle: "prepared", immutable: true, snapshotHash: "SYNTHETIC-HASH", createdAt: "2026-10-29T08:00:00Z" };
function Preview() {
  const [mode, setMode] = useState("unavailable");
  const [projectId, setProjectId] = useState("SYNTHETIC-A");
  const [operations, setOperations] = useState(0);
  const pending = useRef([]);
  const platform = useMemo(() => ({
    mode: "catalyst",
    reviews: mode === "unavailable" || mode === "history-error" ? new UnavailableCloudReviewRepository() : {
      support: { available: true },
      listSubmissions: async ({ projectId: requestedId }) => {
        if (mode === "review-error") throw new Error("SYNTHETIC review denial");
        if (mode === "delayed" && requestedId === "SYNTHETIC-A") return new Promise((resolve) => pending.current.push(() => resolve([{ id: "SYNTHETIC-OLDER-APPROVAL", projectVersionId: "SYNTHETIC-A", status: "approved" }])));
        return [];
      },
    },
    projects: { listVersions: async ({ projectId: requestedId }) => {
      if (mode === "history-error") throw new Error("SYNTHETIC history denial");
      if (mode === "delayed" && requestedId === "SYNTHETIC-A") return new Promise((resolve) => pending.current.push(() => resolve([version])));
      return mode === "delayed" ? [] : [version];
    } },
  }), [mode]);
  return <main style={{ maxWidth: "900px", margin: "0 auto", padding: "24px", display: "grid", gap: "18px" }}>
    <header><h1>Pre-deployment behaviour checks</h1><p><strong>Synthetic local preview.</strong> No accounts, cloud writes, invitations or real approvals are used.</p></header>
    <label style={{ display: "grid", gap: "8px" }}>Test scenario<select aria-label="Test scenario" value={mode} onChange={(event) => { setProjectId("SYNTHETIC-A"); pending.current = []; setMode(event.target.value); }}>
      <option value="unavailable">Current Catalyst review unavailable</option><option value="history-error">History load denied</option><option value="review-error">Review load denied</option><option value="delayed">Delayed previous-project response</option>
    </select></label>
    <p role="status">Active project: {projectId}. Synthetic write attempts: {operations}.</p>
    {mode === "delayed" && <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}><button type="button" onClick={() => setProjectId("SYNTHETIC-B")}>Switch to second project</button><button type="button" onClick={() => { const callbacks = pending.current; pending.current = []; callbacks.forEach((callback) => callback()); }}>Release previous response</button></div>}
    <CloudReviewWorkflow platform={platform} organisationId="SYNTHETIC-ORG" projectId={projectId} actorRole="engineer" onPrepareVersion={async () => { setOperations((value) => value + 1); throw new Error("No cloud writes in this preview"); }} showToast={() => {}} />
    <CloudVersionHistory platform={platform} organisationId="SYNTHETIC-ORG" projectId={projectId} showToast={() => {}} />
  </main>;
}
createRoot(document.getElementById("root")).render(<Preview />);

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getWorkspaceProfile, getWorkspaceRoute, getProjectSharingSupport, getSharedWorkspaceState, PRESENTATION_PREVIEWS } from "../src/platform/workspaceProfiles.js";
import { ProjectRepository } from "../src/platform/contracts.js";
import { CatalystProjectRepository } from "../src/platform/catalystAdapter.js";
import { SupabaseProjectRepository } from "../src/platform/supabaseAdapter.js";
import { isTabAllowedForRole, roleHasCapability, CAPABILITIES } from "../src/platform/accessControl.js";

const results = [];
async function check(label, action) {
  try { await action(); results.push({ label, status: "PASS" }); console.log(`PASS: ${label}`); }
  catch (error) { results.push({ label, status: "FAIL", error: error.message }); console.error(`FAIL: ${label}: ${error.stack}`); }
}
const support = { available: true };
const row = { id: "SYNTHETIC-VERSION-1", version_no: 2, issued_at: "2026-10-24T10:00:00.000Z", snapshot: { project: { client: "SYNTHETIC reviewed package", location: "Test site", supplierCost: "PRIVATE-SUPPLIER-MARKER" }, sizing: { actualKwp: 5, batteryKwh: 10, totalCost: 800000, annualSavings: 90000, payback: 8.9 }, inputs: { survey: { photos: { private: "PRIVATE-PHOTO-MARKER" } } }, boq: { supplierCost: "PRIVATE-SUPPLIER-MARKER" } } };

await check("Engineering and design share one internal workspace without adding a new authorisation role", () => {
  assert.equal(getWorkspaceProfile("engineer").title, "Engineering & design");
  for (const role of ["manager", "engineer", "sales"]) assert.equal(getWorkspaceRoute(role), "internal");
  for (const role of ["designer", "admin", "", null, {}, "financier"]) assert.equal(getWorkspaceRoute(role), "blocked");
  const profile = getWorkspaceProfile("engineer"); profile.kind = "client";
  assert.equal(getWorkspaceRoute("engineer"), "internal");
});
await check("Client, field and legacy bank role routing remains restricted after normalisation", () => {
  assert.equal(getWorkspaceRoute(" Client "), "client");
  assert.equal(getWorkspaceRoute("BANK"), "financier");
  assert.equal(getWorkspaceRoute("technician"), "field");
  assert.equal(getWorkspaceProfile("bank").title, "Financier workspace");
  assert.equal(isTabAllowedForRole("loads", "bank"), false);
  assert.equal(roleHasCapability("client", CAPABILITIES.EDIT_PROJECT), false);
  assert.equal(roleHasCapability("bank", CAPABILITIES.REVIEW_ENGINEERING), false);
});
await check("Presentation previews retain legacy storage keys and do not grant role capabilities", () => {
  assert.deepEqual(PRESENTATION_PREVIEWS.map((entry) => entry.mode), ["engineer", "client", "technician", "bank"]);
  assert.equal(roleHasCapability("bank", CAPABILITIES.MANAGE_SHARES), false);
  assert.equal(roleHasCapability("engineer", CAPABILITIES.MANAGE_ORGANISATION), false);
});
await check("Sharing availability defaults closed and accurately identifies current provider support", () => {
  assert.equal(getProjectSharingSupport(new ProjectRepository()).available, false);
  assert.equal(getProjectSharingSupport(new CatalystProjectRepository()).available, false);
  assert.equal(getProjectSharingSupport(new SupabaseProjectRepository({})).available, true);
  for (const repository of [null, {}, { sharingSupport: { available: "true" } }, { get sharingSupport() { throw new Error("SYNTHETIC failure"); } }]) assert.equal(getProjectSharingSupport(repository).available, false);
});
await check("Unavailable, loading and failure states never expose previous package data", () => {
  assert.equal(getSharedWorkspaceState({ role: "bank", support: { available: false }, versions: [row] }), "unavailable");
  assert.equal(getSharedWorkspaceState({ role: "client", support, loading: true, versions: [row] }), "loading");
  assert.equal(getSharedWorkspaceState({ role: "bank", support, error: true, versions: [row] }), "error");
  assert.equal(getSharedWorkspaceState({ role: "bank", support, versions: {} }), "error");
  assert.equal(getSharedWorkspaceState({ role: "client", support, versions: [] }), "empty");
  assert.equal(getSharedWorkspaceState({ role: "engineer", support, versions: [row] }), "blocked");
});

const server = await createServer({ configFile: false, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] }, ssr: { external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"] }, cacheDir: "qa/.role-workspace-cache", server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { default: SharedProjectWorkspace } = await server.ssrLoadModule("/src/components/workspace/SharedProjectWorkspace.jsx");
  const render = (props) => renderToStaticMarkup(React.createElement(SharedProjectWorkspace, props));
  await check("External workspaces have separate client and financier language without editing or credit approval controls", () => {
    const client = render({ role: "client", support, versions: [row] });
    const financier = render({ role: "bank", support, versions: [row] });
    assert.match(client, /Client workspace/); assert.match(client, /Proposed solar/);
    assert.match(financier, /Financier workspace/); assert.match(financier, /Modelled annual savings/);
    assert.match(financier, /not a credit approval/);
    assert.ok(!client.includes("<input") && !financier.includes("<input"));
    assert.ok(!client.includes("PRIVATE-") && !financier.includes("PRIVATE-"));
  });
  await check("Unavailable provider is not presented as an empty inbox or a successful invitation", () => {
    const markup = render({ role: "bank", support: getProjectSharingSupport(new CatalystProjectRepository()), versions: [row] });
    assert.match(markup, /Project invitations are not enabled yet/);
    assert.ok(!markup.includes("SYNTHETIC reviewed package") && !markup.includes("No shared packages yet"));
  });
  await check("Loading, error and unknown-role screens hide previous package contents", () => {
    for (const override of [{ loading: true }, { error: true }, { role: "unknown" }]) {
      const markup = render({ role: "bank", support, versions: [row], ...override });
      assert.ok(!markup.includes("SYNTHETIC reviewed package"));
    }
  });
  await check("Missing or non-numeric shared metrics are not displayed as fabricated zeroes", () => {
    const markup = render({ role: "bank", support, versions: [{ id: "qa", snapshot: { sizing: { totalCost: null, annualSavings: "90000", payback: Infinity } } }] });
    assert.match(markup, /Not included/); assert.ok(!markup.includes("KES 0"));
    assert.match(render({ role: "bank", support, versions: [{ id: "qa-loss", snapshot: { sizing: { annualSavings: -1000 } } }] }), /KES -1,000/);
    assert.doesNotThrow(() => render({ role: "client", support, versions: [null, false, { snapshot: { project: { client: {} } } }] }));
  });
  await check("Technical home explains the common project without presenting a role-grant control", async () => {
    const { WorkspaceHome } = await server.ssrLoadModule("/src/components/workspace/WorkspaceHome.jsx");
    const markup = renderToStaticMarkup(React.createElement(WorkspaceHome, { savedCount: 0, sharingSupport: { available: false }, cloudEnabled: false }));
    assert.match(markup, /Engineering &amp; design/); assert.match(markup, /One project, three connected workspaces/);
    assert.match(markup, /no invitations are sent/); assert.ok(!markup.includes("Change my role"));
  });
} finally { await server.close(); }
await check("Secure boundary and shared loader use normalised routing and account-scoped state", async () => {
  const source = await readFile("src/platform/RestrictedPortal.jsx", "utf8");
  assert.match(source, /route === "blocked"/);
  assert.match(source, /route === "financier"/);
  assert.match(source, /state.scope === scope/);
  assert.match(source, /\[organisationId, membershipId, userId, audience\]/);
  assert.ok(!source.includes('role === "bank" ? <SharedVersionPortal'));
});
await writeFile("qa/role-workspaces-results.json", JSON.stringify({ scope: "Local presentation, contract and SSR checks only. Not live authorisation or external sharing proof.", results }, null, 2));
console.log(`\n${results.length} grouped role-workspace checks; ${results.filter((result) => result.status === "FAIL").length} failing.`);
process.exitCode = results.some((result) => result.status === "FAIL") ? 1 : 0;

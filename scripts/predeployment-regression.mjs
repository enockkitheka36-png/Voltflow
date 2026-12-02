import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { catalystIdentity, catalystRow, readCatalystPages } from "../src/platform/catalystResponses.js";
import { createCatalystPlatform } from "../src/platform/catalystAdapter.js";
import { repositorySupport } from "../src/platform/unavailableRepositories.js";
import { resolvePlatformConfig } from "../src/platform/config.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { sourceManifest, scanSourceSecrets, sha256, buildProvenancePlugin } from "./lib/buildProvenance.mjs";

const results = [];
async function check(label, action) {
  try { await action(); results.push({ label, status: "PASS" }); console.log(`PASS: ${label}`); }
  catch (error) { results.push({ label, status: "FAIL", error: error.message }); console.error(`FAIL: ${label}: ${error.stack}`); }
}
const identity = { user_id: "10001", org_id: "20001", zuid: "30001", status: "ACTIVE", role_details: { role_name: "App User" } };
const denied = (code) => (error) => error.code === code;
const previousWindow = globalThis.window;
const previousFetch = globalThis.fetch;

function fixture() {
  const state = {
    identity: { ...identity }, calls: [],
    project: { ROWID: "40001", RevisionNo: 1, Snapshot: `raw:${JSON.stringify({ name: "SYNTHETIC project", project: { client: "SYNTHETIC client" } })}` },
    pageResponses: {}, insertResponses: {}, updateResponse: null, getResponse: null,
  };
  globalThis.window = { catalyst: {
    auth: { isUserAuthenticated: async () => ({ status: 200, content: state.identity }) },
    table: { tableId: (tableName) => ({
      getPagedRows: async (parameters) => {
        state.calls.push({ method: "getPagedRows", tableName, parameters });
        return state.pageResponses[tableName] || { status: 200, content: [], more_records: false };
      },
      rowId: () => ({ get: async () => {
        state.calls.push({ method: "get", tableName });
        return state.getResponse || { status: 200, content: state.project };
      } }),
      addRow: async (rows) => {
        state.calls.push({ method: "addRow", tableName, rows });
        if (state.insertResponses[tableName]) return state.insertResponses[tableName];
        const row = { ROWID: tableName === "Projects" ? "40001" : "90001", ...rows[0] };
        if (tableName === "Projects") state.project = row;
        return { status: 200, content: [row] };
      },
      updateRow: async (rows) => {
        state.calls.push({ method: "updateRow", tableName, rows });
        if (state.updateResponse) return state.updateResponse;
        state.project = { ...state.project, ...rows[0] };
        return { status: 200, content: [state.project] };
      },
    }) },
  } };
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    state.calls.push({ method: "control", action: payload.action, payload });
    const simulated = payload.action === "LIST_ACTIVITY" ? state.pageResponses.AuditEvents : state.insertResponses.AuditEvents;
    if (simulated && Number(simulated.status) >= 400) return { ok: false, status: simulated.status, json: async () => ({ status: "DENIED", message: "SYNTHETIC service denial" }) };
    if (payload.action === "LIST_ACTIVITY") return { ok: true, status: 200, json: async () => ({ status: "OK", protocol: 2, events: [], nextCursor: null }) };
    const event = simulated ? simulated.content?.[0] : { ROWID: "90001", Action: "client_activity", Detail: `Client report (${payload.reportedAction}): ${payload.detail}`, ActorUserId: state.identity.user_id, ProjectRef: payload.projectKey, OccurredAt: "2026-10-31T07:00:00.000Z" };
    return { ok: true, status: 200, json: async () => ({ status: "OK", protocol: 2, event }) };
  };
  return { state, platform: createCatalystPlatform() };
}

try {
  await check("Documented Catalyst identities retain explicit App User and App Administrator mappings", () => {
    assert.equal(catalystIdentity({ content: identity }).role, "engineer");
    assert.equal(catalystIdentity({ ...identity, role_details: { role_name: "App Administrator" } }).role, "manager");
    assert.equal(catalystIdentity({ ...identity, role_details: { role_name: " Client " } }).role, "client");
    assert.equal(catalystIdentity({ ...identity, user_id: 10001, zuid: 30001, org_id: 20001 }).userId, "10001");
  });
  await check("Unrecognised roles cannot become engineers or administrators by fallback or substring", () => {
    for (const roleName of ["", "not-an-admin", "superadministrator", "App Administrator Assistant", "designer", null, {}]) {
      assert.equal(catalystIdentity({ ...identity, role_details: { role_name: roleName } }).role, null);
    }
  });
  await check("Missing, unconfirmed, inactive, denied and unsafe-number identities are rejected", () => {
    // An explicit non-ACTIVE status (admin-listing shape) and an explicitly unconfirmed
    // user are still rejected; a MISSING status is NOT a rejection (see real-shape test).
    for (const patch of [{ user_id: null }, { zuid: null }, { status: "INACTIVE" }, { is_confirmed: false }, { user_id: Number.MAX_SAFE_INTEGER + 1 }]) {
      assert.throws(() => catalystIdentity({ content: { ...identity, ...patch } }), denied("UNAUTHENTICATED"));
    }
    assert.throws(() => catalystIdentity({ status: 403, content: identity }), denied("FORBIDDEN"));
    assert.throws(() => catalystIdentity(null), denied("UNAUTHENTICATED"));
  });
  await check("The real isUserAuthenticated() shape (no status, is_confirmed:true, no org_id) resolves", () => {
    // Catalyst's isUserAuthenticated() returns user_id/zuid/is_confirmed/role_details/email_id
    // but NOT `status` and NOT `org_id`. Requiring either looped real signed-in users. This is
    // the exact shape captured live from the deployed app on 2026-12-02.
    const real = { user_id: "131106000000020002", zuid: "10135388471", is_confirmed: true, role_details: { role_name: "App Administrator" }, email_id: "user@example.com" };
    const parsed = catalystIdentity({ status: 200, content: real });
    assert.equal(parsed.userId, "131106000000020002");
    assert.equal(parsed.zuid, "10135388471");
    assert.equal(parsed.orgId, "941921258");
    assert.equal(parsed.role, "manager");
    // org_id defaults even if an unparseable value is present.
    assert.equal(catalystIdentity({ content: { ...real, org_id: "unknown" } }).orgId, "941921258");
    // An explicit non-ACTIVE status is still rejected when present.
    assert.throws(() => catalystIdentity({ content: { ...real, status: "INACTIVE" } }), denied("UNAUTHENTICATED"));
  });
  await check("Account changes and role revocation are re-read rather than served from an identity cache", async () => {
    const { state, platform } = fixture();
    assert.equal((await platform.auth.getSession()).user.id, "10001");
    state.identity = { ...identity, user_id: "10002", zuid: "30002", role_details: { role_name: "client" } };
    const context = await platform.auth.getAuthorizationContext();
    assert.equal(context.userId, "10002"); assert.equal(context.memberships[0].role, "client");
    state.identity = { ...identity, status: "INACTIVE" };
    assert.equal(await platform.auth.getSession(), null);
  });
  await check("Invalid provider configuration cannot silently select a local demo", () => {
    assert.equal(resolvePlatformConfig({}).mode, "local-demo");
    for (const provider of ["cataylst", "production", "unknown"]) assert.throws(() => resolvePlatformConfig({ VITE_VOLTFLOW_PROVIDER: provider }), denied("NOT_CONFIGURED"));
  });
  await check("Resolved SDK denials and malformed rows cannot be treated as saved projects", async () => {
    for (const response of [{ status: 403, content: [{ ROWID: "40001" }] }, { status: 200, content: [] }, { status: 200, content: [{}] }]) {
      const { state, platform } = fixture(); state.insertResponses.Projects = response;
      await assert.rejects(platform.projects.createProject({ record: { name: "SYNTHETIC" } }));
      assert.equal(state.calls.some((call) => call.tableName === "AuditEvents"), false);
    }
    assert.throws(() => catalystRow({ status: 200, content: { ROWID: "wrong" } }, "Invalid", "40001"));
  });
  await check("Resolved update denials and missing acknowledgements never report a successful revision", async () => {
    for (const response of [{ status: 403, content: [] }, { status: 200, content: [] }, { status: 200, content: [{ ROWID: "wrong" }] }]) {
      const { state, platform } = fixture(); state.updateResponse = response;
      await assert.rejects(platform.projects.updateProject({ projectId: "40001", expectedRevisionNo: 1, record: { name: "SYNTHETIC changed" } }));
      assert.equal(state.calls.some((call) => call.tableName === "AuditEvents"), false);
    }
  });
  await check("Confirmed compressed create/load/update round trips preserve the project", async () => {
    const { platform } = fixture();
    const created = await platform.projects.createProject({ record: { name: "SYNTHETIC created", project: { client: "SYNTHETIC client" } } });
    assert.equal(created.id, "40001"); assert.equal(created.revisionNo, 1);
    assert.equal((await platform.projects.loadProject({ projectId: created.id })).name, created.name);
    const updated = await platform.projects.updateProject({ projectId: created.id, expectedRevisionNo: 1, record: { ...created, name: "SYNTHETIC updated" } });
    assert.equal(updated.revisionNo, 2);
    assert.equal((await platform.projects.loadProject({ projectId: created.id })).name, "SYNTHETIC updated");
  });
  await check("Stale revisions are rejected before any project write", async () => {
    const { state, platform } = fixture();
    await assert.rejects(platform.projects.updateProject({ projectId: "40001", expectedRevisionNo: 2, record: {} }), denied("CONFLICT"));
    assert.equal(state.calls.some((call) => call.method === "updateRow"), false);
  });
  await check("Corrupt or incomplete saved data cannot become a blank project that overwrites the original", async () => {
    for (const payload of ["", "raw:{", "raw:null", "raw:[]", "gz:broken", "raw:false"]) {
      const { state, platform } = fixture(); state.project.Snapshot = payload;
      await assert.rejects(platform.projects.loadProject({ projectId: "40001" }), denied("STORAGE_UNAVAILABLE"));
      await assert.rejects(platform.projects.updateProject({ projectId: "40001", expectedRevisionNo: 1, record: {} }), denied("STORAGE_UNAVAILABLE"));
      assert.equal(state.calls.some((call) => call.method === "updateRow"), false);
    }
  });
  await check("Pagination preserves complete results and rejects failures after an earlier successful page", async () => {
    let calls = 0;
    const rows = await readCatalystPages({ getPagedRows: async () => ++calls === 1
      ? { status: 200, content: [{ ROWID: "1" }], more_records: true, next_token: "page-two" }
      : { status: 200, content: [{ ROWID: "2" }], more_records: false } }, "Failed");
    assert.equal(rows.length, 2);
    calls = 0;
    await assert.rejects(readCatalystPages({ getPagedRows: async () => ++calls === 1
      ? { status: 200, content: [{ ROWID: "1" }], more_records: true, next_token: "page-two" }
      : { status: 403, content: [] } }, "Failed"), denied("FORBIDDEN"));
  });
  await check("Missing/repeated pagination tokens and malformed page flags fail without a loop", async () => {
    for (const response of [{ status: 200, content: [], more_records: true }, { status: 200, content: [], more_records: "false" }, { status: 200, content: {}, more_records: false }, { status: 200, content: [], more_records: true, next_token: "repeat" }]) {
      let calls = 0;
      await assert.rejects(readCatalystPages({ getPagedRows: async () => { calls += 1; return response; } }, "Failed"));
      assert.ok(calls <= 2);
    }
  });
  await check("Project, version and activity errors cannot masquerade as empty lists", async () => {
    for (const [tableName, load] of [["Projects", (platform) => platform.projects.listProjects()], ["ProjectVersions", (platform) => platform.projects.listVersions({ projectId: "40001" })], ["AuditEvents", (platform) => platform.audit.listEvents()]]) {
      const { state, platform } = fixture(); state.pageResponses[tableName] = { status: 403, content: [] };
      await assert.rejects(load(platform), denied("FORBIDDEN"));
    }
  });
  await check("A failed version lookup or invalid counter cannot reset numbering and create a new version", async () => {
    for (const response of [{ status: 503, content: [] }, { status: 200, content: [{ ROWID: "1", ProjectId: "40001", VersionNo: "bad" }] }]) {
      const { state, platform } = fixture(); state.pageResponses.ProjectVersions = response;
      await assert.rejects(platform.projects.createVersion({ projectId: "40001", envelope: { snapshot: {} } }));
      assert.equal(state.calls.some((call) => call.method === "addRow"), false);
    }
  });
  await check("Unconfirmed version inserts and missing parent access do not return fabricated version IDs", async () => {
    const { state, platform } = fixture(); state.insertResponses.ProjectVersions = { status: 200, content: [] };
    await assert.rejects(platform.projects.createVersion({ projectId: "40001", envelope: { snapshot: {} } }));
    assert.equal(state.calls.some((call) => call.tableName === "AuditEvents"), false);
    const blocked = fixture(); blocked.state.getResponse = { status: 403 };
    await assert.rejects(blocked.platform.projects.createVersion({ projectId: "40001", envelope: { snapshot: {} } }), denied("FORBIDDEN"));
    assert.equal(blocked.state.calls.some((call) => call.method === "addRow"), false);
  });
  await check("Activity writes require a server acknowledgement and cannot transmit a forged actor", async () => {
    const { state, platform } = fixture();
    const event = await platform.audit.recordEvent({ action: "synthetic", actorUserId: "spoofed" });
    assert.equal(event.id, "90001");
    assert.equal(event.actor_user_id, "10001");
    assert.equal(event.action, "client_activity");
    assert.equal(Object.hasOwn(state.calls.find((call) => call.method === "control").payload, "actorUserId"), false);
    state.insertResponses.AuditEvents = { status: 403, content: [] };
    await assert.rejects(platform.audit.recordEvent({ action: "synthetic" }), denied("FORBIDDEN"));
  });
  await check("A secondary audit failure does not turn an acknowledged project create into a duplicate-create retry", async () => {
    const { state, platform } = fixture(); state.insertResponses.AuditEvents = { status: 503, content: [] };
    const created = await platform.projects.createProject({ record: { name: "SYNTHETIC" } });
    assert.equal(created.id, "40001");
    assert.equal(state.calls.filter((call) => call.tableName === "Projects" && call.method === "addRow").length, 1);
  });
  await check("Unavailable cloud reviews and quotes never read or write browser-local storage", async () => {
    let storageCalls = 0;
    const storage = new Proxy({}, { get() { storageCalls += 1; throw new Error("Local storage accessed"); } });
    const platform = createCatalystPlatform({ storage });
    assert.equal(repositorySupport(platform.reviews).available, false);
    for (const method of ["listSubmissions", "createSubmission", "transitionSubmission"]) await assert.rejects(platform.reviews[method]({}), denied("NOT_CONFIGURED"));
    for (const method of ["recordDesignRevision", "createDraft", "issueQuote", "create", "listQuotes", "getQuote"]) await assert.rejects(platform.quotes[method]({}), denied("NOT_CONFIGURED"));
    assert.equal(storageCalls, 0);
    assert.equal(repositorySupport({ support: { available: "true" } }).available, false);
  });
  await check("Cloud review and version screens distinguish unavailable/error states and scope previous records", async () => {
    const source = await readFile("src/App.jsx", "utf8");
    assert.match(source, /if \(!support\.available \|\| loading \|\| error\) return;/);
    assert.match(source, /reviewData\.scope === scope/);
    assert.match(source, /history\.scope === scope/);
    assert.match(source, /No previous approval is shown/);
    assert.match(source, /This does not mean the project has no versions/);
    assert.doesNotMatch(source, /saved in Zoho and tamper-proof/);
  });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "vf-predeploy-"));
  try {
    fs.mkdirSync(path.join(directory, "src", "utils"), { recursive: true });
    fs.mkdirSync(path.join(directory, "qa"));
    fs.mkdirSync(path.join(directory, "dist"));
    fs.writeFileSync(path.join(directory, "index.html"), "SYNTHETIC entry");
    fs.writeFileSync(path.join(directory, "package.json"), JSON.stringify({ scripts: { "test:all": "npm run test:fixture" } }));
    fs.writeFileSync(path.join(directory, "package-lock.json"), "{}");
    fs.writeFileSync(path.join(directory, "src", "utils", "schemaMigration.js"), 'export const APP_VERSION = "SYNTHETIC";');
    fs.writeFileSync(path.join(directory, "src", "utils", "designRevision.js"), 'export const DESIGN_CALCULATION_VERSION = "SYNTHETIC-CALC";');
    await check("Source fingerprints are reproducible, exclude generated output and change when runtime inputs change", () => {
      const before = sourceManifest(directory).sourceFingerprint;
      fs.writeFileSync(path.join(directory, "qa", "synthetic.json"), "generated output");
      fs.writeFileSync(path.join(directory, "dist", "index.html"), "build output");
      fs.writeFileSync(path.join(directory, ".env.local"), "SYNTHETIC_CONFIGURATION_ONLY=true");
      assert.equal(sourceManifest(directory).sourceFingerprint, before);
      fs.writeFileSync(path.join(directory, "index.html"), "SYNTHETIC changed entry");
      assert.notEqual(sourceManifest(directory).sourceFingerprint, before);
    });
    await check("Source secret findings report locations without printing credential-like values", () => {
      const syntheticToken = "sk-ant-" + "X".repeat(40);
      const fixtureFile = path.join(directory, "src", "synthetic-key.js");
      fs.writeFileSync(fixtureFile, syntheticToken);
      const scan = scanSourceSecrets(directory, sourceManifest(directory));
      assert.equal(scan.status, "FINDINGS");
      assert.ok(scan.findings.some((finding) => finding.kind === "anthropic-key"));
      assert.equal(JSON.stringify(scan).includes(syntheticToken), false);
      fs.unlinkSync(fixtureFile);
      assert.equal(scanSourceSecrets(directory, sourceManifest(directory)).status, "NO_MATCHES");
    });
    await check("Build provenance captures provider/calculation identity and rejects a source change during compilation", () => {
      const plugin = buildProvenancePlugin(directory);
      plugin.configResolved({ env: { VITE_VOLTFLOW_PROVIDER: "catalyst" } });
      plugin.buildStart();
      let asset;
      plugin.generateBundle.call({ emitFile: (value) => { asset = value; } });
      const provenance = JSON.parse(asset.source);
      assert.equal(asset.fileName, "voltflow-build.json");
      assert.equal(provenance.configuredProvider, "catalyst");
      assert.equal(provenance.calculationVersion, "SYNTHETIC-CALC");
      assert.equal(provenance.releaseApproval, false);
      fs.writeFileSync(path.join(directory, "index.html"), "SYNTHETIC change during build");
      assert.throws(() => plugin.generateBundle.call({ emitFile() {} }), /changed during the build/);
    });
    await check("Local preflight rejects stale evidence and never grants live release approval even when local fixtures pass", () => {
      const fingerprint = sourceManifest(directory).sourceFingerprint;
      fs.writeFileSync(path.join(directory, "qa", "regression-summary.json"), JSON.stringify([{ name: "test:fixture", exitCode: 0 }]));
      fs.writeFileSync(path.join(directory, "qa", "regression-context.json"), JSON.stringify({ sourceUnchanged: true, sourceFingerprint: fingerprint, failed: 0, suites: 1 }));
      fs.writeFileSync(path.join(directory, "dist", "voltflow-build.json"), JSON.stringify({ sourceFingerprint: fingerprint, configuredProvider: "catalyst" }));
      fs.writeFileSync(path.join(directory, "qa", "dependency-audit.json"), JSON.stringify({ checkedAt: new Date().toISOString(), lockfileSha256: sha256(fs.readFileSync(path.join(directory, "package-lock.json"))), report: { auditReportVersion: 2, metadata: { vulnerabilities: { total: 0 } } } }));
      const script = path.resolve("scripts/predeployment-preflight.mjs");
      const run = () => spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" });
      const passing = run(); assert.equal(passing.status, 0, passing.stderr);
      assert.equal(JSON.parse(passing.stdout).releaseApproval, false);
      fs.writeFileSync(path.join(directory, "index.html"), "SYNTHETIC untested source change");
      const stale = run(); assert.equal(stale.status, 1);
      assert.equal(JSON.parse(stale.stdout).checks.regressions.status, "MISSING_OR_STALE");
      assert.equal(JSON.parse(stale.stdout).checks.build.status, "MISSING_OR_STALE");
    });
  } finally {
    const resolvedFixture = path.resolve(directory);
    const allowedPrefix = path.resolve(os.tmpdir()) + path.sep + "vf-predeploy-";
    if (!resolvedFixture.startsWith(allowedPrefix)) throw new Error("Refusing to remove an unexpected fixture directory");
    fs.rmSync(resolvedFixture, { recursive: true, force: true });
  }
} finally {
  globalThis.fetch = previousFetch;
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
}
await writeFile("qa/predeployment-results.json", JSON.stringify({ scope: "Synthetic SDK response and local regression checks. No live authorisation proof.", results }, null, 2));
const failures = results.filter((result) => result.status === "FAIL");
console.log(`\n${results.length} pre-deployment regression groups; ${failures.length} failing.`);
process.exitCode = failures.length ? 1 : 0;

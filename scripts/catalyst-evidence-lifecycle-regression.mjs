import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import { readFile, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import vm from "node:vm";
import path from "node:path";
import { createCatalystPlatform } from "../src/platform/catalystAdapter.js";
import { callEvidenceControl, readControlPages } from "../src/platform/catalystEvidenceControl.js";

const require = createRequire(import.meta.url);
const { createEvidenceService, boundedBytes, MAX_BYTES } = require("../catalyst-functions/voltflow-evidence-control/service.cjs");
const { createRepository, literal } = require("../catalyst-functions/voltflow-evidence-control/repository.cjs");
const bucketName = "voltflow-evidence-941921258";
const actorA = { user_id: "1001", zuid: "2001", org_id: "3001", status: "ACTIVE", role_details: { role_name: "App User" } };
const actorB = { ...actorA, user_id: "1002", zuid: "2002", org_id: "3002" };
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const failure = status => error => error.status === status;
const results = [];
async function check(label, action) {
  try { await action(); results.push({ label, status: "PASS" }); console.log(`PASS: ${label}`); }
  catch (error) { results.push({ label, status: "FAIL", error: error.message }); console.error(`FAIL: ${label}\n${error.stack}`); }
}
function fixture() {
  const state = {
    projects: new Map([["4001", { ROWID: "4001", CREATORID: "1001" }], ["4002", { ROWID: "4002", CREATORID: "1002" }]]),
    evidence: new Map(), audits: new Map(), objects: new Map(), calls: [], sequence: 5000, versions: 0,
    auditDown: false, lostInsert: false, lostTransition: null, corruptCopy: false, listOverride: null,
  };
  function put(key, bytes) {
    const versions = state.objects.get(key) || new Map();
    const version = `version-${++state.versions}`;
    versions.set(version, Buffer.from(bytes)); state.objects.set(key, versions); return version;
  }
  const repo = {
    assertSchema: async () => {},
    project: async id => state.projects.get(id) || null,
    evidence: async id => { const row = state.evidence.get(id); return row ? { ...row } : null; },
    evidenceByKey: async key => { const row = [...state.evidence.values()].find(row => row.RegistrationKey === key); return row ? { ...row } : null; },
    auditByKey: async key => state.audits.get(key) || null,
    insertEvidence: async fields => {
      if ([...state.evidence.values()].some(row => row.RegistrationKey === fields.RegistrationKey)) throw new Error("unique");
      const row = { ...fields, ROWID: String(++state.sequence) }; state.evidence.set(row.ROWID, row);
      if (state.lostInsert) throw new Error("lost insert acknowledgement");
      return { ...row };
    },
    insertAudit: async fields => {
      if (state.auditDown) throw new Error("audit unavailable");
      if (state.audits.has(fields.EventKey)) throw new Error("unique");
      const row = { ...fields, ROWID: String(++state.sequence) }; state.audits.set(fields.EventKey, row); return row;
    },
    transition: async (id, expected, fields) => {
      state.calls.push({ transition: { id, expected, fields } });
      const row = state.evidence.get(id);
      if (row.Status === expected) Object.assign(row, fields);
      if (state.lostTransition === fields.Status) throw new Error("lost transition acknowledgement");
    },
    listEvidence: async (zuid, project) => ({ rows: state.listOverride || [...state.evidence.values()].filter(row => row.UploadedBy === zuid && row.ProjectKey === project), nextCursor: null }),
    listAudit: async (userId, project) => ({ rows: [...state.audits.values()].filter(row => row.ActorUserId === userId && (!project || row.ProjectRef === project)), nextCursor: null }),
  };
  const bucket = {
    details: async (key, version) => {
      state.calls.push({ details: { key, version } });
      const versions = state.objects.get(key); const selected = version || [...(versions?.keys() || [])].at(-1);
      const bytes = versions?.get(selected); if (!bytes) throw new Error("not found");
      return { key, size: bytes.length, version_id: selected };
    },
    read: async (key, version) => {
      state.calls.push({ read: { key, version } });
      return Readable.from([state.objects.get(key).get(version)]);
    },
    write: async (key, bytes) => {
      state.calls.push({ write: key });
      return put(key, state.corruptCopy ? Buffer.alloc(bytes.length, 7) : bytes);
    },
  };
  const service = createEvidenceService({ repo, bucket, bucketName, now: () => "2026-10-31T07:00:00.000Z", makeId: () => `operation-${++state.sequence}` });
  async function upload(patch = {}) {
    const key = "EV-synthetic"; const path = `draft/2001/projects/4001/evidence/${key}/roof.png`;
    put(path, png);
    const body = { action: "FINALIZE_UPLOAD", evidenceKey: key, projectKey: "4001", objectKey: path, fileName: "roof.png", mimeType: "image/png", sizeBytes: png.length, sha256: hash(png), ...patch };
    const response = await service(actorA, body);
    return { body, row: response.evidence };
  }
  return { state, repo, bucket, service, put, upload };
}

await check("Signed-out, inactive, malformed and unknown-role callers are denied", async () => {
  const f = fixture();
  for (const actor of [null, { ...actorA, status: "INACTIVE" }, { ...actorA, user_id: "1001 OR 1=1" }, { ...actorA, zuid: Number.MAX_SAFE_INTEGER + 1 }]) await assert.rejects(f.service(actor, { action: "LIST_EVIDENCE", projectKey: "4001" }), failure(401));
  for (const role of ["not-admin", "App Administrator Assistant", "client", "financier", ""]) await assert.rejects(f.service({ ...actorA, role_details: { role_name: role } }, { action: "LIST_EVIDENCE", projectKey: "4001" }), failure(403));
});
await check("A forged project cannot be registered even under the caller's draft prefix", async () => {
  const f = fixture();
  await assert.rejects(f.upload({ projectKey: "4002", objectKey: "draft/2001/projects/4002/evidence/EV-synthetic/roof.png" }), failure(404));
  assert.equal(f.state.calls.length, 0); assert.equal(f.state.evidence.size, 0);
});
await check("Finalisation derives owner, bucket, status, size and SHA-256 on the server", async () => {
  const f = fixture();
  const { row } = await f.upload({ UploadedBy: "2002", Status: "VERIFIED", BucketName: "attacker", VerifiedBy: "attacker", RegistrationKey: "attacker" });
  assert.equal(row.RegistrationKey, row.EvidenceKey);
  assert.equal(row.UploadedBy, "2001"); assert.equal(row.Status, "DRAFT"); assert.equal(row.BucketName, bucketName); assert.equal(row.VerifiedBy, undefined); assert.equal(row.Sha256, hash(png)); assert.ok(row.ObjectVersionId);
});
await check("Invalid actual contents, false sizes and false checksums never register metadata", async () => {
  for (const patch of [{ sizeBytes: -1 }, { sizeBytes: MAX_BYTES + 1 }, { sizeBytes: png.length + 1 }, { mimeType: "application/pdf" }, { sha256: "0".repeat(64) }]) {
    const f = fixture(); await assert.rejects(f.upload(patch)); assert.equal(f.state.evidence.size, 0);
  }
  const f = fixture(); const bad = Buffer.from("this is not a PNG");
  f.put("draft/2001/projects/4001/evidence/EV-synthetic/roof.png", bad);
  await assert.rejects(f.service(actorA, { action: "FINALIZE_UPLOAD", evidenceKey: "EV-synthetic", projectKey: "4001", objectKey: "draft/2001/projects/4001/evidence/EV-synthetic/roof.png", fileName: "roof.png", mimeType: "image/png", sizeBytes: bad.length }), failure(415));
});
await check("Boolean existence results cannot masquerade as size/version metadata", async () => {
  const f = fixture(); f.bucket.details = async () => true;
  await assert.rejects(f.upload(), failure(409)); assert.equal(f.state.evidence.size, 0);
});
await check("Storage reads stop when the byte limit is exceeded", async () => {
  let destroyed = false;
  const stream = Readable.from([Buffer.alloc(5), Buffer.alloc(6)]); stream.destroy = () => { destroyed = true; };
  await assert.rejects(boundedBytes(stream, 10), failure(413)); assert.equal(destroyed, true);
});
await check("Lost insert acknowledgements and repeated registration do not duplicate records", async () => {
  const f = fixture(); f.state.lostInsert = true; const { body, row } = await f.upload();
  const again = await f.service(actorA, body); assert.equal(again.evidence.ROWID, row.ROWID); assert.equal(f.state.evidence.size, 1); assert.equal(f.state.audits.size, 1);
  await assert.rejects(f.service(actorA, { ...body, sha256: "0".repeat(64) }), failure(409));
});
await check("Concurrent finalisation converges on the unique evidence record", async () => {
  const f = fixture(); const path = "draft/2001/projects/4001/evidence/EV-race/roof.png"; f.put(path, png);
  const request = { action: "FINALIZE_UPLOAD", evidenceKey: "EV-race", projectKey: "4001", objectKey: path, fileName: "roof.png", mimeType: "image/png", sizeBytes: png.length };
  const values = await Promise.all([f.service(actorA, request), f.service(actorA, request)]);
  assert.equal(values[0].evidence.ROWID, values[1].evidence.ROWID); assert.equal(f.state.evidence.size, 1); assert.equal(f.state.audits.size, 1);
});
await check("An audit outage is not reported as success, and registration remains retryable", async () => {
  const f = fixture(); f.state.auditDown = true; await assert.rejects(f.upload(), failure(503));
  assert.equal(f.state.evidence.size, 1); assert.equal(f.state.objects.size, 1);
  f.state.auditDown = false; const result = await f.upload(); assert.ok(result.row.ROWID); assert.equal(f.state.evidence.size, 1); assert.equal(f.state.audits.size, 1);
});
await check("User B and an unrelated application administrator cannot read or mutate A's evidence", async () => {
  const f = fixture(); const { row } = await f.upload();
  for (const actor of [actorB, { ...actorB, role_details: { role_name: "App Administrator" } }]) {
    for (const action of ["GET_EVIDENCE", "VERIFY_EVIDENCE", "REJECT_EVIDENCE", "DELETE_DRAFT", "GET_VERSION_DETAILS"]) await assert.rejects(f.service(actor, { action, evidenceId: row.ROWID }), failure(404));
    await assert.rejects(f.service(actor, { action: "LIST_EVIDENCE", projectKey: "4001" }), failure(404));
    await assert.rejects(f.service(actor, { action: "LIST_ACTIVITY", projectKey: "4001" }), failure(404));
  }
});
await check("Verification hashes the pinned registered version even after a draft overwrite", async () => {
  const f = fixture(); const { row } = await f.upload();
  f.put(row.ObjectKey, Buffer.alloc(png.length, 9));
  const result = await f.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID });
  assert.equal(result.evidence.Status, "VERIFIED"); assert.equal(result.evidence.VerifiedBy, "2001");
  assert.match(result.evidence.ObjectKey, /^verified\/2001\//); assert.equal(result.evidence.RevisionNo, 2);
  assert.equal(hash(f.state.objects.get(result.evidence.ObjectKey).get(result.evidence.ObjectVersionId)), hash(png));
});
await check("Same-size destination corruption cannot produce a verified record", async () => {
  const f = fixture(); const { row } = await f.upload(); f.state.corruptCopy = true;
  await assert.rejects(f.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID }), failure(409));
  assert.equal(f.state.evidence.get(row.ROWID).Status, "DRAFT"); assert.equal([...f.state.audits.values()].some(row => row.Action === "evidence_verified"), false);
});
await check("A lost conditional-commit response is resolved from the durable record", async () => {
  const f = fixture(); const { row } = await f.upload(); f.state.lostTransition = "VERIFIED";
  const result = await f.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID });
  assert.equal(result.evidence.Status, "VERIFIED");
});
await check("Concurrent verification claims allow one copy, and a retry returns the same verified record", async () => {
  const f = fixture(); const { row } = await f.upload();
  const request = { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID };
  const attempts = await Promise.allSettled([f.service(actorA, request), f.service(actorA, request)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(f.state.calls.filter(call => call.write).length, 1);
  const retry = await f.service(actorA, request); assert.equal(retry.evidence.Status, "VERIFIED");
  assert.equal([...f.state.audits.values()].filter(row => row.Action === "evidence_verified").length, 1);
});
await check("Verified evidence cannot be rejected or removed through lifecycle actions", async () => {
  const f = fixture(); const { row } = await f.upload(); await f.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID });
  for (const action of ["REJECT_EVIDENCE", "DELETE_DRAFT"]) await assert.rejects(f.service(actorA, { action, evidenceId: row.ROWID }), failure(409));
});
await check("Technicians can handle their own drafts but cannot verify them", async () => {
  const f = fixture(); const { row } = await f.upload();
  const technician = { ...actorA, role_details: { role_name: "Technician" } };
  assert.equal((await f.service(technician, { action: "GET_EVIDENCE", evidenceId: row.ROWID })).evidence.ROWID, row.ROWID);
  await assert.rejects(f.service(technician, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID }), failure(403));
});
await check("Expired verification claims recover, and stale workers cannot commit over the new result", async () => {
  const f = fixture(); const { row } = await f.upload();
  const expired = `VERIFYING:${Date.parse("2026-10-31T06:40:00.000Z")}:old-worker`;
  f.state.evidence.get(row.ROWID).Status = expired;
  const result = await f.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: row.ROWID });
  assert.equal(result.evidence.Status, "VERIFIED");
  await f.repo.transition(row.ROWID, expired, { Status: "DRAFT" });
  assert.equal(f.state.evidence.get(row.ROWID).Status, "VERIFIED");
  const other = fixture(); const draft = await other.upload();
  other.state.evidence.get(draft.row.ROWID).Status = `VERIFYING:${Date.parse("2026-10-31T06:59:00.000Z")}:active-worker`;
  await assert.rejects(other.service(actorA, { action: "VERIFY_EVIDENCE", evidenceId: draft.row.ROWID }), failure(409));
});
await check("Legacy browser-written audit entries are labelled rather than presented as trusted events", async () => {
  const f = fixture();
  f.state.audits.set("legacy", { ROWID: "7001", Action: "evidence_verified", ActorUserId: "1001", ProjectRef: "4001", Detail: "old browser report" });
  const list = await f.service(actorA, { action: "LIST_ACTIVITY", projectKey: "4001" });
  assert.equal(list.events[0].Action, "legacy_activity"); assert.match(list.events[0].Detail, /^Legacy record \(evidence_verified\):/);
});
await check("Removing a draft preserves its tombstone and audit and is safely repeatable", async () => {
  const f = fixture(); const { row } = await f.upload(); const request = { action: "DELETE_DRAFT", evidenceId: row.ROWID };
  assert.equal((await f.service(actorA, request)).deleted, true); await f.service(actorA, request);
  assert.equal(f.state.evidence.size, 1); assert.equal(f.state.evidence.get(row.ROWID).Status, "DELETED");
  assert.equal((await f.service(actorA, { action: "LIST_EVIDENCE", projectKey: "4001" })).evidence.length, 0);
  assert.equal([...f.state.audits.values()].filter(row => row.Action === "evidence_removed").length, 1);
});
await check("Browser activity cannot forge a trusted lifecycle event, actor or timestamp", async () => {
  const f = fixture();
  const result = await f.service(actorA, { action: "RECORD_ACTIVITY", requestId: "request-1", projectKey: "4001", reportedAction: "evidence_verified", detail: "client statement", ActorUserId: "1002", OccurredAt: "yesterday" });
  assert.equal(result.event.Action, "client_activity"); assert.equal(result.event.ActorUserId, "1001");
  assert.match(result.event.Detail, /^Client report \(evidence_verified\):/); assert.equal(result.event.OccurredAt, "2026-10-31T07:00:00.000Z");
});
await check("Identifier injection and cross-owner query results fail closed", async () => {
  const f = fixture(); await assert.rejects(f.service(actorA, { action: "GET_EVIDENCE", evidenceId: "5001 OR 1=1" }), failure(400));
  f.state.listOverride = [{ ROWID: "5001", UploadedBy: "2002", ProjectKey: "4001" }];
  await assert.rejects(f.service(actorA, { action: "LIST_EVIDENCE", projectKey: "4001" }), failure(503));
  for (const value of ["x' OR 1=1", "x\\y", "x\ny", Infinity]) assert.throws(() => literal(value));
});
await check("Schema checks require the missing fields and both unique retry keys", async () => {
  const fields = { Evidence: ["ObjectKey", "StorageProvider", "BucketName", "ObjectVersionId", "VerifiedBy", "VerifiedAt", "EvidenceKey", "RegistrationKey"], AuditEvents: ["EventKey"] };
  const columns = table => fields[table].map(column_name => ({ column_name, data_type: column_name === "ObjectKey" ? "text" : "varchar", is_unique: ["EventKey", "RegistrationKey"].includes(column_name) }));
  const app = { datastore: () => ({ table: table => ({ getAllColumns: async () => columns(table) }) }) };
  await createRepository(app).assertSchema();
  const incomplete = { datastore: () => ({ table: table => ({ getAllColumns: async () => columns(table).filter(column => column.column_name !== "ObjectKey") }) }) };
  await assert.rejects(createRepository(incomplete).assertSchema(), failure(503));
  const unsafe = { datastore: () => ({ table: table => ({ getAllColumns: async () => columns(table).map(column => ({ ...column, is_unique: false })) }) }) };
  await assert.rejects(createRepository(unsafe).assertSchema(), failure(503));
  const missingRegistration = { datastore: () => ({ table: table => ({ getAllColumns: async () => columns(table).filter(column => column.column_name !== "RegistrationKey") }) }) };
  await assert.rejects(createRepository(missingRegistration).assertSchema(), failure(503));
  let lookupSql;
  const lookup = { zcql: () => ({ executeZCQLQuery: async sql => { lookupSql = sql; return []; } }) };
  await createRepository(lookup).evidenceByKey("EV-synthetic");
  assert.match(lookupSql, /WHERE RegistrationKey = 'EV-synthetic'/);
});
await check("Installed Catalyst SDKs preserve admin request context and request the pinned object version", async () => {
  const sdkRequire = createRequire(new URL("../catalyst-functions/voltflow-evidence-control/package.json", import.meta.url));
  const sdk = sdkRequire("zcatalyst-sdk-node");
  const { Stratus } = sdkRequire("@zcatalyst/stratus");
  const { HttpClient } = sdkRequire(path.join(path.dirname(sdkRequire.resolve("@zcatalyst/transport")), "http-handler.js"));
  const originalSend = HttpClient.prototype.send;
  const requests = [];
  HttpClient.prototype.send = async function (request) {
    requests.push(request);
    assert.equal(request.headers.Authorization, "Zoho-oauthtoken SYNTHETIC-admin");
    return { statusCode: 200, data: { data: { key: "draft/2001/sample.png", size: png.length, version_id: "version-1" } } };
  };
  try {
    const app = sdk.initialize({ headers: {
      "x-zc-projectid": "1234", "x-zc-project-key": "SYNTHETIC-project-key", "x-zc-environment": "Development",
      "x-zc-project-domain": "synthetic.invalid", "x-zc-user-type": "user",
      "x-zc-admin-cred-type": "token", "x-zc-admin-cred-token": "SYNTHETIC-admin",
      "x-zc-user-cred-type": "token", "x-zc-user-cred-token": "SYNTHETIC-user",
    } }, { scope: "admin" });
    const storage = new Stratus(app).bucket(bucketName);
    const meta = await storage.object("draft/2001/sample.png").getDetails("version-1");
    assert.equal(meta.version_id, "version-1"); assert.equal(requests[0].qs.version_id, "version-1");
    assert.equal(app.credential.getCurrentUser(), "admin");
    assert.equal(await storage.headObject("draft/2001/sample.png"), true);
    assert.equal(typeof storage.putObject, "function");
    assert.equal(typeof sdkRequire("./index.js"), "function");
  } finally { HttpClient.prototype.send = originalSend; }
});

const previousWindow = globalThis.window; const previousFetch = globalThis.fetch;
try {
  await check("Browser upload retries keep the same evidence key and do not re-upload a confirmed binary", async () => {
    const f = fixture(); let uploads = 0; let loseFirst = true;
    globalThis.window = { catalyst: {
      auth: { isUserAuthenticated: async () => ({ status: 200, content: actorA }) }, table: {},
      stratus: { bucket: () => ({ putObject: (key, file) => ({ start: async () => { uploads++; f.put(key, Buffer.from(await file.arrayBuffer())); return { status: 200, content: true }; } }) }) },
    } };
    globalThis.fetch = async (_url, options) => {
      const result = await f.service(actorA, JSON.parse(options.body));
      if (loseFirst) { loseFirst = false; throw new Error("lost HTTP response after commit"); }
      return { ok: true, status: 200, json: async () => ({ ...result, protocol: 2 }) };
    };
    const platform = createCatalystPlatform(); const file = new Blob([png], { type: "image/png" });
    const input = { projectId: "4001", filename: "roof.png", mimeType: "image/png", sizeBytes: png.length, checksumSha256: hash(png) };
    const prepared = await platform.evidence.prepareUpload(input);
    await platform.evidence.uploadPreparedFile({ storagePath: prepared.storagePath, file });
    await assert.rejects(platform.evidence.completeUpload({ evidenceId: prepared.evidenceId }));
    const retry = await platform.evidence.prepareUpload(input); assert.equal(retry.evidenceId, prepared.evidenceId);
    await platform.evidence.uploadPreparedFile({ storagePath: retry.storagePath, file });
    const saved = await platform.evidence.completeUpload({ evidenceId: retry.evidenceId });
    assert.ok(saved.id); assert.equal(uploads, 1); assert.equal(f.state.evidence.size, 1);
  });
  await check("Malformed and legacy service acknowledgements never become successful UI records", async () => {
    for (const body of [{ status: "OK" }, { status: "ERROR", protocol: 2 }, { status: "OK", protocol: 2, evidence: null }]) {
      globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => body });
      if (!body.protocol || body.status !== "OK") await assert.rejects(callEvidenceControl("GET_EVIDENCE", { evidenceId: "5001" }));
      else await assert.rejects(createCatalystPlatform().evidence.reviewEvidence({ evidenceId: "5001", status: "verified" }));
    }
  });
  await check("Evidence/activity denials and repeated pagination cursors stay errors", async () => {
    globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ status: "DENIED", message: "Denied" }) });
    await assert.rejects(createCatalystPlatform().evidence.listEvidence({ projectId: "4001" }), error => error.code === "FORBIDDEN");
    await assert.rejects(createCatalystPlatform().audit.listEvents(), error => error.code === "FORBIDDEN");
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ status: "OK", protocol: 2, evidence: [], nextCursor: "5001" }) });
    await assert.rejects(readControlPages("LIST_EVIDENCE", { projectKey: "4001" }, "evidence"));
  });
  await check("A changed account cannot complete another account's prepared upload", async () => {
    const f = fixture(); let actor = actorA;
    globalThis.window = { catalyst: { auth: { isUserAuthenticated: async () => ({ status: 200, content: actor }) }, table: {}, stratus: { bucket: () => ({ putObject: key => ({ start: async () => { f.put(key, png); return { status: 200, content: true }; } }) }) } } };
    const repo = createCatalystPlatform().evidence; const prepared = await repo.prepareUpload({ projectId: "4001", filename: "roof.png", mimeType: "image/png", sizeBytes: png.length });
    await repo.uploadPreparedFile({ storagePath: prepared.storagePath, file: new Blob([png]) }); actor = actorB;
    await assert.rejects(repo.completeUpload({ evidenceId: prepared.evidenceId }), error => error.code === "FORBIDDEN");
  });
  await check("The deployed handler rejects wrong methods, origins, content types and maintenance mode", async () => {
    const source = await readFile(new URL("../catalyst-functions/voltflow-evidence-control/handler.cjs", import.meta.url), "utf8");
    const sandbox = { module: { exports: {} }, Buffer, process: { env: {} }, require: name => {
      if (name === "zcatalyst-sdk-node") return { initialize: () => ({ userManagement: () => ({ getCurrentUser: async () => actorA }) }) };
      if (name === "@zcatalyst/stratus") return { Stratus: class {} };
      if (name === "./service.cjs") return require("../catalyst-functions/voltflow-evidence-control/service.cjs");
      if (name === "./repository.cjs") return { createRepository: () => ({}) };
      throw new Error(name);
    } };
    vm.runInNewContext(source, sandbox);
    async function status(req) {
      const response = { setHeader() {}, status(value) { this.code = value; }, send(body) { this.body = JSON.parse(body); } };
      await sandbox.module.exports(req, response); return response.code;
    }
    assert.equal(await status({ method: "GET" }), 405);
    assert.equal(await status({ method: "POST", headers: { "content-type": "text/plain" } }), 415);
    assert.equal(await status({ method: "POST", headers: { "content-type": "application/json", origin: "https://attacker.invalid" } }), 403);
    assert.equal(await status({ method: "POST", headers: { "content-type": "application/json" } }), 503);
  });
} finally { globalThis.window = previousWindow; globalThis.fetch = previousFetch; }

const summary = { generatedAt: new Date().toISOString(), scope: "synthetic local service and client tests; no live security proof", passed: results.filter(result => result.status === "PASS").length, failed: results.filter(result => result.status === "FAIL").length, results };
await writeFile(new URL("../qa/catalyst-evidence-lifecycle-results.json", import.meta.url), JSON.stringify(summary, null, 2));
console.log(`Evidence lifecycle: ${summary.passed} passed, ${summary.failed} failed.`);
if (summary.failed) process.exitCode = 1;

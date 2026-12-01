"use strict";
const crypto = require("node:crypto");

const MAX_BYTES = 25 * 1024 * 1024;
const ROLES = new Set(["app user", "app administrator", "engineer", "manager", "technician"]);
class ServiceError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function fail(status, message) { throw new ServiceError(status, message); }
function numeric(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) fail(400, "Invalid identifier.");
  const text = String(value ?? "");
  if (!/^[1-9][0-9]{0,24}$/.test(text)) fail(400, "Invalid identifier.");
  return text;
}
function keyPart(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) fail(400, "Invalid upload identifier.");
  return value;
}
function identity(raw) {
  let userId, zuid, orgId;
  try { userId = numeric(raw?.user_id); zuid = numeric(raw?.zuid); orgId = numeric(raw?.org_id); }
  catch { fail(401, "Sign in to continue."); }
  if (raw.status !== "ACTIVE") fail(401, "Sign in to continue.");
  const role = typeof raw.role_details?.role_name === "string" ? raw.role_details.role_name.trim().toLowerCase() : "";
  if (!ROLES.has(role)) fail(403, "This workspace does not have evidence access.");
  return { userId, zuid, orgId, role };
}
function fileName(value) {
  const base = String(value || "evidence").split(/[\\/]/).pop();
  return base.replace(/["<>#\\|\s]+/g, "_").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "evidence.bin";
}
const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
function detectedType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  fail(415, "Upload a JPEG, PNG or PDF file with matching contents.");
}
async function boundedBytes(stream, limit = MAX_BYTES) {
  const chunks = []; let length = 0;
  for await (const part of stream) {
    const bytes = Buffer.from(part); length += bytes.length;
    if (length > limit) { stream.destroy?.(); fail(413, "File exceeds the 25 MB limit."); }
    chunks.push(bytes);
  }
  if (length === 0) fail(400, "The file is empty.");
  return Buffer.concat(chunks, length);
}
async function boundedDigest(stream, limit = MAX_BYTES) {
  const hash = crypto.createHash("sha256"); let length = 0; let signature = Buffer.alloc(0);
  for await (const part of stream) {
    const bytes = Buffer.from(part); length += bytes.length;
    if (length > limit) { stream.destroy?.(); fail(413, "File exceeds the 25 MB limit."); }
    if (signature.length < 8) signature = Buffer.concat([signature, bytes.subarray(0, 8 - signature.length)]);
    hash.update(bytes);
  }
  if (!length) fail(400, "The file is empty.");
  return { size: length, sha256: hash.digest("hex"), mimeType: detectedType(signature) };
}
function record(row) {
  if (!row || typeof row !== "object") fail(503, "The saved record could not be confirmed. Retry.");
  numeric(row.ROWID); return row;
}
function same(row, fields) { return Object.entries(fields).every(([name, value]) => String(row?.[name] ?? "") === String(value ?? "")); }

// The repository and storage boundary is injected so failure/concurrency tests
// exercise the handler without a developer credential or a real customer file.
function createEvidenceService({ repo, bucket, bucketName, now = () => new Date().toISOString(), makeId = () => crypto.randomUUID() }) {
  async function ownedProject(caller, projectId) {
    const id = numeric(projectId);
    const project = await repo.project(id);
    if (!project || String(project.CREATORID) !== caller.userId) fail(404, "Project not found.");
    return record(project);
  }
  async function ownedEvidence(caller, evidenceId, includeDeleted = false) {
    const row = await repo.evidence(numeric(evidenceId));
    if (!row || String(row.UploadedBy) !== caller.zuid) fail(404, "Evidence not found.");
    await ownedProject(caller, row.ProjectKey);
    if (!includeDeleted && row.Status === "DELETED") fail(404, "Evidence not found.");
    if (row.BucketName !== bucketName || row.StorageProvider !== "STRATUS") fail(409, "This evidence needs a storage migration.");
    return record(row);
  }
  function expectedDraft(caller, projectId, evidenceKey, name) {
    return `draft/${caller.zuid}/projects/${projectId}/evidence/${evidenceKey}/${fileName(name)}`;
  }
  async function audit(caller, action, projectId, detail, idempotencyKey) {
    const eventKey = digest(`${caller.userId}|${action}|${idempotencyKey}`);
    const fields = { EventKey: eventKey, Action: action, ProjectRef: String(projectId || ""), ActorUserId: caller.userId, Detail: String(detail || "").slice(0, 9000) };
    let event = await repo.auditByKey(eventKey);
    if (!event) {
      try { await repo.insertAudit({ ...fields, OccurredAt: now() }); }
      catch { /* A lost acknowledgement or a unique-key race is resolved by reading. */ }
      event = await repo.auditByKey(eventKey);
    }
    if (!event || !same(event, fields)) fail(503, "Activity recording was not confirmed. Retry the operation.");
    return record(event);
  }
  async function transition(row, expected, changes) {
    try { await repo.transition(row.ROWID, expected, changes); }
    catch { /* Read the durable outcome before treating a lost response as failure. */ }
    const saved = await repo.evidence(row.ROWID);
    if (!same(saved, changes)) fail(409, "The evidence changed or is being processed. Reload and retry.");
    return record(saved);
  }
  async function details(objectKey, versionId) {
    const meta = await bucket.details(objectKey, versionId);
    if (!meta || typeof meta !== "object" || !Number.isSafeInteger(Number(meta.size)) || Number(meta.size) <= 0 || Number(meta.size) > MAX_BYTES || typeof meta.version_id !== "string" || !meta.version_id) {
      fail(409, "Storage size and version could not be confirmed.");
    }
    if (meta.key !== objectKey || (versionId && meta.version_id !== versionId)) fail(409, "Storage returned a different object or version.");
    return meta;
  }
  async function finalize(caller, body) {
    const projectId = numeric(body.projectKey); await ownedProject(caller, projectId);
    const evidenceKey = keyPart(body.evidenceKey);
    const name = fileName(body.fileName);
    const objectKey = expectedDraft(caller, projectId, evidenceKey, name);
    if (body.objectKey !== objectKey) fail(403, "The uploaded file does not belong to this project and user.");
    const mime = String(body.mimeType || "").toLowerCase();
    if (!["image/jpeg", "image/png", "application/pdf"].includes(mime)) fail(415, "Unsupported file type.");
    const size = Number(body.sizeBytes);
    if (!Number.isSafeInteger(size) || size <= 0) fail(400, "Invalid file size.");
    if (size > MAX_BYTES) fail(413, "File exceeds the 25 MB limit.");
    let saved = await repo.evidenceByKey(evidenceKey);
    if (saved) {
      if (!same(saved, { EvidenceKey: evidenceKey, RegistrationKey: evidenceKey, UploadedBy: caller.zuid, ProjectKey: projectId, FileName: name, MimeType: mime, FileSize: size }) || !["DRAFT", "VERIFIED", "REJECTED"].includes(saved.Status)) fail(409, "This upload identifier is already in use. Reload the evidence list.");
      if (body.sha256 && String(body.sha256).toLowerCase() !== saved.Sha256) fail(409, "This upload identifier belongs to different file contents.");
    } else {
      const meta = await details(objectKey);
      if (Number(meta.size) !== size) fail(409, "The uploaded size does not match the file.");
      const actual = await boundedDigest(await bucket.read(objectKey, meta.version_id));
      const sha = actual.sha256;
      if (actual.size !== size || actual.mimeType !== mime) fail(415, "The file contents do not match its declared type or size.");
      if (body.sha256 && (!/^[a-fA-F0-9]{64}$/.test(body.sha256) || body.sha256.toLowerCase() !== sha)) fail(409, "The uploaded file checksum does not match.");
      const fields = {
        EvidenceKey: evidenceKey, RegistrationKey: evidenceKey, ProjectKey: projectId, EvidenceType: String(body.evidenceType || "OTHER").slice(0, 255),
        StorageProvider: "STRATUS", BucketName: bucketName, ObjectKey: objectKey, ObjectVersionId: meta.version_id,
        FileName: name, MimeType: mime, FileSize: size, Sha256: sha, UploadedBy: caller.zuid, UploadedAt: now(),
        Status: "DRAFT", RevisionNo: 1, Notes: String(body.caption || "").slice(0, 9000),
      };
      try { await repo.insertEvidence(fields); } catch { /* Unique RegistrationKey supports safe retries. */ }
      saved = await repo.evidenceByKey(evidenceKey);
      if (!saved || !same(saved, { ...fields, UploadedAt: saved.UploadedAt })) fail(503, "Upload registration was not confirmed. Retry without re-uploading the file.");
    }
    await audit(caller, "evidence_registered", projectId, `Evidence ${saved.ROWID}; SHA-256 ${saved.Sha256}`, `registered:${saved.ROWID}`);
    return { status: "OK", evidence: record(saved) };
  }
  async function verify(caller, row) {
    if (caller.role === "technician") fail(403, "An engineer or manager must verify this evidence.");
    if (row.Status === "VERIFIED") {
      await audit(caller, "evidence_verified", row.ProjectKey, `Evidence ${row.ROWID}; SHA-256 ${row.Sha256}`, `verified:${row.ROWID}`);
      return { status: "OK", evidence: row };
    }
    // A crashed invocation must not lock the draft forever. Every later commit is
    // still conditional on its unique claim, so an expired worker cannot win after recovery.
    const interrupted = /^VERIFYING:([0-9]{13}):[A-Za-z0-9_-]+$/.exec(String(row.Status));
    if (interrupted && Date.parse(now()) - Number(interrupted[1]) > 10 * 60 * 1000) {
      row = await transition(row, row.Status, { Status: "DRAFT" });
    }
    if (row.Status !== "DRAFT") fail(409, "Only a draft can be verified. It may already be processing.");
    if (row.ObjectKey !== expectedDraft(caller, row.ProjectKey, keyPart(row.EvidenceKey), row.FileName) || !row.ObjectVersionId || !/^[a-f0-9]{64}$/.test(row.Sha256 || "")) fail(409, "The registered draft is incomplete.");
    const operation = keyPart(makeId()); const claim = `VERIFYING:${Date.parse(now())}:${operation}`;
    await transition(row, "DRAFT", { Status: claim });
    let committed = false;
    try {
      const meta = await details(row.ObjectKey, row.ObjectVersionId);
      const bytes = await boundedBytes(await bucket.read(row.ObjectKey, row.ObjectVersionId));
      if (bytes.length !== Number(row.FileSize) || Number(meta.size) !== bytes.length || digest(bytes) !== row.Sha256 || detectedType(bytes) !== row.MimeType) fail(409, "The registered file failed its integrity check.");
      const destination = `verified/${caller.zuid}/projects/${row.ProjectKey}/evidence/${row.EvidenceKey}/${operation}/${fileName(row.FileName)}`;
      // Upload the bytes that were hashed, rather than copying a mutable latest draft.
      await bucket.write(destination, bytes, row.MimeType);
      const copied = await details(destination);
      let confirmed;
      try { confirmed = await boundedDigest(await bucket.read(destination, copied.version_id)); }
      catch (error) { if (error instanceof ServiceError && error.status === 415) fail(409, "The verified copy failed its integrity check."); throw error; }
      if (confirmed.size !== bytes.length || confirmed.sha256 !== row.Sha256) fail(409, "The verified copy failed its integrity check.");
      await audit(caller, "evidence_verification_prepared", row.ProjectKey, `Evidence ${row.ROWID}; SHA-256 ${row.Sha256}`, `prepared:${row.ROWID}:${operation}`);
      const revision = Number(row.RevisionNo);
      if (!Number.isSafeInteger(revision) || revision < 1) fail(409, "Invalid evidence revision.");
      const saved = await transition(row, claim, {
        Status: "VERIFIED", ObjectKey: destination, ObjectVersionId: copied.version_id,
        VerifiedBy: caller.zuid, VerifiedAt: now(), RevisionNo: revision + 1,
      });
      committed = true;
      await audit(caller, "evidence_verified", row.ProjectKey, `Evidence ${row.ROWID}; SHA-256 ${row.Sha256}`, `verified:${row.ROWID}`);
      return { status: "OK", evidence: saved, draftCleanup: "retained" };
    } catch (error) {
      // Never delete a verified object on an ambiguous response. Unique, unreferenced
      // candidates and interrupted claims require a separate operator recovery step.
      if (!committed) {
        try { await repo.transition(row.ROWID, claim, { Status: "DRAFT" }); } catch { /* Preserve unknown durable state. */ }
      }
      throw error;
    }
  }
  return async function execute(rawCaller, body) {
    const caller = identity(rawCaller);
    if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Invalid request.");
    const action = String(body.action || "").toUpperCase();
    const allowed = new Set(["FINALIZE_UPLOAD", "VERIFY_EVIDENCE", "REJECT_EVIDENCE", "DELETE_DRAFT", "GET_VERSION_DETAILS", "GET_EVIDENCE", "LIST_EVIDENCE", "LIST_ACTIVITY", "RECORD_ACTIVITY"]);
    if (!allowed.has(action)) fail(400, "Unknown evidence operation.");
    await repo.assertSchema();
    if (action === "FINALIZE_UPLOAD") return finalize(caller, body);
    if (action === "LIST_EVIDENCE") {
      const projectId = numeric(body.projectKey); await ownedProject(caller, projectId);
      const page = await repo.listEvidence(caller.zuid, projectId, body.cursor ? numeric(body.cursor) : null);
      for (const row of page.rows) if (!same(row, { UploadedBy: caller.zuid, ProjectKey: projectId })) fail(503, "Evidence listing failed its ownership check.");
      return { status: "OK", evidence: page.rows.filter(row => row.Status !== "DELETED"), nextCursor: page.nextCursor };
    }
    if (action === "LIST_ACTIVITY") {
      const projectId = body.projectKey ? numeric(body.projectKey) : null;
      if (projectId) await ownedProject(caller, projectId);
      const page = await repo.listAudit(caller.userId, projectId, body.cursor ? numeric(body.cursor) : null);
      for (const row of page.rows) if (!same(row, { ActorUserId: caller.userId }) || (projectId && !same(row, { ProjectRef: projectId }))) fail(503, "Activity listing failed its ownership check.");
      const events = page.rows.map(row => /^[a-f0-9]{64}$/.test(row.EventKey || "") ? row : {
        ...row, Action: "legacy_activity", Detail: `Legacy record (${String(row.Action || "event").slice(0, 80)}): ${String(row.Detail || "").slice(0, 8000)}`,
      });
      return { status: "OK", events, nextCursor: page.nextCursor };
    }
    if (action === "RECORD_ACTIVITY") {
      const projectId = body.projectKey ? numeric(body.projectKey) : null;
      if (projectId) await ownedProject(caller, projectId);
      const requestId = keyPart(body.requestId);
      const reportedAction = String(body.reportedAction || "note").slice(0, 80);
      const detail = `Client report (${reportedAction}): ${String(body.detail || "").slice(0, 4000)}`;
      const event = await audit(caller, "client_activity", projectId, detail, `client:${requestId}`);
      return { status: "OK", event };
    }
    let row = await ownedEvidence(caller, body.evidenceId, action === "DELETE_DRAFT");
    if (action === "GET_EVIDENCE") return { status: "OK", evidence: row };
    if (action === "VERIFY_EVIDENCE") return verify(caller, row);
    if (action === "GET_VERSION_DETAILS") {
      const meta = await details(row.ObjectKey, row.ObjectVersionId);
      return { status: "OK", objectKey: row.ObjectKey, versionId: meta.version_id, size: Number(meta.size) };
    }
    const target = action === "REJECT_EVIDENCE" ? "REJECTED" : "DELETED";
    if (row.Status !== target) {
      if (row.Status !== "DRAFT") fail(409, "Only draft evidence can be rejected or removed.");
      row = await transition(row, "DRAFT", { Status: target });
    }
    await audit(caller, target === "REJECTED" ? "evidence_rejected" : "evidence_removed", row.ProjectKey, `Evidence ${row.ROWID}`, `${target}:${row.ROWID}`);
    // A tombstone preserves the history. Binary garbage collection is deliberately
    // separate; removing the UI record must not erase an audit or race verification.
    return { status: "OK", evidence: row, deleted: target === "DELETED", binaryCleanup: "retained" };
  };
}
module.exports = { createEvidenceService, ServiceError, identity, fileName, boundedBytes, MAX_BYTES };

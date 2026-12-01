// Zoho Catalyst platform adapter.
//
// The browser Catalyst Web SDK (window.catalyst) is loaded by the auth gate in
// index.html before this runs; getCatalyst() waits for it to be ready.

import {
  AuthProvider,
  ProjectRepository,
  EvidenceRepository,
  AuditRepository,
  assertPlatform,
} from "./contracts.js";
import { PlatformError, PLATFORM_ERROR_CODES, mapProviderError } from "./errors.js";
import { assertCatalystResponse, catalystIdentity, catalystRow, readCatalystPages } from "./catalystResponses.js";
import { UnavailableCloudReviewRepository, UnavailableCloudQuoteRepository } from "./unavailableRepositories.js";
import { callEvidenceControl, controlRecord, readControlPages } from "./catalystEvidenceControl.js";

const PROJECTS_TABLE = "Projects";
const VERSIONS_TABLE = "ProjectVersions";
// Evidence binaries live in Catalyst Stratus (File Store is deprecated — sunset 2026-10-31).
// Verified live: catalyst.stratus.bucket(NAME) exposes putObject/getObject/headObject/
// deleteObject/listPagedObjects. Per-user isolation is enforced by a bucket permission rule
// (X_ZUID) on the <ZUID>/... path prefix. Privileged lifecycle ops (verify/lock, controlled
// delete, version details) go through the voltflow-evidence-control serverless function.
const EVIDENCE_BUCKET = "voltflow-evidence-941921258";
const EVIDENCE_PROVIDER = "STRATUS";
const MAX_COLUMN_CHARS = 9500; // safety margin under the 10,000-char Text limit
const SNAPSHOT_COLUMNS = ["Snapshot", "Snapshot2"];
const VERSION_SNAPSHOT_COLUMNS = ["Snapshot", "Snapshot2", "Snapshot3"];

// ---------------------------------------------------------------------------
// SDK readiness
// ---------------------------------------------------------------------------
function getCatalyst({ timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    (function poll() {
      const c = typeof window !== "undefined" ? window.catalyst : undefined;
      if (c && c.auth && c.table) return resolve(c);
      if (Date.now() - started > timeoutMs) {
        return reject(new PlatformError(
          PLATFORM_ERROR_CODES.NOT_CONFIGURED,
          "Zoho Catalyst SDK did not load. Reload the page to continue.",
        ));
      }
      setTimeout(poll, 100);
    })();
  });
}

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// Catalyst SDK calls RESOLVE (do not throw) on a permission denial, returning an
// object with status >= 400. Treat those as errors.
function assertCatalystOk(response, code, message) {
  return assertCatalystResponse(response, code, message);
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
async function loadIdentity() {
  const catalyst = await getCatalyst();
  let raw;
  try {
    raw = await catalyst.auth.isUserAuthenticated();
  } catch (error) {
    throw new PlatformError(PLATFORM_ERROR_CODES.UNAUTHENTICATED, "You are not signed in to Zoho.", { cause: error });
  }
  return catalystIdentity(raw);
}

// ---------------------------------------------------------------------------
// Browser activity is explicitly a client report. The server derives actor/time
// and owns the private AuditEvents table; lifecycle events originate in the service.
// Secondary activity failure must not cause an acknowledged project save to repeat.
// ---------------------------------------------------------------------------
async function writeAuditRow(ev, { required = false } = {}) {
  try {
    const body = await callEvidenceControl("RECORD_ACTIVITY", {
      reportedAction: String(ev.action || "event").slice(0, 80), detail: String(ev.detail || "").slice(0, 4000),
      projectKey: ev.projectRef ? String(ev.projectRef) : null, requestId: ev.requestId || uuid(),
    });
    return controlRecord(body.event);
  } catch (error) {
    if (required) throw mapProviderError(error, "The activity record was not confirmed by Catalyst.");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Snapshot (de)serialization: JSON -> gzip -> base64, split across 2 columns
// ---------------------------------------------------------------------------
function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function encodeToColumns(data, columns) {
  const json = JSON.stringify(data ?? {});
  let payload;
  if (typeof CompressionStream === "function") {
    const stream = new Blob([new TextEncoder().encode(json)]).stream()
      .pipeThrough(new CompressionStream("gzip"));
    const buffer = await new Response(stream).arrayBuffer();
    payload = `gz:${bytesToBase64(new Uint8Array(buffer))}`;
  } else {
    payload = `raw:${json}`;
  }
  if (payload.length > MAX_COLUMN_CHARS * columns.length) {
    throw new PlatformError(
      PLATFORM_ERROR_CODES.VALIDATION_FAILED,
      "This record is too large to save to the cloud in this version.",
    );
  }
  const out = {};
  columns.forEach((name, index) => {
    out[name] = payload.slice(index * MAX_COLUMN_CHARS, (index + 1) * MAX_COLUMN_CHARS) || null;
  });
  return out;
}

async function decodeFromColumns(row, columns) {
  const payload = columns.map((name) => row?.[name] || "").join("");
  if (!payload) throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The saved project data is incomplete. Keep your backup and ask the project team to investigate.");
  try {
    let decoded;
    if (payload.startsWith("gz:")) {
      const bytes = base64ToBytes(payload.slice(3));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const text = await new Response(stream).text();
      decoded = JSON.parse(text);
    } else {
      decoded = JSON.parse(payload.startsWith("raw:") ? payload.slice(4) : payload);
    }
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw new Error("Invalid saved project shape");
    return decoded;
  } catch {
    throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The saved project could not be read safely. Keep your backup and ask the project team to investigate.");
  }
}

const encodeSnapshot = (record) => encodeToColumns(record, SNAPSHOT_COLUMNS);
const decodeSnapshot = (row) => decodeFromColumns(row, SNAPSHOT_COLUMNS);

// ---------------------------------------------------------------------------
// Record shaping
// ---------------------------------------------------------------------------
function buildRecord(record, meta, identity) {
  const now = meta.updatedAt || new Date().toISOString();
  return {
    ...record,
    id: String(meta.id || record.id),
    organisationId: identity.orgId,
    projectRef: record.projectRef || meta.projectRef || `VF-${String(meta.id || "").slice(-6)}`,
    name: record.name || record.project?.client || "Untitled project",
    revisionNo: Number(meta.revisionNo || record.revisionNo || 1),
    createdAt: meta.createdAt || record.createdAt || now,
    updatedAt: now,
    savedAt: now,
    archivedAt: meta.archivedAt ?? record.archivedAt ?? null,
    providerMode: "catalyst",
  };
}

async function rowToRecord(row, identity) {
  const stored = await decodeSnapshot(row);
  const revisionNo = Number(row.RevisionNo ?? stored.revisionNo ?? 1);
  if (!Number.isSafeInteger(revisionNo) || revisionNo < 1) {
    throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The saved project revision is invalid. Reload or ask the project team to investigate.");
  }
  return buildRecord(stored, {
    id: row.ROWID,
    revisionNo,
    projectRef: stored.projectRef,
    createdAt: row.CREATEDTIME || stored.createdAt,
    updatedAt: row.MODIFIEDTIME || stored.updatedAt,
    archivedAt: stored.archivedAt ?? null,
  }, identity);
}

function projectKey(record) {
  return String(record.project?.id || record.projectRef || record.id || "").slice(0, 255);
}

// ---------------------------------------------------------------------------
// Auth provider
// ---------------------------------------------------------------------------
export class CatalystAuthProvider extends AuthProvider {
  get providerName() { return "catalyst"; }

  async getSession() {
    try {
      const identity = await loadIdentity();
      return { user: { id: identity.userId, email: identity.email }, cloud: true };
    } catch {
      return null;
    }
  }

  subscribe(listener) {
    this.getSession().then((session) => listener?.(session)).catch(() => listener?.(null));
    return () => {};
  }

  async signIn() {
    if (typeof window !== "undefined") window.location.replace("/app/login.html");
    return { redirected: true };
  }

  async signOut() {
    const catalyst = await getCatalyst().catch(() => null);
    if (catalyst?.auth?.signOut) {
      try { await catalyst.auth.signOut("/app/login.html"); return { signedOut: true }; }
      catch { /* fall through */ }
    }
    if (typeof window !== "undefined") window.location.replace("/app/login.html");
    return { signedOut: true };
  }

  async getAuthorizationContext() {
    const identity = await loadIdentity();
    return {
      cloud: true,
      userId: identity.userId,
      profile: { displayName: identity.displayName, email: identity.email },
      memberships: [{
        id: `catalyst-${identity.orgId}`,
        organisationId: identity.orgId,
        organisationName: "Zoho Catalyst Organisation",
        role: identity.role,
        status: "active",
      }],
    };
  }
}

// ---------------------------------------------------------------------------
// Project repository (DataStore-backed)
// ---------------------------------------------------------------------------
export class CatalystProjectRepository extends ProjectRepository {
  async #table() {
    const catalyst = await getCatalyst();
    return catalyst.table.tableId(PROJECTS_TABLE);
  }

  async listProjects({ includeArchived = false } = {}) {
    const identity = await loadIdentity();
    const table = await this.#table();
    let rows;
    try {
      rows = await readCatalystPages(table, "Could not load projects from Zoho.");
    } catch (error) {
      throw mapProviderError(error, "Could not load projects from Zoho.");
    }
    const records = await Promise.all(rows.map((row) => rowToRecord(row, identity)));
    return records
      .filter((record) => includeArchived || !record.archivedAt)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  async loadProject({ projectId }) {
    const identity = await loadIdentity();
    const table = await this.#table();
    let row;
    try {
      const resp = await table.rowId(String(projectId)).get();
      row = catalystRow(resp, "The project response could not be confirmed by Catalyst.", projectId);
    } catch (error) {
      throw mapProviderError(error, "Could not open the project from Zoho.");
    }
    if (!row) throw new PlatformError(PLATFORM_ERROR_CODES.NOT_FOUND, "Project was not found in Zoho.");
    return rowToRecord(row, identity);
  }

  async createProject({ record }) {
    const identity = await loadIdentity();
    const table = await this.#table();
    const draft = buildRecord(record, { id: "pending", revisionNo: 1 }, identity);
    const columns = await encodeSnapshot(draft);
    try {
      const resp = await table.addRow([{
        ProjectKey: projectKey(draft),
        ProjectName: draft.name,
        RevisionNo: 1,
        ...columns,
      }]);
      const created = catalystRow(resp, "Zoho did not return the saved project.");
      const record = await rowToRecord(created, identity);
      await writeAuditRow({ action: "project_created", detail: record.name, projectRef: record.id, actorUserId: identity.userId });
      return record;
    } catch (error) {
      throw mapProviderError(error, "Could not save the project to Zoho.");
    }
  }

  async updateProject({ projectId, expectedRevisionNo, record }) {
    const identity = await loadIdentity();
    const table = await this.#table();
    const current = await this.loadProject({ projectId });
    if (Number(current.revisionNo) !== Number(expectedRevisionNo)) {
      throw new PlatformError(
        PLATFORM_ERROR_CODES.CONFLICT,
        "Project changed since it was loaded. Reload before saving.",
      );
    }
    const nextRevision = Number(current.revisionNo) + 1;
    const updated = buildRecord(record, {
      id: projectId,
      revisionNo: nextRevision,
      projectRef: current.projectRef,
      createdAt: current.createdAt,
      archivedAt: record.archivedAt ?? current.archivedAt ?? null,
    }, identity);
    const columns = await encodeSnapshot(updated);
    try {
      const response = await table.updateRow([{
        ROWID: String(projectId),
        ProjectKey: projectKey(updated),
        ProjectName: updated.name,
        RevisionNo: nextRevision,
        ...columns,
      }]);
      catalystRow(response, "Your project save was not confirmed by Catalyst.", projectId);
    } catch (error) {
      throw mapProviderError(error, "Could not save changes to Zoho.");
    }
    await writeAuditRow({
      action: updated.archivedAt ? "project_archived" : "project_updated",
      detail: updated.name,
      projectRef: String(projectId),
      actorUserId: identity.userId,
    });
    return updated;
  }

  async archiveProject({ projectId, expectedRevisionNo }) {
    const current = await this.loadProject({ projectId });
    return this.updateProject({
      projectId,
      expectedRevisionNo,
      record: { ...current, archivedAt: new Date().toISOString() },
    });
  }

  async importLegacyProject({ migration }) {
    const created = await this.createProject({ record: migration.currentRecord });
    return { ...created, migration: migration.provenance, sourceFingerprint: migration.sourceFingerprint };
  }

  async getTechnicianHome() {
    const projects = await this.listProjects();
    return {
      cloud: true,
      syncStatus: "cloud",
      projects: projects.map((record) => ({
        id: record.id,
        projectRef: record.projectRef,
        name: record.name,
        location: record.project?.location || "",
        tasks: record.project?.delivery?.tasks || [],
      })),
    };
  }

  // Immutable project versions (issued proposals) — append-only in DataStore.
  async createVersion({ projectId, envelope, lifecycle = "prepared" }) {
    const identity = await loadIdentity();
    const catalyst = await getCatalyst();
    const table = catalyst.table.tableId(VERSIONS_TABLE);
    await this.loadProject({ projectId });
    const existing = await this.listVersions({ projectId });
    const versionNo = existing.length ? existing[0].versionNo + 1 : 1;
    if (!Number.isSafeInteger(versionNo) || versionNo < 1) {
      throw new PlatformError(PLATFORM_ERROR_CODES.CONFLICT, "The existing project versions need review before another version is created.");
    }
    const issuedAt = lifecycle === "issued" ? new Date().toISOString() : null;
    const columns = await encodeToColumns(envelope?.snapshot ?? {}, VERSION_SNAPSHOT_COLUMNS);
    let created;
    try {
      const resp = await table.addRow([{
        ProjectId: String(projectId),
        VersionNo: versionNo,
        Lifecycle: String(lifecycle).slice(0, 255),
        SnapshotHash: String(envelope?.snapshotHash || "").slice(0, 255),
        IssuedAt: issuedAt || "",
        ...columns,
      }]);
      created = catalystRow(resp, "The project version was not confirmed by Catalyst.");
    } catch (error) {
      throw mapProviderError(error, "Could not create an immutable project version in Zoho.");
    }
    await writeAuditRow({
      action: lifecycle === "issued" ? "version_issued" : "version_prepared",
      detail: `Version ${versionNo} (${lifecycle})`,
      projectRef: String(projectId),
      actorUserId: identity.userId,
    });
    return {
      id: created?.ROWID,
      projectId: String(projectId),
      versionNo,
      lifecycle,
      snapshotHash: envelope?.snapshotHash || null,
      createdAt: created?.CREATEDTIME || new Date().toISOString(),
      issuedAt,
      immutable: true,
      cloud: true,
    };
  }

  async listVersions({ projectId }) {
    await loadIdentity();
    const catalyst = await getCatalyst();
    const table = catalyst.table.tableId(VERSIONS_TABLE);
    let rows;
    try {
      rows = await readCatalystPages(table, "Could not load version history from Zoho.");
    } catch (error) {
      throw mapProviderError(error, "Could not load version history from Zoho.");
    }
    return rows
      .filter((r) => String(r.ProjectId) === String(projectId))
      .map((r) => {
        const versionNo = Number(r.VersionNo);
        if (!Number.isSafeInteger(versionNo) || versionNo < 1) {
          throw new PlatformError(PLATFORM_ERROR_CODES.CONFLICT, "The existing project version numbers need review.");
        }
        return {
          id: r.ROWID,
          projectId: r.ProjectId,
          versionNo,
          lifecycle: r.Lifecycle,
          snapshotHash: r.SnapshotHash,
          createdAt: r.CREATEDTIME,
          issuedAt: r.IssuedAt || null,
          immutable: true,
        };
      })
      .sort((a, b) => b.versionNo - a.versionNo);
  }

  get sharingSupport() { return { available: false, message: "Invitation-based project sharing is not enabled in this Catalyst build. The client and financier workspaces are not ready for external use." }; }
  async listSharedVersions() { return []; }
  async createShare() {
    throw new PlatformError(PLATFORM_ERROR_CODES.NOT_CONFIGURED, "Cloud project sharing is not available yet in the Zoho build.");
  }
  async revokeShare() {
    throw new PlatformError(PLATFORM_ERROR_CODES.NOT_CONFIGURED, "Cloud project sharing is not available yet in the Zoho build.");
  }
}

// ---------------------------------------------------------------------------
// Audit repository. Server-mediated records; no browser DataStore write access.
// ---------------------------------------------------------------------------
export class CatalystAuditRepository extends AuditRepository {
  async listEvents({ projectRef = null, projectId = null } = {}) {
    await loadIdentity();
    const wanted = projectRef || projectId;
    const rows = await readControlPages("LIST_ACTIVITY", { projectKey: wanted ? String(wanted) : null }, "events");
    return rows
      .map((r) => ({
        id: r.ROWID,
        action: r.Action,
        type: r.Action,
        reason: r.Detail,
        detail: r.Detail,
        projectRef: r.ProjectRef,
        actor_user_id: r.ActorUserId,
        occurred_at: r.OccurredAt || r.CREATEDTIME,
        created_at: r.CREATEDTIME || r.OccurredAt,
      }))
      .filter((event) => !wanted || String(event.projectRef) === String(wanted))
      .sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)));
  }

  async recordEvent(event = {}) {
    const action = event.action || event.type || "event";
    const detail = event.reason || event.detail || "";
    const projectRef = event.projectRef || event.projectId || null;
    await loadIdentity();
    const recorded = await writeAuditRow({ action, detail, projectRef, requestId: event.requestId }, { required: true });
    return {
      id: recorded.ROWID,
      action: recorded.Action,
      type: recorded.Action,
      reason: recorded.Detail,
      detail: recorded.Detail,
      projectRef: recorded.ProjectRef,
      actor_user_id: recorded.ActorUserId,
      occurred_at: recorded.OccurredAt,
      created_at: recorded.CREATEDTIME || recorded.OccurredAt,
    };
  }
}

// ---------------------------------------------------------------------------
// Evidence repository — binaries in Catalyst STRATUS, metadata in DataStore.
// (Catalyst File Store is deprecated; see docs/CATALYST_MODULAR_JS_SDK_MIGRATION.md.)
// Browser does upload (putObject) + download (getObject->Blob). Per-user isolation
// is enforced by a Stratus X_ZUID bucket rule on the <ZUID>/... path prefix.
// Privileged lifecycle (verify/lock, controlled delete, version details) is routed
// to the voltflow-evidence-control serverless function — NEVER done from the browser,
// so DRAFT/VERIFIED enforcement cannot be bypassed by client logic.
// item.id surfaced to the UI is the DataStore ROWID.
// ---------------------------------------------------------------------------
const EVIDENCE_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"];
const MAX_EVIDENCE_BYTES = 25 * 1024 * 1024; // 25 MB, matches the existing photo cap

function sanitizeEvidenceFileName(name) {
  // Stratus object keys cannot contain " < > # \ | or spaces.
  const base = String(name || "evidence").split(/[\\/]/).pop() || "evidence";
  const cleaned = base.replace(/["<>#\\|\s]+/g, "_").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "evidence.bin";
}

function buildEvidenceObjectKey({ stage = "draft", zuid, projectKey, evidenceKey, fileName }) {
  // DRAFT and VERIFIED live under separate prefixes so the bucket rule can grant
  // end users Get+Put on draft/ but Get-ONLY on verified/ (no overwrite of a
  // verified object even with versioning on).
  return `${stage}/${zuid}/projects/${projectKey}/evidence/${evidenceKey}/${sanitizeEvidenceFileName(fileName)}`;
}

function validateEvidenceFile({ mimeType, sizeBytes }) {
  const errors = [];
  if (!EVIDENCE_MIME_TYPES.includes(String(mimeType || "").toLowerCase())) errors.push({ code: "INVALID_MIME" });
  const size = Number(sizeBytes);
  if (!Number.isFinite(size) || size <= 0) errors.push({ code: "INVALID_SIZE" });
  if (size > MAX_EVIDENCE_BYTES) errors.push({ code: "FILE_TOO_LARGE" });
  return errors;
}

export class CatalystEvidenceRepository extends EvidenceRepository {
  constructor() {
    super();
    this.pending = new Map(); // evidenceId -> { input, objectKey, uploaded }
  }

  bucket() {
    const stratus = window.catalyst?.stratus;
    if (!stratus || typeof stratus.bucket !== "function") {
      throw new PlatformError(PLATFORM_ERROR_CODES.NOT_CONFIGURED, "Evidence storage (Stratus) is not available.");
    }
    return stratus.bucket(EVIDENCE_BUCKET);
  }

  async callControl(action, payload = {}) {
    return callEvidenceControl(action, payload);
  }

  async getRow(evidenceId) {
    const body = await this.callControl("GET_EVIDENCE", { evidenceId: String(evidenceId) });
    return controlRecord(body.evidence, evidenceId);
  }

  mapRow(r) {
    controlRecord(r);
    if (!r.ObjectKey || !r.ObjectVersionId || r.BucketName !== EVIDENCE_BUCKET || r.StorageProvider !== "STRATUS") {
      throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The evidence storage record is incomplete. Ask the project team to investigate.");
    }
    const status = String(r.Status || "DRAFT").toUpperCase();
    // DB uses DRAFT/VERIFIED; the UI's review controls key off "submitted"/"verified".
    const reviewStatus = status === "VERIFIED" ? "verified" : status === "REJECTED" ? "rejected" : "submitted";
    return {
      id: r.ROWID,
      evidenceKey: r.EvidenceKey,
      title: r.FileName,
      photoType: r.EvidenceType,
      kind: "site_photo",
      mimeType: r.MimeType,
      sizeBytes: Number(r.FileSize || 0),
      status,
      reviewStatus,
      caption: r.Notes || null,
      checksumSha256: r.Sha256 || null,
      serverReceivedAt: r.UploadedAt || r.CREATEDTIME || null,
      storageProvider: r.StorageProvider || EVIDENCE_PROVIDER,
      bucketName: r.BucketName || EVIDENCE_BUCKET,
      objectKey: r.ObjectKey || null,
      objectVersionId: r.ObjectVersionId || null,
      uploaderUserId: r.UploadedBy,
      revisionNo: Number(r.RevisionNo || 1),
    };
  }

  async listEvidence({ projectId } = {}) {
    if (!projectId) return [];
    const rows = await readControlPages("LIST_EVIDENCE", { projectKey: String(projectId) }, "evidence");
    return rows
      .filter((r) => !projectId || String(r.ProjectKey) === String(projectId))
      .map((r) => this.mapRow(r))
      .sort((a, b) => String(b.serverReceivedAt).localeCompare(String(a.serverReceivedAt)));
  }

  async prepareUpload(input = {}) {
    const identity = await loadIdentity();
    const errors = validateEvidenceFile({ mimeType: input.mimeType, sizeBytes: input.sizeBytes });
    if (errors.length > 0) {
      throw new PlatformError(
        PLATFORM_ERROR_CODES.VALIDATION_FAILED,
        `Evidence file is invalid: ${errors.map((e) => e.code).join(", ")}.`,
        { details: { errors } },
      );
    }
    if (!input.projectId) {
      throw new PlatformError(PLATFORM_ERROR_CODES.VALIDATION_FAILED, "A project is required for evidence upload.");
    }
    // Keep the same logical upload when registration loses its acknowledgement.
    // This context is in memory; a page reload is a separate recovery case.
    const fingerprint = JSON.stringify([identity.zuid, String(input.projectId), input.checksumSha256, input.filename || input.title, input.sizeBytes, input.photoType, input.caption]);
    const existing = [...this.pending.entries()].find(([, pending]) => pending.fingerprint === fingerprint);
    if (existing) {
      const [evidenceId, pending] = existing;
      return { evidenceId, storagePath: evidenceId, signedToken: evidenceId, objectKey: pending.objectKey, uploadDisabled: false, publicUrl: null };
    }
    const evidenceId = input.evidenceId || `EV-${uuid()}`;
    const objectKey = buildEvidenceObjectKey({
      zuid: identity.zuid,
      projectKey: String(input.projectId),
      evidenceKey: evidenceId,
      fileName: input.filename || input.title || "evidence",
    });
    this.pending.set(evidenceId, { input, objectKey, uploaded: false, ownerZuid: identity.zuid, fingerprint });
    return { evidenceId, storagePath: evidenceId, signedToken: evidenceId, objectKey, uploadDisabled: false, publicUrl: null };
  }

  async uploadPreparedFile({ storagePath, signedToken, file, onProgress } = {}) {
    const evidenceId = storagePath || signedToken;
    const pending = evidenceId && this.pending.get(evidenceId);
    if (!pending) {
      throw new PlatformError(PLATFORM_ERROR_CODES.NOT_FOUND, "Upload was not prepared or has expired. Retry the upload.");
    }
    if (!file) {
      throw new PlatformError(PLATFORM_ERROR_CODES.VALIDATION_FAILED, "An evidence file is required.");
    }
    if ((await loadIdentity()).zuid !== pending.ownerZuid) throw new PlatformError(PLATFORM_ERROR_CODES.FORBIDDEN, "The account changed. Prepare this upload again.");
    if (pending.uploaded) return { uploaded: true, objectKey: pending.objectKey, publicUrl: null };
    await getCatalyst();
    try { onProgress?.(10); } catch { /* ignore */ }
    try {
      // overwrite:false — never silently replace an existing object for this key.
      const resp = assertCatalystOk(
        await this.bucket().putObject(pending.objectKey, file, {
          overwrite: false,
          type: pending.input?.mimeType || file.type || "application/octet-stream",
        }).start(),
        PLATFORM_ERROR_CODES.INTERNAL_ERROR,
        "Could not upload the evidence file to Stratus.",
      );
      if (resp?.content === false) {
        throw new PlatformError(PLATFORM_ERROR_CODES.CONFLICT, "Upload was rejected (object already exists).");
      }
    } catch (error) {
      throw mapProviderError(error, "Could not upload the evidence file to Stratus.");
    }
    pending.uploaded = true;
    try { onProgress?.(90); } catch { /* ignore */ }
    return { uploaded: true, objectKey: pending.objectKey, publicUrl: null };
  }

  async completeUpload({ evidenceId, checksumSha256, sizeBytes } = {}) {
    const pending = evidenceId && this.pending.get(evidenceId);
    if (!pending) {
      throw new PlatformError(PLATFORM_ERROR_CODES.NOT_FOUND, "Upload context was lost. Retry the upload.");
    }
    if (!pending.uploaded) {
      throw new PlatformError(PLATFORM_ERROR_CODES.CONFLICT, "The evidence binary was not uploaded. Retry the upload.");
    }
    const input = pending.input || {};
    if ((await loadIdentity()).zuid !== pending.ownerZuid) throw new PlatformError(PLATFORM_ERROR_CODES.FORBIDDEN, "The account changed. Prepare this upload again.");
    // The server function re-derives the caller, verifies the object exists under
    // draft/<callerZUID>/..., FORCES the trusted fields (UploadedBy, Status=DRAFT,
    // StorageProvider, BucketName, RevisionNo), writes private metadata only after
    // checking project ownership, and returns the confirmed record. On an ambiguous
    // response the same context remains available for a safe registration retry.
    const body = await this.callControl("FINALIZE_UPLOAD", {
        evidenceKey: evidenceId,
        projectKey: String(input.projectId || ""),
        objectKey: pending.objectKey,
        evidenceType: input.photoType || "OTHER",
        fileName: input.filename || input.title || "evidence",
        mimeType: input.mimeType || "application/octet-stream",
        sizeBytes: Number(sizeBytes || input.sizeBytes || 0),
        sha256: checksumSha256 || input.checksumSha256 || "",
        caption: input.caption || "",
      });
    const result = this.mapRow(body.evidence);
    this.pending.delete(evidenceId);
    return result;
  }

  // Verified/locked transition — privileged, server-enforced.
  async reviewEvidence({ evidenceId, status } = {}) {
    if (status === "verified") {
      const body = await this.callControl("VERIFY_EVIDENCE", { evidenceId });
      return this.mapRow(controlRecord(body.evidence, evidenceId));
    }
    if (status === "rejected") {
      const body = await this.callControl("REJECT_EVIDENCE", { evidenceId });
      return this.mapRow(controlRecord(body.evidence, evidenceId));
    }
    throw new PlatformError(PLATFORM_ERROR_CODES.VALIDATION_FAILED, "Evidence review must be verified or rejected.");
  }

  async createDownloadUrl({ evidenceId } = {}) {
    // NOTE: evidence_downloaded is intentionally NOT audited here — this runs during
    // render to build image thumbnails, and audit must never run during render.
    await loadIdentity();
    const row = await this.getRow(evidenceId);
    if (!row.ObjectKey) return { signedUrl: null, publicUrl: null };
    try {
      const resp = assertCatalystOk(
        await this.bucket().getObject(row.ObjectKey, { versionId: row.ObjectVersionId }).start(),
        PLATFORM_ERROR_CODES.INTERNAL_ERROR,
        "Could not download the evidence object.",
      );
      const blob = resp?.content;
      if (!blob || typeof URL === "undefined" || !URL.createObjectURL) return { signedUrl: null, publicUrl: null };
      // Local, revocable blob URL for this session only — never a public object URL.
      return { signedUrl: URL.createObjectURL(blob), publicUrl: null, blob };
    } catch (error) {
      throw mapProviderError(error, "Could not download the evidence object.");
    }
  }

  // Deletion is lifecycle-gated and server-enforced; never a browser deleteObject.
  async deleteEvidence({ evidenceId, reason } = {}) {
    const body = await this.callControl("DELETE_DRAFT", { evidenceId, reason: reason || "removed" });
    controlRecord(body.evidence, evidenceId);
    if (body.deleted !== true || body.evidence.Status !== "DELETED") throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "Evidence removal was not confirmed.");
    return { deleted: true, evidenceId, publicUrl: null };
  }
}

// ---------------------------------------------------------------------------
// Platform factory
// ---------------------------------------------------------------------------
export function createCatalystPlatform(options = {}) {
  return assertPlatform({
    mode: "catalyst",
    cloudEnabled: true,
    authRequired: true,
    auth: new CatalystAuthProvider(),
    projects: new CatalystProjectRepository(),
    audit: new CatalystAuditRepository(),
    evidence: new CatalystEvidenceRepository(),
    reviews: new UnavailableCloudReviewRepository(),
    quotes: new UnavailableCloudQuoteRepository(),
  });
}

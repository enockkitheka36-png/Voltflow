"use strict";
const catalystSDK = require("zcatalyst-sdk-node");
const { Stratus } = require("@zcatalyst/stratus");
const { createEvidenceService, ServiceError } = require("./service.cjs");
const { createRepository } = require("./repository.cjs");
const BUCKET = process.env.VOLTFLOW_EVIDENCE_BUCKET || "voltflow-evidence-941921258";

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const send = (status, body) => { res.status(status); res.send(JSON.stringify(body)); };
  if (req.method !== "POST") return send(405, { status: "DENIED", message: "Method not allowed." });
  const contentType = String(req.headers?.["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return send(415, { status: "DENIED", message: "Use a JSON request." });
  const origin = req.headers?.origin;
  const allowedOrigin = process.env.VOLTFLOW_ALLOWED_ORIGIN || "https://project-rainfall-941921258.development.catalystserverless.com";
  if (origin && origin !== allowedOrigin) return send(403, { status: "DENIED", message: "Request origin is not allowed." });
  let caller;
  try { caller = await catalystSDK.initialize(req).userManagement().getCurrentUser(); }
  catch { return send(401, { status: "DENIED", message: "Sign in to continue." }); }
  if (!caller) return send(401, { status: "DENIED", message: "Sign in to continue." });
  if (process.env.VOLTFLOW_EVIDENCE_PROTOCOL !== "2") return send(503, { status: "ERROR", message: "Evidence maintenance is in progress. Retry later." });
  let body;
  try {
    const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    if (typeof raw !== "string" || Buffer.byteLength(raw) > 24000) throw new Error("body");
    body = JSON.parse(raw);
  } catch { return send(400, { status: "DENIED", message: "Invalid request." }); }
  try {
    // Metadata is private to this service. Both application roles must have all
    // direct Evidence/AuditEvents table permissions disabled before protocol 2 is enabled.
    const adminApp = catalystSDK.initialize(req, { scope: "admin" });
    const storage = new Stratus(adminApp).bucket(BUCKET);
    const service = createEvidenceService({
      repo: createRepository(adminApp), bucketName: BUCKET,
      bucket: {
        details: (key, versionId) => storage.object(key).getDetails(versionId),
        read: (key, versionId) => storage.getObject(key, { versionId }),
        write: (key, bytes, type) => storage.putObject(key, bytes, { overwrite: "false", contentType: type, contentLength: String(bytes.length) }),
      },
    });
    return send(200, { ...(await service(caller, body)), protocol: 2 });
  } catch (error) {
    const status = error instanceof ServiceError ? error.status : 503;
    return send(status, { status: status < 500 ? "DENIED" : "ERROR", message: error instanceof ServiceError ? error.message : "The evidence operation was not confirmed. Retry or contact the project team." });
  }
};

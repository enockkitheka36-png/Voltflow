import { PlatformError, PLATFORM_ERROR_CODES } from "./errors.js";

export const EVIDENCE_CONTROL_FN = "/server/voltflow-evidence-control/execute";

export async function callEvidenceControl(action, payload = {}) {
  let response;
  try {
    response = await fetch(EVIDENCE_CONTROL_FN, {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, action }),
    });
  } catch (cause) {
    throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The evidence service could not be reached. Retry the same operation.", { cause });
  }
  let body;
  try { body = await response.json(); } catch { /* Non-JSON is never an acknowledgement. */ }
  if (!response.ok || body?.status !== "OK" || body?.protocol !== 2) {
    const code = response.status === 401 ? PLATFORM_ERROR_CODES.UNAUTHENTICATED
      : response.status === 403 ? PLATFORM_ERROR_CODES.FORBIDDEN
        : response.status === 404 ? PLATFORM_ERROR_CODES.NOT_FOUND
          : response.status === 409 ? PLATFORM_ERROR_CODES.CONFLICT : PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE;
    throw new PlatformError(code, body?.message || "The evidence operation was not confirmed. Retry or contact the project team.", { details: { status: response.status } });
  }
  return body;
}

export function controlRecord(row, expectedId = null) {
  if (!row || typeof row !== "object" || Array.isArray(row) || !/^[1-9][0-9]{0,24}$/.test(String(row.ROWID || ""))
    || (expectedId != null && String(row.ROWID) !== String(expectedId))) {
    throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The saved evidence or activity record could not be confirmed.");
  }
  return row;
}

export async function readControlPages(action, payload, field) {
  const rows = []; const seen = new Set(); let cursor = null;
  do {
    const body = await callEvidenceControl(action, { ...payload, cursor });
    if (!Array.isArray(body[field]) || body.nextCursor === undefined) throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The evidence or activity listing is incomplete.");
    rows.push(...body[field].map(row => controlRecord(row)));
    cursor = body.nextCursor;
    if (cursor !== null) {
      if (typeof cursor !== "string" || !/^[1-9][0-9]{0,24}$/.test(cursor) || seen.has(cursor) || seen.size >= 1000) throw new PlatformError(PLATFORM_ERROR_CODES.STORAGE_UNAVAILABLE, "The evidence or activity listing could not finish safely.");
      seen.add(cursor);
    }
  } while (cursor !== null);
  return rows;
}

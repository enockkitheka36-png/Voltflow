"use strict";
const { ServiceError } = require("./service.cjs");
function id(value) {
  const text = String(value || "");
  if (!/^[1-9][0-9]{0,24}$/.test(text)) throw new ServiceError(400, "Invalid record identifier.");
  return text;
}
function literal(value) {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new ServiceError(400, "Invalid record value.");
    return String(value);
  }
  // Values used in conditional writes are generated identifiers, statuses, paths
  // and ISO timestamps. Reject quote/control characters rather than guessing SQL escaping.
  if (typeof value !== "string" || /['"\x00-\x1f\\]/.test(value)) throw new ServiceError(400, "Invalid record value.");
  return `'${value}'`;
}
function createRepository(adminApp) {
  async function query(table, sql) {
    const result = await adminApp.zcql().executeZCQLQuery(sql);
    if (!Array.isArray(result) || result.some(item => !item?.[table] || typeof item[table] !== "object")) throw new ServiceError(503, "The database response could not be confirmed.");
    return result.map(item => item[table]);
  }
  async function one(table, where) {
    const rows = await query(table, `SELECT * FROM ${table} WHERE ${where} LIMIT 2`);
    if (rows.length > 1) throw new ServiceError(409, "Duplicate record keys need operator review.");
    return rows[0] || null;
  }
  async function page(table, where, cursor) {
    const rows = await query(table, `SELECT * FROM ${table} WHERE ${where}${cursor ? ` AND ROWID > ${id(cursor)}` : ""} ORDER BY ROWID ASC LIMIT 201`);
    const selected = rows.slice(0, 200);
    return { rows: selected, nextCursor: rows.length > 200 ? id(selected.at(-1).ROWID) : null };
  }
  return {
    async assertSchema() {
      const requirements = {
        Evidence: { ObjectKey: "text", StorageProvider: "varchar", BucketName: "varchar", ObjectVersionId: "varchar", VerifiedBy: "varchar", VerifiedAt: "varchar", EvidenceKey: "varchar", RegistrationKey: "varchar" },
        AuditEvents: { EventKey: "varchar" },
      };
      for (const [table, fields] of Object.entries(requirements)) {
        const columns = await adminApp.datastore().table(table).getAllColumns();
        if (!Array.isArray(columns)) throw new ServiceError(503, "Evidence schema is not ready.");
        for (const [name, type] of Object.entries(fields)) {
          const column = columns.find(item => item.column_name === name);
          if (!column || String(column.data_type).toLowerCase() !== type || (["RegistrationKey", "EventKey"].includes(name) && column.is_unique !== true)) throw new ServiceError(503, "Evidence schema and unique retry keys must be configured before use.");
        }
      }
    },
    project: rowId => one("Projects", `ROWID = ${id(rowId)}`),
    evidence: rowId => one("Evidence", `ROWID = ${id(rowId)}`),
    evidenceByKey: key => one("Evidence", `RegistrationKey = ${literal(key)}`),
    auditByKey: key => one("AuditEvents", `EventKey = ${literal(key)}`),
    insertEvidence: fields => adminApp.datastore().table("Evidence").insertRow(fields),
    insertAudit: fields => adminApp.datastore().table("AuditEvents").insertRow(fields),
    async transition(rowId, expected, fields) {
      const allowed = new Set(["Status", "ObjectKey", "ObjectVersionId", "VerifiedBy", "VerifiedAt", "RevisionNo"]);
      if (Object.keys(fields).some(name => !allowed.has(name))) throw new ServiceError(400, "Invalid lifecycle update.");
      const values = Object.entries(fields).map(([name, value]) => `${name} = ${literal(value)}`).join(", ");
      await adminApp.zcql().executeZCQLQuery(`UPDATE Evidence SET ${values} WHERE ROWID = ${id(rowId)} AND Status = ${literal(expected)}`);
    },
    listEvidence: (zuid, projectId, cursor) => page("Evidence", `UploadedBy = ${literal(zuid)} AND ProjectKey = ${literal(projectId)}`, cursor),
    listAudit: (userId, projectId, cursor) => page("AuditEvents", `ActorUserId = ${literal(userId)}${projectId ? ` AND ProjectRef = ${literal(projectId)}` : ""}`, cursor),
  };
}
module.exports = { createRepository, literal };

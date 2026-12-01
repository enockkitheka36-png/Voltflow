# Voltflow Evidence control — protocol 2 candidate

This Advanced I/O function owns the private Evidence metadata and AuditEvents tables. It is a Development candidate, not proof of a hosted migration or a Production release.

- `index.js` loads the HTTP handler.
- `handler.cjs` handles method/origin/content-type checks, Catalyst request identity, the maintenance gate and SDK integration.
- `service.cjs` enforces project/file ownership, exact allowed roles, byte/hash/version validation, conditional lifecycle transitions and retry-safe event recording.
- `repository.cjs` contains the admin-scoped DataStore/ZCQL boundary, schema checks, pagination and conditional writes.

## Required configuration

Use Node 22: the locked modular Stratus dependencies require Node >=22. `catalyst-config.json` deliberately omits `VOLTFLOW_EVIDENCE_PROTOCOL`. Requests stay unavailable until schema and permissions have been verified and that variable is set to `2`.

Keep `VOLTFLOW_EVIDENCE_BUCKET=voltflow-evidence-941921258` and `VOLTFLOW_ALLOWED_ORIGIN=https://project-rainfall-941921258.development.catalystserverless.com` in Development. Keep the Catalyst function rule authentication **required** and methods **POST only**. All JSON responses use no-store caching.

For both application roles, disable **all direct table permissions** on Evidence and AuditEvents. The service derives identity from the authenticated request and project ownership from the system CREATORID. It does not impersonate a caller by writing CREATORID. An application administrator has no cross-owner bypass. Technician verification is denied; engineering/manager review is distinct from professional engineering certification.

Evidence needs ObjectKey (Text), StorageProvider, BucketName, ObjectVersionId, VerifiedBy and VerifiedAt (Var Char). Add RegistrationKey as a unique Var Char (255); the server derives it from EvidenceKey and uses it for retry lookup. Catalyst cannot change an existing column's unique constraint, so preserve the original EvidenceKey column. AuditEvents needs a unique Var Char EventKey (64). Legacy FileStoreId data is not silently converted.

## Operations

`FINALIZE_UPLOAD`, `GET_EVIDENCE`, `LIST_EVIDENCE`, `VERIFY_EVIDENCE`, `REJECT_EVIDENCE`, `DELETE_DRAFT`, `GET_VERSION_DETAILS`, `LIST_ACTIVITY`, `RECORD_ACTIVITY`.

Protected reads and writes use the same request/caller checks. List APIs return at most 200 records plus a numeric cursor per request. The browser does not directly read or write the private metadata tables.

Finalisation reads the actual stored version, checks bytes/type/size/checksum, and records a DRAFT with server-derived metadata. Verification hashes the pinned draft, uploads those bytes to an operation-specific verified key and confirms the stored destination before committing VERIFIED. `headObject()` is an existence boolean in this SDK; size/version details come from `object(key).getDetails(versionId)`.

Conditional status claims prevent stale workers from committing over a later operation. An interrupted verification lease can be retried after ten minutes. Unique RegistrationKey/EventKey constraints are checked before the service runs. Missing acknowledgements and audit outages are errors; confirmed rows support safe retries.

`DELETE_DRAFT` removes a draft from the project view using a DELETED tombstone. It preserves activity and retains binaries for separate reviewed cleanup. It never deletes verified evidence. Browser-generated activity is recorded as `client_activity` with the real caller/time; old rows without a service EventKey are labelled `legacy_activity` when listed.

## Verification and limits

From the app root, run `npm run test:catalyst-evidence` for synthetic service/client failure, ownership and concurrency checks. SDK integration and the Node 22 runtime must also be checked. See [the Development repair record](../../docs/evidence-development-repair-2026-10-31.md) for the migration, rollout and live A/B/signed-out acceptance requirements.

Local tests do not prove Catalyst's deployed isolation, conditional-write semantics, ordinary-user sessions, crash recovery, independent audit durability or backup/restore. A browser reload before finalisation loses its in-memory pending context. Unreferenced binary candidates are retained for operator cleanup. Developer/privileged access remains a trust boundary. External client/financier sharing is not enabled here.

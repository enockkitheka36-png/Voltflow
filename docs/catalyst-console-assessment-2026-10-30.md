# Catalyst Development console assessment — 30 October 2026

## Outcome

Browser access is restored. Zoho Accounts displayed `enockkitheka36@gmail.com`, and the same Enock Chrome window subsequently opened Project-Rainfall Development and its Security Rules page successfully.

The console review found an Evidence schema mismatch and a conflict between ordinary-user Evidence permissions and the reviewed lifecycle function. These findings prevent treating the earlier configuration report as a complete pass. Production remains on hold under the existing release gate.

This was a read-only review of hosted configuration. No hosted settings, records, invitations, code or deployments were changed. Search text, tab selection and scrolling were the only UI changes. No customer record or file was created, and no runtime security or upload proof was performed.

## Reviewed environment

- Organisation: `941921258`.
- Project: `131106000000014024`, Project-Rainfall.
- Environment: Development, as shown in the console URL.
- Function: `voltflow-evidence-control`, ID `131106000000033001`, Advanced I/O, Node 18.
- Bucket: `voltflow-evidence-941921258`.

The observation establishes current console access. It does not establish the underlying cause of the earlier denial or prove that every browser surface has the same signed-in session.

## Configuration observed in the live console

| Check | Observation | Evidence boundary |
| --- | --- | --- |
| Function security rules | The loaded `advancedio` rule for `voltflow-evidence-control` shows the `.*` path, methods `["POST"]` and authentication `required` | Read the existing editor; did not press Save or perform a runtime denial probe |
| Function environment | Development has `VOLTFLOW_EVIDENCE_BUCKET=voltflow-evidence-941921258` | Expanded the existing Environment Variables panel |
| Bucket versioning | Enabled | General Settings panel |
| Bucket data encryption | Enabled | General Settings panel |
| Bucket CORS | HEAD, GET and PUT for `https://project-rainfall-941921258.development.catalystserverless.com` | Saved CORS table; no wildcard origin was displayed |
| Draft policy | Authenticated users may GetObject and PutObject on `voltflow-evidence-941921258::/draft/${var:X_ZUID}/*` | Read configured policy, including the first rule |
| Verified policy | Authenticated users may GetObject on `voltflow-evidence-941921258::/verified/${var:X_ZUID}/*` | Read the second rule through the closing policy/version lines; no anonymous allow or verified PutObject rule was displayed |
| Object state | The Objects tab displayed its upload/create-path empty state | No object was uploaded or downloaded; this is not a functional upload test |
| Test User A | `wheelsforclimate@gmail.com`: App User, Confirm Yes, Status enabled | Console user row; no sign-in as this user |
| Test User B | `kariukinjoroge670@gmail.com`: App User, Confirm Yes, Status enabled | Console user row; no sign-in as this user |

PII/ePHI was displayed as Disabled in the bucket panel. This observation is recorded without changing it or making a compliance claim.

## Finding 1: required Evidence columns are absent

The live Evidence table is `131106000000023012`. Its inspected schema contains these 17 columns:

`ROWID`, `CREATORID`, `CREATEDTIME`, `MODIFIEDTIME`, `EvidenceKey`, `ProjectKey`, `EvidenceType`, `FileStoreId`, `MimeType`, `FileName`, `Sha256`, `UploadedBy`, `UploadedAt`, `Status`, `FileSize`, `RevisionNo`, `Notes`.

These intended Stratus/verification fields were absent from the inspected schema:

- `ObjectKey`
- `StorageProvider`
- `BucketName`
- `ObjectVersionId`
- `VerifiedBy`
- `VerifiedAt`

Searching the Evidence column names for `ObjectKey` and submitting the search displayed **No Rows found !**. The unfiltered schema was also inspected through its final Notes row.

This contradicts the earlier user-supplied report that the schema was already configured. The current console observation takes precedence for the current environment.

The reviewed local function selects `ObjectKey` and `BucketName`, inserts the four Stratus metadata fields, and writes `VerifiedBy`/`VerifiedAt` during verification. See `catalyst-functions/voltflow-evidence-control/index.js` around lines 68, 132 and 187. The client also reads those fields in `src/platform/catalystAdapter.js`.

Repair preparation must preserve the existing table and legacy FileStoreId column. The accepted requirement is ObjectKey as Text. The function README specifies Var Char for VerifiedBy and VerifiedAt; confirm all column types/lengths against the reviewed function and timestamp representation before applying an additive migration. No migration was applied in this review.

## Finding 2: ordinary-user Evidence writes conflict with the reviewed function

All four tables shown in the console use **User scope for both listed roles**. The displayed table permissions are:

| Table | App Administrator | App User |
| --- | --- | --- |
| Evidence | Select, Update, Insert, Delete | Select only |
| Projects | Select, Update, Insert, Delete | Select, Update, Insert |
| ProjectVersions | Select, Insert | Select, Insert |
| AuditEvents | Select, Update, Insert, Delete | Select, Insert |

The reviewed evidence function creates a user-scoped SDK application (`index.js:98`) and uses that application for Evidence inserts (`index.js:142`) and updates (`index.js:187`, `index.js:212`). The live App User permissions disable those operations. This is a configuration/source contract conflict; an ordinary-user runtime reproduction has not yet been performed, and the deployed function source was not downloaded or hash-compared in this review.

Resolve the lifecycle authorisation and ownership design before changing permissions. Simply allowing unrestricted direct user updates or deletes would conflict with verified-evidence immutability. The repair must retain explicit caller/project/path checks, authoritative lifecycle fields and isolation between users. An administrator-only test would not settle this finding.

## Finding 3: audit permissions do not establish immutable audit history

ProjectVersions has Update and Delete disabled for both listed roles. AuditEvents allows both operations for App Administrator. Ordinary App Users can insert audit events directly.

Therefore these console settings do not support a tamper-proof or independently trusted audit claim. Server-derived actor/event data, supported append-only controls and ordinary/admin denial evidence remain required for that claim. Row scope alone does not prove event authenticity, version correctness or cross-user isolation.

## Release disposition and next work

1. Reconcile the additive Evidence schema requirements and the trusted lifecycle write/ownership contract.
2. Implement and review the required server persistence and approved-version sharing boundaries; the local unavailable repositories remain deliberate placeholders for unavailable services.
3. Build and test one identified candidate, refresh time-sensitive dependency evidence, and preserve rollback material before any new Development release.
4. Run live tests on that exact Development candidate with Test User A, Test User B and a signed-out session: save/open/recovery, metadata registration, upload/verification, cross-user denial, immutable verified evidence and trusted finalisation/audit.
5. Complete the independent engineering, representative bill/equipment, target-device and operational checks appropriate to the intended release scope.

The 29 October local results remain historical results for their recorded source fingerprint. No regression suite, dependency audit, deployment integrity comparison or engineering review was rerun by this console assessment. Console access restoration and configuration observations grant no pilot or Production approval.

Related records: [initial assessment](pre-deployment-assessment-2026-10-29.md), [local remediation](predeployment-remediation-2026-10-29.md), [Catalyst release gate](CATALYST_RELEASE_GATE.md).

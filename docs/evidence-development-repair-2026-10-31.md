# Evidence service repair — 31 October 2026

## Current scope

This is a locally implemented candidate for Project-Rainfall Development, organisation `941921258`, project `131106000000014024`. It is not Production approval. Hosted schema, permissions and function state must be observed again before applying the release.

The browser retry today displayed Access Denied. A direct Zoho sign-in was requested while independent code and test work continued. No successful hosted migration or live A/B proof may be inferred from the local results.

## Implemented design

- Evidence and AuditEvents become private service-owned metadata. Application roles have no direct table permissions. The existing Projects and ProjectVersions scopes are preserved.
- The service authenticates the current caller, accepts explicit supported role names, checks the Projects system CREATORID against the caller's application user ID, and checks each Evidence UploadedBy against the caller's ZUID. Application administrator status does not bypass project ownership.
- Metadata reads, listings, finalisation, verification, rejection, draft removal and activity records use authenticated POST requests to the existing evidence function. No external client/financier sharing is enabled by this candidate.
- Finalisation validates the actual stored file bytes, type signature, size and SHA-256, and stores the exact object version. Client-supplied owner, provider, bucket, status and verifier fields are not accepted as authoritative.
- The installed modular Stratus SDK defines headObject as an existence boolean. The old handler incorrectly expected size/version metadata from it. The candidate uses object(key).getDetails(versionId), pins version IDs and verifies the destination bytes.
- The installed modular SDK packages declare Node >=22. The live console previously showed Node 18. The candidate therefore declares node22 and locks the existing reviewed SDK package versions; confirm the actual runtime after deployment. Catalyst lists Node 22 as supported in its [function stack documentation](https://docs.catalyst.zoho.com/en/serverless/help/functions/stack/).
- Verification uses a conditional status claim and an operation-specific destination. It uploads the bytes that were hashed, rather than copying a mutable latest draft. Conditional writes and retry handling have synthetic tests; actual Catalyst concurrency semantics still need live proof.
- Evidence.RegistrationKey and AuditEvents.EventKey must be unique before the service will operate. RegistrationKey is derived by the server from EvidenceKey. Catalyst cannot edit an existing column's uniqueness constraint; this additive field preserves the original EvidenceKey. A lost registration/commit acknowledgement is resolved from durable records. The browser retains its prepared context for an in-memory retry and never fabricates a missing acknowledgement.
- Removed drafts retain a DELETED metadata tombstone and their activity history. This is removal from the project view, not a claim that every binary version was physically erased.
- Server-confirmed evidence events are distinct from labelled client activity reports. Browser notes cannot choose the actor, timestamp or authoritative lifecycle action.
- Loading/error/empty states are distinct. The evidence workspace is keyed by account and project, and thumbnail blob URLs are revoked when the view changes. Catalyst photo selection is limited to JPEG/PNG; its existing service also accepts PDF evidence through the repository interface.

## Required additive schema

Use the existing Development tables. Preserve existing columns and records. On 2 November, the console confirmed Evidence was empty. Catalyst's existing-column uniqueness control is immutable, so add RegistrationKey rather than deleting or replacing EvidenceKey. Any unexpected legacy data still requires a separately reviewed migration.

| Table | Field | Type/constraint |
| --- | --- | --- |
| Evidence | ObjectKey | Text |
| Evidence | StorageProvider | Var Char, 255 |
| Evidence | BucketName | Var Char, 255 |
| Evidence | ObjectVersionId | Var Char, 255 |
| Evidence | VerifiedBy | Var Char, 255 |
| Evidence | VerifiedAt | Var Char, 255; server ISO timestamp |
| Evidence | RegistrationKey (new) | Var Char, 255; Is Unique; server derives from EvidenceKey |
| AuditEvents | EventKey (new) | Var Char, 64; Is Unique |

Do not add defaults that make old FileStoreId rows look like migrated Stratus evidence. Legacy records need an explicit migration and do not satisfy the new storage contract automatically.

## Required permission change

For **both App Administrator and App User**, disable **Select, Update, Insert and Delete** on **Evidence and AuditEvents**. Preserve their existing User scope and preserve Projects/ProjectVersions settings. These application-role restrictions do not make the developer console or privileged service account incapable of changing records.

The new client gets metadata through the service. Keeping a direct browser write permission would undermine trusted lifecycle fields; merely enabling App User inserts/updates is not the repair.

The existing authenticated bucket policy can remain: per-ZUID draft GetObject/PutObject and verified GetObject. Keep versioning and encryption enabled and the exact Development CORS origin. Keep the function Security Rule authentication required and methods POST only.

## Reviewed rollout order

1. Capture the existing Development function/client/configuration and table-permission state for rollback. Confirm the intended organisation/project and account.
2. Check existing metadata/duplicate keys and review the additive migration. Stop on unexpected legacy data; do not invent backfills.
3. Apply the reviewed metadata permissions and additive schema. The current client cannot use the new private metadata directly; keep this maintenance within Development.
4. Deploy the function candidate with VOLTFLOW_EVIDENCE_PROTOCOL unset. It returns maintenance-unavailable rather than running before configuration is ready.
5. Confirm schema types/unique keys, private metadata permissions, function rule, bucket settings and environment. Set VOLTFLOW_EVIDENCE_PROTOCOL to `2` only after those checks. VOLTFLOW_EVIDENCE_BUCKET remains `voltflow-evidence-941921258`; VOLTFLOW_ALLOWED_ORIGIN is `https://project-rainfall-941921258.development.catalystserverless.com`.
6. Deploy the matching Catalyst-configured client with exact source/build/package hashes and rollback files recorded.
7. Enter the ordinary test-user passwords directly on Zoho, then execute and retain the live acceptance proofs below. No real customer or financier data is needed for this exercise.

The platform's public API documents schema creation as a console operation. Do not invent unsupported schema endpoints or obtain a fresh persistent credential just to avoid a console step.

## Live acceptance still required

- A creates a synthetic project, saves it, reloads, opens it again and sees the same inputs/revision.
- A uploads authorised test JPEG/PNG images into the intended categories. Reload/open verifies canonical metadata and downloads the pinned bytes; images are not just local placeholders.
- A repeats registration after a deliberately lost response; only the original logical Evidence record is shown.
- B cannot list/read/download/verify/reject/remove A's evidence, even when given A's identifiers. A signed-out session is denied.
- Direct DataStore Evidence and AuditEvents insert/update/delete/read attempts are denied for ordinary users and the application administrator role. Use synthetic test records only.
- Verified evidence cannot be overwritten through the bucket or changed through the metadata/lifecycle APIs. Verify the actual stored version, size and hash.
- Simultaneous verification and verify/remove requests preserve one valid durable outcome. A lost commit response can be retried safely.
- Server activity records have the real actor/time and do not accept a forged authoritative action. Failed audit recording is visible and retryable.
- Switching project/account clears previous evidence, delayed results and thumbnails. A loading error does not display an empty-success state.

## Operational boundaries

The current candidate retains unreferenced upload/copy binaries for a separate reviewed cleanup operation. A browser reload before registration loses its in-memory pending context. An interrupted verification claim can be retried after its ten-minute lease expires; the old worker cannot overwrite a later claim through its conditional write. This recovery is covered by local synthetic tests, not a live Catalyst crash test. Cross-device and complete save/recovery requirements remain open; do not mark the general recovery gate passed.

Legacy browser-written audit rows are not independently trusted server events. Developer/privileged access remains a trust boundary. The candidate does not establish a tamper-proof external audit system, qualified engineering sign-off, Production operations or approved-version financier sharing.

Local test output belongs in qa/catalyst-evidence-lifecycle-results.json and the normal regression/provenance records. Label it synthetic local evidence; hosted configuration and ordinary-user runtime proofs are separate records.

References: [live console findings](catalyst-console-assessment-2026-10-30.md), [release gate](CATALYST_RELEASE_GATE.md), [Catalyst table scopes and permissions](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/scopes-and-permissions/), [conditional ZCQL update](https://docs.catalyst.zoho.com/en/cloud-scale/help/zcql/update/), [object details](https://docs.catalyst.zoho.com/en/sdk/nodejs/v2/cloud-scale/stratus/object-details/).

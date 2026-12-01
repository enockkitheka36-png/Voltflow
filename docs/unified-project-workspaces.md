# One application, controlled project workspaces

Decision date: 26 October 2026. The owner confirmed that external financiers should receive invite-only access to approved project versions; internal financial tools remain separate.

## Product decision

Use one Voltflow application, one authenticated identity system and one canonical project. Do not duplicate the sizing engine or maintain separate engineer/designer applications. People land in the workspace assigned to their account; a presentation preview is not an account-role selector.

| Workspace | Purpose | Data boundary |
| --- | --- | --- |
| Engineering & design | Survey → loads → design → checks → quote preparation | Authorised internal working data. Design preparation is not qualified engineering sign-off. |
| Client | Understand the proposed system, issued quote and permitted progress | Only specifically shared, reviewed versions and later explicitly shared progress. Never internal margins or unrelated projects. |
| Financier | Review an invited funding package and its assumptions | Only specifically shared, reviewed versions. No access to live working designs, supplier costs, other clients or automatic loan approval. |
| Field | Assigned work, photos, installation and commissioning evidence | Assigned project/field data; no commercial editing. |
| Team management | Memberships, work allocation, commercial controls and sharing decisions | Explicit organisation/project permissions; not a second design engine. |

An engineer may also be the designer. Keep both tasks in one workspace, but distinguish design-edit authority from qualified review authority. Do not grant professional status or signing rights merely because a user selects a label. The legacy persisted `bank` role key remains unchanged for compatibility; its external display name is **Financier workspace**.

## The intended hand-off

1. The internal team creates and edits a project. Draft load changes still require Update Sizing.
2. An authorised reviewer reviews a specific immutable design/version and its assumptions.
3. The team issues that reviewed version. Issuance alone must not be treated as qualified approval.
4. A permitted member invites a named client or financier to that exact version and audience projection.
5. The recipient signs in and sees only their active, unexpired, unrevoked shares.
6. A design change produces a new version that requires a new review and sharing decision; it never silently replaces the recipient's package.
7. Clarifications, client acceptance, funding review and delivery updates are separately audited. A financial scenario or funding review is not a lender's credit approval.

## What exists, and the important gap

- Existing capability and tab allow-lists distinguish internal, field, client and financier roles.
- Existing audience projections remove internal commercial fields from client/financier snapshots. A projection is defence in depth, not permission to fetch an entire working project first.
- In the current Catalyst adapter, `listSharedVersions` returns no rows, and `createShare`/`revokeShare` explicitly report sharing unavailable. As of the 29 October remediation, quote/review repositories explicitly report unavailable instead of falling back to browser-local implementations. This does **not** constitute a working multi-party cloud collaboration service.
- The Supabase adapter has an existing server RPC sharing path. Its advertised availability in this slice preserves that existing behaviour; it is not evidence of a newly enforced review policy or current live security proof. This work does not migrate providers.

## This local implementation slice

- The technical workspace explicitly includes engineering and design. Client, field and finance presentation controls are labelled **previews** and state that they do not change account permissions or share data.
- A compact workspace overview explains the separate client/financier hand-offs without turning the landing page into a role picker.
- Client and financier portal layouts share the same application shell but use audience-specific language and headline information. They remain read-only, with no simulated approval, invitation or payment buttons.
- An explicit provider availability contract separates **sharing unavailable**, loading, failure, empty and ready states. Catalyst no longer looks like a working invitation service with an empty inbox.
- Account/organisation/audience changes clear visible shared data before another list is loaded. Unknown roles do not fall through to the internal application. Normalised role routing is used consistently.
- No calculation formulas, pricing inputs, server permissions, schema, invitations, role grants or deployed resources are changed in this slice.

The local preview and automated fixtures use synthetic project information. They are not live security evidence. No recipient has been invited and no current role has gained access.

## Next implementation: server-enforced approved-version sharing

Use a dedicated authenticated collaboration service and explicit share records rather than exposing the Projects table or granting recipients organisation-wide access.

Minimum logical records:

- **Version review:** project/version identifier, reviewed snapshot hash, reviewer identity, decision, time and reason. Reviewer authority must come from server-checked membership/qualification policy, not browser-supplied role claims.
- **Project share:** organisation/project/version identifiers, recipient user identity, audience, creator, creation time, expiry and revocation state. A share references one version and its approved hash.
- **Invitation:** intended recipient, bounded validity, acceptance state and server-held token digest. Tokens must not appear in public URLs, logs or source code; define an acceptance flow and threat model before implementation.
- **Audit event:** actor, resource/version, operation, outcome and time, written through an authorised append-only mechanism.

Minimum server operations: record a review, create/accept an invitation, list authorised shared packages, retrieve one approved projection, revoke a share and list a permitted audit trail. Identity, organisation, project membership and review authority are re-derived on every request. Expiry/revocation is checked again on retrieval and downloads, not merely when a list is first loaded.

Approved means an explicit authorised review tied to the exact version/hash, plus the permitted issue/share lifecycle. A client or financier cannot set that state, edit the version, issue a quote, approve engineering or discover unshared projects. Evidence references must be separately authorised, reviewed and appropriately scoped; a snapshot reference is not a public file URL.

Do not enable external access until Development proves:

1. Signed-out access fails and unknown/inactive roles are rejected.
2. An invited recipient sees only the exact approved version, never drafts or unrelated versions.
3. Same-organisation and cross-organisation users cannot enumerate/read another recipient's shares.
4. Unapproved, stale-hash, malformed and superseded share requests are denied.
5. Revocation, expiry, membership removal and account switching promptly remove access, including cached documents and file downloads.
6. Tampered project/version/recipient/audience identifiers and direct endpoint calls fail safely.
7. Retry/lost-response scenarios do not create duplicate invites, reviews or shares; audit records cannot be edited by ordinary users.
8. Independent engineering review, real-bill reconciliation, save/recovery and the existing release/security gates still pass.

This design follows [OWASP's deny-by-default, per-request authorisation guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and its [multi-tenant security guidance](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html). Browser presentation controls and guessed tenant identifiers are not authorisation proof.

## Upgrade order

1. Complete the approved-version collaboration service and ordinary-user isolation proofs.
2. Prove cloud save/recovery, then add autosave, upload retries and a carefully scoped offline field queue.
3. Add source-backed hourly solar modelling and reviewed equipment/tariff updates, retaining provenance and calculation versioning.
4. Extend the asset passport into warranty reminders, maintenance jobs and documented repair/take-back history.

Do not add public carbon-credit issuance, lender approval automation or distribution-network claims to the MVP. The current application remains in internal testing until the applicable launch gates are satisfied.

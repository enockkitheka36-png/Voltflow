# Pre-deployment remediation: first local implementation batch

Date: 29 October 2026. Status: implemented and verified in the isolated local collaboration working copy. No merge, deployment, server configuration change, invitation or live customer transaction was performed.

## Outcome

The assessment now has a tested code remediation batch. Resolved SDK failures cannot be reported as confirmed project writes, corrupt saved data cannot silently become an empty project, version/activity lookup errors are visible, and Catalyst cloud workflows no longer fall back to browser-local review/quote records.

The complete local run passes **43 suites**, including **23 new grouped pre-deployment checks**. Both local-demo and Catalyst-configured builds pass. A fresh npm audit of the patched lockfile reports **zero known vulnerabilities**. The source/test/build preflight passes while explicitly withholding release approval.

## Changes completed

| Assessment concern | Implemented change | Evidence/limit |
| --- | --- | --- |
| False successful writes | Project creation, updates and version creation require a valid acknowledged row; permission denials returned as resolved SDK values are treated as errors | Synthetic 403, empty/malformed acknowledgement and wrong-row-ID tests; not a live DataStore proof |
| Corrupt saved projects | Missing, malformed and unreadable snapshots or invalid revisions raise an error instead of opening as blank data | Load and overwrite attempts are rejected in fixtures; damaged data is not automatically repaired |
| Missing history disguised as no history | Pagination failures, repeated/missing tokens and malformed pages fail; version/activity failures propagate | Earlier successful pages are not returned as a misleading partial success |
| Unsafe version numbering | A failed history lookup no longer falls back to version one; invalid counters and missing parent access prevent creation | Server-atomic version allocation and concurrency remain open work |
| Misleading cloud review/quote persistence | Catalyst uses explicitly unavailable repositories rather than LocalDemoReviewRepository/LocalDemoQuoteRepository | No browser-local reads/writes occur through those cloud interfaces; actual server repositories are still required |
| Misleading review/history screens | The real components show unavailable/loading/error states, clear previous-project records, ignore late responses from an old project and avoid presenting Catalyst records as proven server locks | Browser-tested with labelled synthetic fixtures |
| Stale or fabricated identity | Current SDK identity is re-read; inactive/malformed/missing-ID users fail; unknown role names no longer default to engineer or match an admin substring | Existing explicit App User → engineer and App Administrator → manager mappings are retained; these are not proof of server authorisation or professional qualification |
| Silent configuration fallback | An explicitly unknown provider fails configuration instead of selecting local-demo | Omitted provider still selects the deliberate local demonstration default |
| Fabricated activity acknowledgement | Explicit activity writes require a returned record ID and use the current actor | Project-write activity remains secondary so an acknowledged project save is not retried as a duplicate solely because activity logging fails; this is not a trusted append-only audit guarantee |
| Current dependency findings | Patched Vite to 8.2.4, DOMPurify to 3.4.17 and source-map-js to 1.2.2 | Updated lockfile and regression minimums; installed into a fresh local dependency directory |
| Ambiguous release provenance | Builds emit voltflow-build.json with source fingerprint, configured provider, application/calculation versions and releaseApproval=false | Runtime hosting policy remains explicit; metadata alone is not proof of deployed server settings |
| Stale local test claims | Added a portable regression runner and preflight that match source fingerprints, exact suite results, build provenance and a recent lockfile-specific dependency audit | Source changes invalidate old local results; local checks never authorise a pilot or Production |

## Recorded validation

- Full local run: 43 suites, zero failing, source unchanged throughout the successful run.
- New pre-deployment suite: 23 grouped checks, zero failing, using synthetic SDK responses and temporary fixtures.
- Existing sizing, quotation, evidence, tariff, field-planning, startup and role-workspace suites remain passing.
- Builds: local-demo `dist/` and a separate Catalyst-configured QA build both succeed. Existing large-chunk warnings remain; measured field-device performance is still required.
- Dependency audit: zero total known findings, including zero high/critical. The initial fresh scan found one critical and two high dependency findings; the recorded post-fix audit applies to the updated lockfile.
- Pattern-based source secret scan: no matches in the selected source file set. Environment files, Git history and complete dependency security are outside that pattern scan's scope.
- Browser: unsupported Catalyst review has no approval controls; denied history remains an error on refresh; denied review shows no previous approval; switching to another synthetic project and releasing old delayed review/version responses does not show the previous project's approval or version.
- Normal local workspace finishes loading with its engineering/design introduction, compact review notice and preview controls; no browser errors observed in that smoke test. No customer project was created.

One initial run caught an outdated dependency-floor assertion, which was corrected to the patched minimums. It also exposed unnecessary SSR dependency discovery/file watching after moving from linked to isolated dependencies; the role-workspace test now runs without that discovery/watch overhead. The final complete run passed after these corrections. No failing result has been reclassified as a live security pass.

Source fingerprint shared by the successful full run and both builds:

`5e9cb9ac4480f7bc04dd7c187893b54e4f0f36e34df6285d64f4ea7d1a399852`

Build metadata records application `Voltflow 11.8.1`, calculation version `11.8.3` and 175 source files in the defined manifest set. These version declarations were not silently bumped by this remediation.

## Reproducible local checks

From this working copy, `npm run check:local` runs the suite list and records its source context. `npm run build` emits build provenance; a Catalyst build must explicitly select that provider and use a separate reviewed destination during QA. `npm run check:predeployment` checks the matching local records.

Generated records are under `qa/`: regression-summary.json, regression-context.json, predeployment-results.json, dependency-audit.json, predeployment-manifest.json and predeployment-preflight-results.json. The dependency audit wrapper records the lockfile SHA-256, check time and unmodified npm JSON report. The local preflight rejects a missing, malformed, future-dated or more-than-24-hour-old audit, a different lockfile, missing suites and mismatched source/build fingerprints.

The dev-only page `/qa/predeployment.html` uses the actual review/history components with synthetic repositories. It is not linked from the product and is not a normal build entry. The normal app preview is at `http://127.0.0.1:4193/`. These previews use local-demo or explicitly labelled mocks, not live cloud approvals.

## Still open before external use

1. Implement durable server-side Catalyst reviews, quote records and approved-version shares with derived identity, permissions and retry-safe lifecycle operations. The unavailable fallback fix does not implement those services.
2. Prove the exact deployed Development build with ordinary A/B/signed-out users: project and private-evidence isolation, revision/evidence immutability, trusted finalisation and audit controls. Do not reuse old or administrator-only observations.
3. Prove live save/open/recovery and interrupted/lost-response outcomes across the supported devices. The current browser-side revision check and version allocation are not server-atomic concurrency or idempotency guarantees.
4. Independently review representative authorised bills, equipment and site designs, including an unsuitable design. Local arithmetic suites are not an engineering sign-off or proof of actual service delivery.
5. Observe the target installer workflow and phone/network performance, then review backups, recovery/rollback and support procedures for the intended release scope.

Full EaaS guarantees, automated energy billing/collections and unrestricted real-client/financier-data or Production use remain outside this batch. The original Catalyst release gate is unchanged; local preflight always records releaseApproval=false.

## Reviewable scope

Implementation changes are in this local collaboration copy. The original dependency directory was retained through a separate task-owned link; patched packages were installed independently so another assistant's source checkout was not updated through the old shared node_modules link. No new Git branch, commit, pull request or public publication was created by this batch.

The next backend implementation should be reviewed against the [approved-version workspace specification](unified-project-workspaces.md), with the [pre-deployment assessment](pre-deployment-assessment-2026-10-29.md) and [Catalyst release gate](CATALYST_RELEASE_GATE.md) kept as separate evidence requirements.

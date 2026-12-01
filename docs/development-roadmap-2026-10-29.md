# Voltflow development roadmap

Prepared: 29 October 2026. Proposed delivery order and acceptance criteria. This document does not authorise or perform a deployment, merge, invitation, financial transaction or production launch.

## Product focus

Complete one Kenyan commercial solar-and-battery journey: survey, technically reviewed design, customer/provider service comparison, approved offer, installation evidence, measured performance and a reviewed monthly statement.

Use one application and canonical project. Engineering and design remain together. Clients and external financiers receive only approved versions explicitly shared with them. Service administration and internal commercial data retain separate permissions. The owner has already confirmed invite-only approved-version financier access.

Start with a single site and a named asset/service provider. Choose an available pilot whose load and bill evidence can be independently checked. Do not promise an energy delivery or availability level before its service requirements, equipment and evidence have been reviewed.

## Recorded starting position

- The saved 24 October release record reports PR #1 merged and the corresponding client deployed and file-verified in Catalyst Development. It reports no Production deployment. This is historical evidence, not a fresh observation of the hosted application.
- The later local workspace implementation clarifies engineering/design, client and financier views. It is not recorded as published or deployed.
- The latest saved local regression summary contains 42 suites with no failures. These are software checks; they do not establish live user isolation, financial suitability or engineering approval. They were not rerun just to write this roadmap.
- The current Catalyst adapter does not implement external approved-version sharing. The existing release gate requires eight build-specific live proof groups; there is no complete current proof set available in this working copy.
- EaaS commercial and detailed technical sizing documents are blueprints. The proposed service simulator, EaaS calculator, contract billing and payment integrations are not implemented by those documents.

## Two development tracks

Track A establishes trusted cloud collaboration. Track B develops the detailed sizing engine locally using synthetic and appropriately reviewed inputs. Neither track needs to pretend that the other is complete. External use requires both the applicable calculation checks and cloud release gates.

| Milestone | Deliverable | Completion evidence |
| --- | --- | --- |
| 0. Reconcile the baseline | Review the local workspace changes against the released source, preserve a rollback reference and identify the exact source/build for the next release | Inspectable change list, calculation/provider settings preserved, relevant tests and both intended build modes pass |
| A1. Durable cloud project records | Server-backed project versions, explicit reviews, save/recovery behaviour and trusted audit records | Ordinary-user read/write tests, interrupted/lost-response recovery checks and append-only/immutable records tested directly |
| A2. Approved project hand-offs | Named client/financier invitations tied to exact reviewed versions, with expiry, revocation and permitted evidence access | Signed-out, same-organisation, cross-organisation, tampered-ID, account-switch and direct-download tests; all required current-build release proofs pass |
| B1. Service sizing foundation | Reviewed service requirements, load-profile import/quality checks and deterministic battery/energy-balance simulation | Independent arithmetic fixtures; units, timestamps, missing data, reserve, power and energy constraints tested; no silent replacement of screening outputs |
| B2. Detailed design scenarios | Source-backed solar series, outage-start analysis, ageing and bounded equipment comparisons | Matched external/hand calculations, worst-case scenarios, impossible combinations rejected and assumptions reproduced from a versioned input set |
| C. Customer/provider economics | Buy versus fixed service versus metered-energy comparisons using the same reviewed technical scenario | Separate customer and provider cash flows; taxes, fees, remaining utility bill, replacements, collections and downside cases checked; no customer savings reused as provider revenue |
| D. Measured operations | Commissioned asset/meter records, validated reading imports, service jobs and forecast-versus-actual reporting | Pilot readings reconcile with their source; missing/duplicate/corrected data handled; actual bills and reported energy quantities agree within documented review tolerances |
| E. Reviewed billing pilot | Contract-linked draft statements/invoices and payment reconciliation | Exact billing boundary and contract version, independent line-item recalculation, tax/invoice review, service-credit/correction tests and duplicate-payment handling; no unreviewed automated charging |

A1 and B1 can proceed independently. A2 depends on A1. C depends on suitable B outputs; external sharing also depends on A2. D requires a commissioned pilot and authorised data. E requires D and project-specific contractual/invoicing review. Record evidence and outstanding exceptions at every hand-off.

## Next coding batch: B1

Keep the first implementation small and reviewable:

1. Add a service-requirements record: energy-savings or critical-backup objective, identified critical loads, backup duration, permitted grid/generator support and battery reserve. Save it with the design inputs and version/hash.
2. Reuse the existing interval-import foundation after checking its assumptions. Require explicit W/kW/kWh column mapping, interval duration and timezone; report gaps, duplicates and measured versus synthetic status. Do not silently make incomplete data settlement-ready.
3. Implement a pure deterministic dispatch function with explicit power/energy boundaries, battery state, charge/discharge efficiencies, reserve and grid availability. Return served energy, imports, exports, curtailment, losses and unmet critical demand.
4. Test the actual outage window against critical-load timing. Include two profiles with identical daily energy and different timing, a partly charged battery, repeated outages, zero solar and a battery with enough kWh but insufficient kW.
5. Add a clearly labelled local detailed-analysis view displaying assumptions, battery state and unmet demand. Keep current preliminary results identifiable; do not add automatic service guarantees or a new P90 label.

Use synthetic, hand-checkable load and solar fixtures before introducing live resource or meter connections. Keep interval processing outside the interactive rendering path, with bounded inputs and cancellation/progress where needed. The first B1 result is a tested planning simulator, not a globally optimal design tool or commissioned performance certificate.

## Cloud work alongside B1

Begin with a data/endpoint contract and threat model for A1/A2, matched to the existing Catalyst project. Implement server-derived identity and project access, immutable reviewed snapshots and restricted audience responses. Do not expose working project tables to recipients or use UI visibility as the security boundary.

Development changes need an explicit implementation review, the appropriate release process and new evidence for the exact build. Historical admin sessions, anonymous probes and local synthetic suites are insufficient proof of ordinary-user permissions. Do not migrate cloud providers as an incidental feature change.

## Independent work suitable for Claude or another reviewer

Prepare a labelled synthetic benchmark pack without changing the active application files: inputs, units, load timing, expected energy balance, battery state, unmet energy and hand calculations. Include failure cases and ambiguous/missing input cases. Review the [technical sizing specification](eaas-technical-sizing-design.md) and identify inconsistent boundaries, assumptions or duplicated losses.

For the commercial model, produce separate customer/provider cash-flow fixtures, including zero or negative savings, no debt, collection delay, replacement/reserve treatment and early termination. Trace source versions for every proposed tariff or manufacturer record. This is independent validation work, not permission to deploy, send invitations, certify engineering or edit release proof results. No message has been sent to another assistant by this document.

## Pilot evidence the project owner should arrange

- A consenting pilot business and appropriate control over the proposed site/roof.
- Available historical bills and raw interval data, with sensitive identifiers removed from development examples.
- Critical-load and outage observations, site photos and intended service requirements.
- Current documented equipment options, actual supplier quotations and permitted manufacturer data access.
- A qualified technical reviewer and an appropriate reviewer of commercial, invoicing and tax arrangements.

Start public-repository work with synthetic examples. Customer information, private photos, credentials and live meter identifiers must not enter public source history.

## Scope after the pilot

Extend only after the core journey is proven: authorised multi-site portfolios, additional inverter/meter connections, regional tariff adapters, EV scheduling, deeper mini-grid distribution studies, lifecycle/repair and recycling records. Carbon-credit issuance and automated lending decisions require separate evidence and product work. Existing exploratory modules can remain labelled as such; they do not expand this pilot's validated scope.

## Launch decision

Set launch timing from completed evidence, not the number of features or a calendar promise. Use the existing fail-closed release gate for the exact Development build. Its highest supported outcome is a controlled pilot; a passing pilot gate does not authorise Production or unrestricted real-client/financier-data use.

For a controlled EaaS pilot, also require independent technical and financial benchmark review, accepted service/contract boundaries, cloud save/recovery, appropriate access and file proofs, a reviewed rollback/recovery procedure and supported pilot-user workflows. Automated invoicing or collections remain off until their own review is complete.

Keep Production launch as a separate reviewed release decision with documented resolution of the production and real-data controls. Record each item as PASS, FAIL or NOT EXECUTED and retain its evidence; never infer a live pass from a local test or a planning document.

## Related specifications

- [Unified project workspaces](unified-project-workspaces.md)
- [Technical service sizing](eaas-technical-sizing-design.md)
- [EaaS commercial model](energy-as-a-service-blueprint.md)
- [Catalyst release gate](CATALYST_RELEASE_GATE.md)

# Voltflow: independent pre-deployment assessment

Assessment date: 29 October 2026. Scope: inspected local source, documentation and saved test/deployment evidence. No fresh hosted sign-in, security attack test, dependency audit, numerical certification or deployment was performed for this assessment.

Subsequent implementation: [the first remediation batch](predeployment-remediation-2026-10-29.md) records 43 passing local suites, updated dependencies with a fresh clean npm audit, safer Catalyst response handling and explicitly unavailable cloud review/quote repositories. The initial assessment and remaining live release requirements below are not replaced by those local results.

Live console follow-up: [the 30 October read-only review](catalyst-console-assessment-2026-10-30.md) confirms restored Development access, the function authentication/method rule, environment variable and bucket configuration. It also finds six missing Evidence fields, a conflict between App User Evidence permissions and the reviewed lifecycle function, and audit permissions that do not establish immutable history. These current observations supersede earlier configuration-pass assertions for those items; no hosted changes or new runtime proofs were performed.

## Decision

Continue Development and synthetic-data internal demonstrations. Hold a general public/customer Production launch. A controlled pilot requires current evidence for its applicable cloud, calculation, recovery and data-use controls; a local test pass does not grant that permission.

The strongest first product is a focused installer/engineering workflow: collect site evidence, prepare a transparent feasibility design, review equipment and tariff assumptions, issue a consistent quote, and hand off installation information. Maintain engineering/design as one workspace, with qualified review authority distinct from design editing. Enable external client/financier workspaces only when the approved-version sharing boundary is actually implemented and tested.

EaaS is a credible extension to this workflow. It introduces additional technical service, contract, measurement and billing obligations. Complete those obligations for a scoped pilot before marketing guaranteed delivery, backup performance or automated energy billing. It is not necessary to complete every EaaS feature to release a narrower, independently validated feasibility product.

## What is supported by the evidence

- The latest saved local regression summary has 42 suites with zero nonzero exit codes. The code includes meaningful checks for sizing arithmetic, quote reconciliation, malformed inputs, stale design state, equipment limits, tariff calculations, navigation and role presentation.
- The recorded 24 October client release was merged to GitHub and deployed to Catalyst Development. Saved verification reports all 18 hosted artefacts matching their release files and signed-out evidence-function denial probes. This historical record does not verify the later local changes or present hosted state.
- Reviewed first slices cover a small manufacturer-specific equipment set, Kenya flat-tariff arithmetic and provenance, site-photo preparation, EV planning and installed-asset records. Documentation explicitly states the limits of each slice.
- The newer local workspace changes improve account-role clarity and unavailable/loading/error states without pretending that client/financier sharing already works.

These are substantial implementation foundations. They do not establish production operations, independent engineering approval, current local tariff correctness or repeatable customer value.

## Findings that affect release scope

| Priority | Finding | Evidence | Required outcome |
| --- | --- | --- | --- |
| Release blocker for external collaboration | Catalyst sharing remains unavailable; cloud review/quote workflows now explicitly fail unavailable after removing their browser-local fallback | `src/platform/catalystAdapter.js`; `src/platform/unavailableRepositories.js` | Server-persisted reviewed versions, approved issue/share lifecycle, scoped recipient responses, revocation and audit tested with ordinary accounts |
| Release blocker for private cloud data | No complete current-build live security proof set is available in this working copy | `docs/CATALYST_RELEASE_GATE.md`; `scripts/lib/catalystReleaseStatus.mjs`; historical anonymous verification scope | Prove current-build identity, project/evidence isolation, immutability and trusted finalisation; retain inspectable evidence and satisfy the intended real-data release controls |
| Release blocker for ordinary customer workflows | Durable save/recovery and cross-device behaviour need deployed ordinary-user proof | `docs/CATALYST_RELEASE_GATE.md`, Save recovery verification | Confirm save/open/modify/restore, attachment recovery, lost-response handling, account changes and recovery of a representative project |
| Required before commercial sizing/quotes | Software arithmetic is checked, but representative real inputs and an independent reviewer remain necessary | `docs/kenya-tariff-validation.md`; `docs/equipment-matching.md`; `scripts/sizing-end-to-end-audit.mjs` | Authorised redacted real-bill reconciliation, qualified equipment/design review and independent cross-surface quote checks |
| Scope blocker for EaaS guarantees | Backup sizing uses average critical energy; annual P90 yield uses a fixed factor | `src/App.jsx`, `useSizing` | Time-aligned service/load/resource simulation, reserve-aware dispatch, outage-start and ageing tests, and an explicit uncertainty method before relevant performance claims |
| Important product limitation | Documented exact equipment matching covers a narrow single-phase topology | `docs/equipment-matching.md` | State supported combinations clearly; keep unvalidated models/topologies conditional and validate each extension separately |
| Important financial limitation | The reviewed Kenya tariff slice excludes unsupported structures | `docs/kenya-tariff-validation.md` | Detect unsupported accounts, hold issuance where needed, and validate each additional charge/tax structure before enabling it |
| Important usability/operations gap | Build-size improvements do not establish real-device speed or user task success | `docs/startup-loading.md`; `docs/kenya-tariff-validation.md` | Observe an installer complete the scoped workflow on target phones/network conditions; resolve task-blocking friction and capture useful error reports |
| Release management gap | Deployed baseline, newer local implementation and future blueprints describe different states | Historical release records and current local roadmap | Tie every release to exact source/build/provider/calculation versions; distinguish implemented, deployed and proven features in release notes |

The older Supabase/local-demo security report is historical and is not a verdict on the current Catalyst service. Likewise, older vulnerability notes must not be reported as current package findings without a fresh lockfile/dependency review.

## What to complete before the first scoped release

1. **One reviewable baseline:** reconcile local changes, remove ambiguity about the running provider/build, run the appropriate current checks and preserve rollback material. Do not publish private evidence or credentials into the public repository.
2. **Trusted project lifecycle:** implement the required server persistence, permissions and approved-version controls. Resolve live save/recovery, private uploads, ownership, account changes and denial cases before external private-data use.
3. **Representative independent validation:** use available authorised bills and site/equipment cases, including one deliberately unsuitable design. Review quantities, losses, usable battery capacity, instantaneous power, taxes, retained grid charges, rounding and the same final totals across quote/report/PDF.
4. **Focused user journey:** show an installer the next useful step, required evidence and reason for each blocker. Observe survey → load review → design → quote → hand-off. Keep unvalidated specialist tools out of the default pilot journey. Use clear missing/assumed/reviewed states and accessible phone layouts; treat animation as supporting polish.
5. **Operational release checks:** current dependency/secrets review, inspectable application errors without private-data leakage, backup/restore, rollback and support responsibility. Verify the actual Development build with the intended ordinary users and hardware/network conditions.

## EaaS-specific work after the trustworthy base

Develop the service sizing engine locally in parallel with cloud work, beginning with simple independently solvable profiles. Treat it as detailed planning analysis until benchmark and field validation establish its limits.

Then link a reviewed scenario to separate customer and provider cash flows, defined asset/service ownership, residual utility costs and explicit contract terms. Add validated metering, performance versus plan, reviewed statements and payment reconciliation in that order. A monitoring reading, invoice calculation and settled payment are distinct records.

Do not require a full microgrid, EV optimisation, marketplace, every inverter brand, automated payment collection or carbon-credit issuance for the first focused release. Preserve existing exploratory functionality with truthful labels while validating each expansion through its own acceptance criteria.

## Best allocation of development effort

- **Primary implementation effort:** cloud trust/recovery and the narrow end-to-end project journey. Maintain one coherent source and calculation contract.
- **Parallel technical effort:** the service simulation foundation, with deterministic fixtures and explicit feasibility limits.
- **Independent reviewer/Claude effort:** hand-calculated benchmark inputs and expected results, manufacturer/tariff source checks, attempts to invalidate assumptions and ordinary-user acceptance scripts. Avoid concurrent edits to the same production files.
- **Owner/partner effort:** recruit a consenting pilot, arrange authorised evidence and qualified technical/commercial review, observe actual user tasks and decide whether the scoped outcome is worth paying for.

Use completion evidence, not a feature count or a subjective percentage-ready score, to decide the release. A controlled pilot and Production are separate decisions; the present Catalyst gate only supports a controlled-pilot outcome and does not itself approve unrestricted real-client/financier data or Production.

## Recommended positioning and validation question

Describe the initial product as a project workbench for evidence-based solar feasibility, quoting and installation hand-off, with clearly bounded reviewed capabilities. The multi-party EaaS operating platform is the development direction, not the current release claim.

The decisive pilot question is whether a real installer can produce a defensible, understandable and recoverable project package more reliably with Voltflow. Measure task completion, recurring data-entry mistakes, unresolved design/quote discrepancies and required support from observed use. Set targets from a baseline rather than inventing launch numbers.

## References within this working copy

- [Development roadmap](development-roadmap-2026-10-29.md)
- [Catalyst release gate](CATALYST_RELEASE_GATE.md)
- [Unified project workspaces](unified-project-workspaces.md)
- [Kenya tariff validation](kenya-tariff-validation.md)
- [Equipment matching scope](equipment-matching.md)
- [Field planning scope](field-planning-first-slice.md)
- [Detailed EaaS sizing specification](eaas-technical-sizing-design.md)

This assessment changes no application behaviour or hosted settings and grants no release approval.

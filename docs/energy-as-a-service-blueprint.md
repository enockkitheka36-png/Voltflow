# Energy as a service in Voltflow

Prepared: 28 October 2026. Status: proposed product and calculation contract; not an implemented billing service, signed offer, regulatory opinion or deployment approval.

## Product decision

The [technical sizing design](eaas-technical-sizing-design.md) defines how service requirements drive load profiles, solar generation, battery/inverter selection, dispatch, outage tests and lifecycle validation. Commercial offers must reference those technical results and their evidence limits.

Add **Buy vs Energy Service** to an approved project. Keep one sizing engine and one canonical project, with separate commercial offers attached to exact reviewed versions. Engineering and design stay together. Clients receive a clear service offer; invited financiers receive an explicitly approved funding package; assigned operators manage assets and service events.

Voltflow should initially supply the software to installers, asset owners and financing partners. The platform subscription that these businesses pay Voltflow is separate from the energy-service payment their customer pays. Enabling this feature does not make Voltflow the equipment owner, electricity supplier, lender or counterparty to the service contract.

## Initial offer types

| Offer | Customer payment | Asset ownership | Initial scope |
| --- | --- | --- | --- |
| Buy outright | Upfront purchase and customer-funded upkeep | Customer, subject to purchase terms | Comparison baseline using existing approved costs |
| Finance a purchase | Deposit, debt payments and upkeep | Defined by purchase and financing documents | Preserve existing finance modelling; do not treat it as a service subscription |
| Fixed service subscription | Explicit monthly fee for a defined equipment and service package | Named provider unless the contract says otherwise | First EaaS comparison option |
| Metered energy agreement | Contractually eligible metered kWh multiplied by the agreed rate, plus only disclosed fees | Named provider unless the contract says otherwise | First EaaS comparison option; legal approval and billing metering are separate gates |

A fixed subscription must state its included energy/capacity, maintenance, response times, exclusions and any excess-use charge. A metered agreement must state the meter boundary, which energy is billable, price, escalation, minimum commitments if any, and who pays for exported or unused generation. Do not assume all generated energy is consumed or billable.

Defer shared-savings contracts until the baseline-adjustment and independent measurement-and-verification process exists. Do not label every lease, loan or payment plan EaaS.

## User journey

1. Survey and reconcile loads against actual bills; record missing evidence.
2. Design and review one technical version, including equipment compatibility and generation assumptions.
3. Compare buy, financed purchase, fixed service and metered energy offers on the same service requirements and evaluation horizon.
4. Check both customer affordability and provider viability; show unfavourable results without hiding them.
5. Issue the exact reviewed offer and share it with named recipients through tested server-enforced permissions.
6. Record contract execution, site rights, required approvals and commissioning before activation.
7. Record validated meter readings, performance, service jobs and billing reviews.
8. Track contract expiry, renewal, buyout, transfer, removal and documented equipment recovery.

## Screens and account boundaries

| Workspace | EaaS information and actions |
| --- | --- |
| Engineering & design | Approved system, load/solar assumptions, service scope, scenario comparison and internal modelling |
| Client | Upfront amount, monthly/service-unit price, residual grid bill, modelled net saving, term, escalation, ownership, maintenance, service level and exit terms |
| Financier | Invite-only reviewed version, approved funding uses, customer/contract risks, collection assumptions, downside cash flows and debt coverage; no raw drafts, supplier prices or internal margins |
| Assigned operator/field team | Commissioning, meter identity, permitted readings, asset passport, maintenance and incident evidence |
| Authorised service administration | Contract lifecycle, billing review, collections and audit, with explicit project and operation permissions |

An invitation to a funding package is not permission to browse the organisation. Portfolio views must aggregate only projects explicitly authorised to that recipient. A new service role label must not grant access by itself.

## Calculation contract

### Customer economics

For each billing period, compare like-for-like load and service requirements:

`customer net saving = baseline energy cost - residual energy cost - service payment - other customer-paid service costs`

The residual energy cost includes remaining grid charges, fixed and demand charges, applicable tax and any remaining fuel expense. Do not value every avoided kWh at the average whole-bill rate. Apply an export credit only through the reviewed applicable tariff/agreement and to the party entitled to it. Do not subtract a credit twice if the residual bill already includes it.

For a metered offer:

`service payment = eligible billable kWh x contract rate + disclosed fixed fees - applicable service credits`

Apply taxes and escalation according to explicitly reviewed contract rules. A subscription has its own fixed-fee rule; a hybrid fee must disclose both parts. A repayable deposit is not recurring energy revenue. Customer upfront amounts and end-of-term buyout/removal costs belong in the lifetime comparison.

Show total customer cost over the common comparison horizon, discounted cost where appropriate, monthly/annual net savings and the service term. Customer ownership payback is not a meaningful headline for a customer who never purchases the asset.

Illustration only, not a tariff or offer: KES 30,000 baseline monthly cost less KES 8,000 residual grid bill less KES 14,000 service payment equals KES 8,000 modelled monthly saving, assuming no other customer-paid costs. This arithmetic does not establish provider viability or guaranteed savings.

### Energy accounting

Use time-aligned demand and generation to estimate direct consumption, battery charging/discharging, imports, exports, curtailment and losses. Account for battery state of charge and charging source. A solar kWh used to charge a battery must not be charged again as a second sale unless a separately disclosed storage-service fee applies. Grid-charged battery discharge is not automatically solar energy.

Keep billable output, avoided grid purchases and total generation as distinct quantities. Missing interval evidence must be labelled a forecast limitation. Current representative-month and annual projections are screening inputs, not settlement-grade measurements or proof of a statistical P90 outcome.

### Provider and financier economics

Build separate provider project and equity cash flows. Inputs include installed capital cost, financing, contract revenue, collection timing/default assumptions, maintenance, insurance, monitoring, site rights, taxes, replacements, degradation, downtime and end-of-term liabilities. Use KES and an explicit date/version for the Kenya pilot. Foreign-currency equipment costs require a sourced exchange rate and currency-risk scenario.

Do not reuse customer avoided-bill savings as provider revenue or copy the existing ownership-case debt-coverage result. Calculate receipts from the selected service contract. Distinguish billed revenue from cash collected; do not subtract non-collection twice.

Calculate cash available for debt service using the financing agreement's specified taxes, working capital and required reserve treatment. Debt service coverage is that cash divided by scheduled principal and interest for the same period; no scheduled debt means **not applicable**, not an infinite score. Show project and equity NPV/IRR separately, with documented timing and assumptions. Do not claim a lender's required threshold is universal.

Model replacement expenditure and reserve funding through one documented policy so the same battery replacement is not charged twice. Show base and downside cases for generation, demand, tariff, payment delay, downtime, replacement cost and any interest/currency exposure. Do not call an arbitrary percentage haircut a validated P90 forecast.

## Minimum versioned records

- **Service scenario:** project and reviewed design/hash, model version, load/yield/tariff source versions, comparison horizon, commercial inputs, assumptions and outputs.
- **Offer:** immutable scenario/version, audience projection, reviewer and issue status, expiry and review evidence. Material edits invalidate the previous review for the new version.
- **Service contract:** customer and provider identities, asset owner, executed offer version, site rights, pricing/escalation, term, service standard, tax treatment, early exit, buyout, end-of-term duties and approval evidence.
- **Meter:** identity, location/boundary, units, timezone, calibration/commissioning evidence, data source and eligibility rules.
- **Reading:** meter, interval, cumulative or interval quantity, source, quality, import batch, reviewer and correction lineage. Distinguish estimated, missing, invalid and measured values.
- **Billing period:** frozen contract version and readings, pricing calculation, taxes/credits, review, issue and correction state.
- **Payment:** immutable transaction reference, idempotency key, allocation, settlement/refund state and reconciliation evidence. Never store raw payment credentials.
- **Asset/service event:** equipment serials, warranties, commissioning, maintenance, repair, replacement, removal and documented recovery.

The server derives identity and authorisation. Contract transitions, meter corrections, invoice changes and payments require an audit trail and retry-safe operations. Browser checks alone are insufficient.

## Honest measurement and operations

Forecasts support design and offers. Billing uses contract-eligible, validated actual data and an explicit review step. Begin with reviewed meter-file imports before adding device integrations and automated invoicing. Missing or suspect readings must not silently become zero consumption or an estimated invoice.

Report energy delivered at the contracted boundary, data completeness, service availability against a defined denominator, downtime reasons and response/repair times. Service credits require a defined formula and exclusions. Forecast-versus-actual comparisons must distinguish changed customer demand, weather, outages and equipment faults.

Do not infer outage resilience from annual energy yield. Backup guarantees require an agreed critical-load profile, usable battery capacity, dispatch limits and commissioning evidence. No automatic remote shutoff is part of this initial design.

Carbon estimates remain separate from issued credits and cash revenue. Attribute environmental claims to the contractually entitled party and prevent duplicate claims. Repair/recycling records need actual chain-of-custody evidence; repair suitability remains a qualified assessment.

## Kenya pilot and regional expansion

Start with one business site, one asset owner and a reviewed service agreement. Record the applicable EPRA licensing/PPA, installation, interconnection and tariff approval requirements as project-specific reviewed evidence. Do not infer an exemption from a system-size threshold or from the name of the commercial product.

Net-metering approval is separate from a private energy-service agreement. Treat export eligibility, credited amounts and ownership/occupier eligibility as reviewed inputs. Do not assume surplus generation is a cash sale or that third-party ownership automatically qualifies. Cross-border sales, wheeling, multi-customer microgrids and retail supply need separate product and local regulatory assessment.

Later country templates must separately version currency, utility tariffs, taxes, licensing, contracting and data/payment rules for each market. A Kenyan model is not an East Africa or South Africa compliance template.

## Delivery order and acceptance

1. **Local feasibility comparison:** implement pure customer/provider scenario calculations and a Buy vs Energy Service view with clear assumptions, downside cases and synthetic fixtures. Do not activate billing or promise savings.
2. **Approved offer workflow:** complete Catalyst cloud version/review/share persistence and live isolation/revocation proofs; then issue immutable EaaS packages to the agreed invite-only audiences.
3. **Operational pilot:** commission one site, validate imported actual readings, review statements and service events, reconcile with real bills and compare with independently checked calculations.
4. **Automate verified operations:** only after the pilot passes, add specific meter integrations, payment-provider reconciliation and reviewed invoicing, followed by authorised portfolio reporting.

The existing local software suites are useful regression evidence, not live access-control proof or independent financial/engineering certification. Current Catalyst external version sharing is unavailable; this blueprint does not change that state.

Minimum new calculation cases: zero/negative savings; no debt; no export approval; missing tariff; price escalation and reset dates; zero yield; demand below generation; storage losses and grid charging; leap-year and meter-timezone boundaries; fees/tax/credit timing; delayed collections; early termination; battery replacement/reserve accounting; end-of-term buyout; and unsupported tariff/measurement methods that block commercial issuance. Meter/billing tests must cover duplicates, gaps, out-of-order data, meter reset/rollover, corrections, stale contract versions and repeat payment notifications.

## Sources checked on 28 October 2026

- [US EPA: Solar Power Purchase Agreements](https://www.epa.gov/green-power-markets/solar-power-purchase-agreements) supports the general third-party owner/operator and energy-purchase model. US incentives and legal treatment are not Kenyan assumptions.
- [US Department of Energy: ESPC Financing Options](https://betterbuildingssolutioncenter.energy.gov/espc/financing-options) distinguishes PPA and savings-based service mechanisms and discusses measurement challenges. It does not establish Kenyan project economics or legal eligibility.
- [EPRA: Business Process](https://www.epra.go.ke/business-process) lists PPA instrument approval, electric-power undertaking licensing, solar contractor/worker licensing and mini-grid tariff application processes. This is not a determination of which permissions a specific offer requires.
- [Energy (Net-Metering) Regulations, 2024, Legal Notice 104](https://www.kenyalaw.org/kl/fileadmin/pdfdownloads/LegalNotices/2024/LN104_2024.pdf) is the official reference to review for export arrangements. Confirm the applicable current text and approvals before relying on export income.

This is a development blueprint. No EaaS calculator, contract, invitation, invoice, payment integration or deployment has been created by writing it.

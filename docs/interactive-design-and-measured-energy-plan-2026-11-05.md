# Interactive design, commissioning and measured energy

Date: 5 November 2026

Status: implementation brief with a first local energy-flow designer now implemented. See `energy-flow-development-2026-11-05.md` for its delivered scope and limits. The live LG/vendor connectors, hardened telemetry importer and model-specific commissioning worksheet remain planned. The staged water-heating Development package has not been updated with the designer, and no hosted deployment was performed for this work.

## Product direction

Give one project three connected views: Design, Commission and Operate. Engineers select equipment and review a design revision; technicians record actual configuration and commissioning evidence; clients see understandable energy flows and performance. Financiers receive only approved versions explicitly shared with them. Changing presentation must never grant access or send device commands.

The next bounded development slice should be a System energy flow view with honest scenario controls and a reliable measured-data contract. Add one real, read-only connector after verifying hardware and access. Remote device control is a later, separately reviewed feature.

## What exists in this source

- `src/utils/installerSimulation.js` and `InstallerSimulation` in `src/App.jsx`: roof/equipment placement, cable routes and installation sequence, but not an operational energy-flow solver.
- `src/utils/equipmentMatching.js`: documented checks for one selected equipment family, including string voltage/current, battery energy/power and phase constraints. The checked slice is a single-phase grid-connected residential hybrid. It must not be presented as validation of every inverter or operating topology.
- `src/utils/energyImportEngine.js` and Energy Data Import in `src/App.jsx`: file import, mapping, warnings, load profiles and suggestions routed through draft loads and Update Sizing. There is no live Solarman, SEMS or home gateway connector in the inspected source.
- Water-heating electrical demand can already prepare a load for the existing sizing workflow.

Two review findings matter before expanding these tools:

1. Installer guidance includes fixed clearances, cable cross-sections and installation thresholds. Replace universal recommendations with model-specific manual references and calculated site requirements; missing evidence must remain unverified. This assessment has not validated the cited installation standards.
2. Import cleanup derives missing energy using a single inferred interval, and profile calculations use browser-local calendar fields. Confidence also depends on coarse record/day counts. Before accepting arbitrary IoT streams, use explicit site timezone, actual interval boundaries, missing-period coverage, counter semantics and duration-weighted statistics. Existing warning text alone is not evidence of correct irregular-interval integration.

## 1. Animated system energy flow

Use an accessible SVG diagram, driven by the same scenario results as its numerical table. Provide pause, step, speed, keyboard controls and reduced-motion support. Show units and DC/AC sides. Direction and animation must stop for zero flow, unavailable devices and stale live data; labels must not rely on colour alone.

| Topology | Elements and scenarios | Required behaviour |
| --- | --- | --- |
| Off-grid | PV, charge controller or hybrid inverter, battery, AC loads; optional generator | No grid source/export path. Model battery reserve, inverter limits, unserved load and PV curtailment. Generator operation is explicit. |
| Hybrid | PV, inverter, battery, grid meter, backup circuit and ordinary circuits | Day/night, cloudy weather, tariff schedule and grid outage. Battery reserve and charge/discharge limits apply. Only a reviewed island-capable backup arrangement may supply its selected circuits in an outage. |
| Grid-tied | PV, grid inverter, meter, home/business loads and permitted export | Model self-consumption, import/export and curtailment. A conventional grid-following system stops supplying during an outage. Backup needs explicitly selected equipment/topology. |

Clicking a component should show its purpose, selected model, rating, assumptions, source document and current design checks. Include editable solar availability and load scenarios, plus a labelled 24-hour playback. An instantaneous teaching scenario must not be described as an annual yield simulation. Annual claims need timestamped weather and load data with seasonal coverage and a validated time-step model.

Keep three data modes visibly distinct: illustrative scenario, calculation from an approved design, and measured readings with source/time/quality. Animate coarse cloud readings as coarse readings; do not invent second-by-second measurements.

## 2. Calculation requirements

At a consistent AC boundary, enforce each time step:

`PV delivered + grid import + battery discharge + generator = loads served + grid export + battery charge + explicit losses`

Use DC/AC conversion efficiencies at the appropriate boundaries, once each. Track curtailed PV and unserved load separately; neither disappears into losses. Update stored battery energy with charge/discharge efficiencies and actual elapsed time. Enforce reserve SOC, capacity, inverter apparent/real power, BMS limits and model-specific grid-forming capability. Never default unknown equipment capabilities to supported.

Technical review includes cold Voc, hot Vmp/startup and MPPT windows, per-input current and short-circuit limits, usable battery capacity/temperature/age, charge/discharge power, kW versus kVA, starting surge magnitude and duration, phase balance, cable ampacity/derating/voltage drop, protection coordination, earthing and isolation arrangements. Country/utility requirements require current applicable references; this brief does not establish local compliance.

Validate with independent hand calculations and manufacturer reference cases, not only tests that duplicate the implementation. Record design version, engine version, input sources, assumptions and unresolved checks. Existing regression passes do not certify physical installations.

## 3. Technician commissioning workspace

Start with a configuration worksheet, linked to selected model, firmware, country and manual revision:

- Battery model, BMS protocol, module count and manufacturer charge/discharge limits.
- Approved operating mode, reserve SOC and time schedules.
- Meter/CT location, direction, phase association and import/export sign checks.
- Export policy, backup-circuit arrangement, actual wiring and protection evidence.
- Logger model/serial, portal association, site timezone and readings verification.

For every entry keep proposed value, observed value, reference, technician and time. Differences create review actions. Generic presets must not overwrite hardware settings. Grid protection and battery values require approved equipment/site evidence. Commissioning acceptance includes correct meter direction, energy reconciliation, BMS communications, outage/restore tests where applicable, and customer handover.

## 4. Solarman and GoodWe

Solarman documents an application/approval process and application credentials, with account, data-centre and feature permissions affecting access. GoodWe documents OpenAPI for SEMS organisation accounts and a separate third-party real-time monitoring route requiring credentials, an agreement, device whitelisting and user authorisation. Its published API overview is dated 2024; confirm the current programme and SEMS+ compatibility with GoodWe before choosing an endpoint or promising support.

Initial connector scope: retrieve authorised project/site readings, device metadata and alarms. Keep credentials server-side, restricted to the correct organisation/project, with revocation, rate limiting and last-success times. No vendor passwords or tokens in the frontend, project exports or public repository. Do not scrape private app interfaces as the supported integration contract.

Monitoring access and permission to configure an inverter are separate capabilities. Link to official commissioning tools and capture evidence first. Any later command pathway needs explicit supported commands, role checks, value bounds, approval, acknowledgement/readback, audit and failure handling.

## 5. Smart-home data for sizing

Proposed path:

`whole-site / circuit meters + selected appliance meters + supported inverter -> local gateway (for example Home Assistant) -> authenticated telemetry service -> quality checks -> sizing draft -> engineer approval`

Home Assistant supports multiple energy sources and appliance sensors; its GoodWe integration can read supported inverter families locally. Support still depends on the exact model, logger, firmware and network. A gateway can buffer data during internet loss. Arbitrary LAN addresses cannot be reached directly from the hosted Voltflow browser/server without an appropriate connector.

Store site/device/channel identity, electrical boundary, parent meter, UTC timestamp, site timezone, sample start/end, measured quantity/unit, phase, direction convention, quality and source. Distinguish instantaneous power, interval energy and cumulative counters. Handle counter resets/rollovers, duplicate or late samples, gaps and outage zeroes. Unknown periods are not zero demand. Deduplicate by source/device/channel/time, not timestamp alone across all devices.

Use the whole-site meter as a total and appliance meters as a breakdown; never add a parent meter and its children as additional demand. Grid-import readings alone are not whole-site consumption when PV or storage is active. Fast motor starting behaviour needs suitable measurements or documented surge data, because interval averages cannot establish it.

Begin with a representative 2-4 week pilot including normal weekdays/weekends and outages where available. This is a practical pilot target, not a universal sufficiency rule: seasonal businesses, heating/cooling and annual reliability need longer records or explicit seasonal assumptions. Compare recorded energy to the site meter and review occupancy, future loads and critical circuits. Produce day/night demand, simultaneous peak, critical-load energy, data coverage and uncertainty. Never silently replace an approved design with new telemetry.

Example scenario: compare night-time and daytime EV charging or heat-pump operation with identical delivered service. Quantify changed grid energy, peak power and backup requirement. Savings must come from the same time-aligned model; do not count appliance and PV savings twice.

## First pilot direction: LG smart home and energy-meter data

The user identified LG smart home and energy-meter data as the desired direction. Actual appliance and meter models, installed status, available interfaces and supported account country are still unknown. Do not treat an LG brand choice as proof that all appliances expose power or energy readings.

LG publicly offers ThinQ APIs. Home Assistant has an LG ThinQ integration using the ThinQ Connect API, requiring internet access and an account token. Its documented appliance-energy readings are historical aggregates (yesterday, this month, last month), updated each morning through the previous day. Device status events do not imply live watts. Therefore use ThinQ for supported appliance identity/status and historical breakdown, and a suitable interval/power meter for the simultaneous demand and day/night curve. A daily energy total cannot establish an appliance's startup surge or time of use.

Design the first pilot around a whole-site consumption meter, selected circuit measurements where available, and the supported LG readings. For an existing solar/storage installation, explicitly distinguish load-side consumption from grid import/export and collect generation/storage channels needed to reconcile the site. Where only utility daily/monthly energy is available, label it an energy-budget baseline, not a measured demand profile.

Start with a documented meter export if available; then support the actual meter's authorised local API, MQTT or Modbus through a gateway. The hosted frontend must not attempt direct arbitrary LAN access. Do not promise direct access to the utility's meter/customer data without a documented and authorised interface.

LG account region and exact device capabilities must be checked in the pilot. Review LG's current commercial/API terms before offering a multi-customer direct SaaS connector. A personal Home Assistant trial is not evidence of commercial redistribution rights. Home Assistant's documented ThinQ setup requests broad scopes including control; Voltflow's pilot should receive only allowlisted telemetry through a separate connector and must not inherit appliance command access or expose the LG account token.

Pilot acceptance: align all records to the same site/time window; reconcile meter energy against the supported LG device totals without summing parent and child demand; keep unmetered household consumption visible; display separate last-status and energy-through dates; never animate yesterday's LG total as a live appliance power reading. Add measured and scenario comparisons for daytime versus nighttime laundry/heat-pump operation, with service delivered and assumptions held consistent.

## Delivery order and acceptance

1. Harden the measured-data contract and remove unsupported universal installer prescriptions. Test irregular intervals, explicit timezones, meter resets, gaps, sign conventions, parent/child double counting and per-device duplicates.
2. Add energy-flow UI for the three topologies, backed by tested power/energy balance. Test grid loss, low SOC, full battery, excess PV, overload, generator absence, missing capability and no-sun operation. Include accessible static equivalents and mobile layout.
3. Add the model-linked commissioning worksheet and proposed/observed comparison. Export a draft with outstanding checks, not an automatic installation approval.
4. Connect one real read-only pilot after the user supplies actual hardware and vendor access is established. Reconcile with independent meter readings and verify project isolation, revoked access and stale data behaviour.
5. Compare predicted versus measured performance; only then consider automation and additional vendors. Pilot completion is separate from current Catalyst deployment/security gates.

## Primary references checked 5 November 2026

- GoodWe API overview (2024): https://community.goodwe.com/static/images/2024-08-20597794.pdf
- GoodWe SEMS+: https://en.goodwe.com/semsplus-series-smart-energy-management-system
- Solarman API activation notes: https://helpcenter.solarmanpv.com/portal/en/kb/articles/points-to-note-when-activating-the-api
- Solarman API help: https://helpcenter.solarmanpv.com/portal/en/kb/solarman2/solarman-business/faq/api
- Home Assistant energy: https://www.home-assistant.io/docs/energy/
- Home Assistant GoodWe: https://www.home-assistant.io/integrations/goodwe/
- Home Assistant MQTT: https://www.home-assistant.io/integrations/mqtt/
- LG ThinQ API announcement: https://www.lg.com/global/newsroom/news/home-appliance-solution/lg-opens-thinq-api-to-foster-smart-home-innovation/
- Home Assistant LG ThinQ, including energy-update timing: https://www.home-assistant.io/integrations/lg_thinq/

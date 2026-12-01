# Energy flow designer — first local version

Date: 5 November 2026

Open the local preview at http://127.0.0.1:4192/, continue/open a sample project, then choose Design > Energy flow designer. The sidebar tool search also finds it.

## Delivered

- Interactive PV-roof, inverter, battery, utility and home diagram, with flowing paths, component explanations, pause, hour stepping and day playback.
- Hybrid, off-grid and conventional grid-tied teaching scenarios. Utility outages, explicit island-capable arrangement and export assumptions.
- Editable PSH, resource percentage, starting SOC and reserve, plus optional scenario PV/inverter/storage/power capacities. No weather feed or geographic solar-position calculation is implied.
- Sequential, one-hour storage model and an inspectable AC-equivalent power balance. Zero resource, empty/full battery, power ceilings, curtailment and unmet demand are represented.
- Current appliance switches for exploration, new appliance estimates, repeatable preparation into draft loads, and the existing Update Sizing workflow. Engineer edits to an already-prepared row are preserved.
- Equipment cards reading the existing sizing outputs and linking to roof/PV, inverter, battery, protection, BOS and delivery review. Breaker ratings are deliberately unselected until engineering calculations establish them.
- Link to the existing meter-file importer and an accurate explanation of LG ThinQ's historical energy capabilities. No external device account was connected.
- Engineer/manager workspace access; existing client, finance and technician role boundaries preserved. The component explanations do not replace the restricted audience workspaces.
- Phone layout uses readable interactive component cards; desktop uses the SVG diagram. Static numbers, reduced-motion CSS, keyboard activation and text flow tables provide alternatives to motion.

## Model boundaries

This is a teaching model, not a second equipment-sizing authority. Scenario controls are temporary and do not alter stored project assumptions, hardware selections, quotes or approved revisions. Preparing added appliance rows is an explicit exception routed to draft loads, never directly to applied sizing. Use the main engineering pages for actual design changes.

Solar input is a 06:00–18:00 sine shape integrated to the entered PSH and scaled by the scenario resource percentage. The existing project PR is applied once. Actual roof azimuth, tilt, shadows, seasons and weather require a later validated resource model; the illustrated panels are symbolic, not a generated roof layout.

At each one-hour step, AC-equivalent PV availability + grid import + battery discharge equals served loads + charging + export + curtailed/clipped PV. Battery charge/discharge efficiencies are explicit 95% assumptions; storage change and losses are calculated separately. Inverter PV/load output shares its power ceiling. Grid-only loads stay off in an outage; a hybrid island supplies only designated backup circuits. Conventional grid-tied systems have no storage contribution and cannot energise during loss of grid.

The simulation starts with an entered battery SOC at midnight. A lower ending SOC means the day is consuming previously stored energy and cannot repeat indefinitely. One simulated day is not an annual savings, autonomy or reliability claim.

Load duty-adjusted energy is spread across two 12-hour windows. Diversity, actual device schedules, motor-start transients, kVA/reactive demand, phase imbalance, grid service/fault levels, generator dispatch, degradation and manufacturer dispatch/BMS curves are not resolved. A row requiring more than 12 hours in either window blocks this simplified profile instead of silently clipping its energy. Existing sizing inputs remain unchanged.

## Verification and review

The added regression suite contains 15 grouped checks, including 1,800 seeded conservation/storage-limit cases, reference cases for each topology and outage, battery reserve/efficiency, PSH integration, daily load-energy conservation, invalid input rejection, repeat preparation, preservation of edited rows and role boundaries.

Browser checks on synthetic data observed:

- PSH 5.6 -> 2.8 reduced available modelled solar energy from 10.34 -> 5.17 kWh/day.
- Conventional grid-tied outage disconnected supply and displayed 11.09 kWh/day unmet demand for the starting sample.
- A 100 W sample light with 2 day hours and 4 night hours added 0.60 kWh/day. Preparing twice left one new row. Update Sizing changed the canonical project from 11.09 -> 11.69 kWh/day and seven -> eight rows.
- Saved separately as `SYNTHETIC Energy Flow QA 2026-11-05`, preserving the earlier water-heating sample.
- 1280px desktop DOM: page client and scroll widths both 1272px. 390px phone DOM: both 382px, with readable component cards.

Browser images and observations are under `qa/energy-flow-browser-20261105/`. Playback advanced from 13:00 to 14:00; pause stopped every active path animation. The final 46-suite local regression run passed with no failures and unchanged source; the final Vite build passed. Their recorded source fingerprints match. An existing large-chunk build warning remains. Tests establish software behaviour under these model assumptions, not physical installation certification.

## Still to build

Meter interval/timezone/counter hardening, a real LG/meter pilot, manufacturer-linked commissioning values, validated roof/weather modelling, richer equipment selection and final breaker/protection calculations remain separate tasks. No claim of those integrations being active is made by this local prototype.

The previous staged package `development-water-heating-20261105` remains an earlier candidate. Do not deploy it expecting this designer. No Catalyst or Production deployment, GitHub publishing or remote equipment command was performed in this implementation.

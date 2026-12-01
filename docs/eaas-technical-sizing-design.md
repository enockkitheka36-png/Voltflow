# EaaS technical design and sizing

Prepared: 28 October 2026. Proposed engineering software design, not an implemented simulator or a performance guarantee. Complements [the commercial blueprint](energy-as-a-service-blueprint.md).

## Design objective

Select a physically compatible system and operating strategy that meet explicit service requirements at the lowest modelled lifecycle cost among the alternatives evaluated. Do not size to a repayment target and then assume the equipment can deliver the service. Report infeasibility when site, equipment, fuel or budget constraints prevent a service requirement being met.

Separate three service modes:

| Mode | Technical objective | Required evidence |
| --- | --- | --- |
| Energy savings | Serve economically useful demand with solar and optional storage | Time-aligned load, solar production and applicable tariff assumptions |
| Critical-load resilience | Maintain specified loads through defined outages | Critical-load time series, outage scenarios, actual starting battery state, inverter/battery power and islanding capability |
| Off-grid or mini-grid supply | Meet demand through seasonal resource variation | Multi-period weather/load scenarios, storage recovery, permitted backup generation and additional distribution modelling |

An energy-yield target is not a backup guarantee. A system may meet annual kWh while failing a high-power interval or an evening outage.

## Current implementation boundary

Source reviewed in the local collaboration working copy:

- `src/App.jsx` estimates PV from target daily energy, peak-sun hours and a performance ratio, with monthly site-profile screening. This is not an interval dispatch simulation.
- Hybrid backup energy currently scales daily critical energy by `backupHours / 24`. This assumes an average critical load and does not test an outage's actual start time or load peaks.
- The current annual `P90` field is annual energy multiplied by a configured `p90Factor`. This alone does not establish a statistically supported 90% exceedance yield or reliability result.
- `src/utils/energyImportEngine.js` already summarises imported interval data; `loadEngine.js` also creates a clearly labelled synthetic day/night profile. Synthetic and measured data must remain distinguishable.
- `src/utils/equipmentMatching.js` already checks a limited documented catalogue, including usable battery energy, battery power, apparent power, PV voltage/current and a site envelope. This is a foundation, not complete validation of every manufacturer combination or installation.

Preserve the existing screening calculator while the new detailed service analysis is independently tested. Do not silently relabel its outputs as contractual guarantees.

## 1. Service requirements and site evidence

Capture the promised service before selecting equipment:

- Critical circuits and permitted load shedding, operating schedules, kW/kVA peaks, motor starting and phase allocation.
- Energy target and its period; required backup windows; allowable interruptions and recovery time; explicitly defined availability and exclusions.
- Whether grid and generator support are allowed, export restrictions, fuel availability and maximum site import/export limits.
- Site coordinates, roof faces and usable area, shading/horizon evidence, ambient-temperature/altitude range, mounting and electrical constraints.
- Planning horizon, load growth, battery/inverter replacement policy and end-of-life service target.

Retain actual bills, meter/log files, source units, sample interval, timezone, coverage, gaps and review status. A short or incomplete sample is not a full-year observation. Demand, weather and tariffs must use aligned local periods; retain original timestamps and source metadata.

Use clearly labelled synthetic profiles for early estimates. Do not silently fill missing data with zero or substitute a generic profile when issuing a performance commitment.

## 2. Resource and generation model

Import source-backed hourly solar/weather data for the selected location and roof geometry, retaining dataset, period, orientation, tilt, source settings and retrieval date. PVGIS provides hourly solar and PV-output data; validate its selected model and mounting assumptions against the project.

Account consistently for shading, soiling, temperature, inverter clipping, wiring and conversion losses, downtime and degradation. Choose and document AC/DC reference boundaries. If an imported PV-output series already includes a loss, do not apply it again in Voltflow.

Use actual month lengths and time-step duration. Typical-year data supports a representative scenario, not a probability distribution or a record of actual site operation. Use multi-year resource data and an explicit uncertainty method before presenting statistical exceedance claims.

## 3. Time-step energy balance and dispatch

At each interval, determine load served, direct PV use, battery charge/discharge, grid import, generator output, export, curtailment and unserved critical/non-critical energy. Balance each AC/DC node with its conversion losses; energy must not be created or counted twice.

For a simple storage model with stored energy and charging/discharging power referenced to a common external boundary:

`stored energy next = stored energy now + charge power x charge efficiency x interval hours - discharge power x interval hours / discharge efficiency`

Add explicit standby/self-discharge terms if supported. Efficiency definitions must match the chosen boundary. Enforce state-of-charge limits, charge/discharge power, inverter/BMS limits, temperature limits and available capacity at the selected age. Prevent simultaneous charging/discharging or importing/exporting as an artificial optimisation shortcut.

Implement a deterministic, documented control policy first: serve loads, maintain the contracted backup reserve, then allocate permitted surplus according to the chosen service mode. Battery arbitrage must not silently consume backup reserve. Do not use knowledge of a future outage or future weather in normal operating decisions unless that forecast is explicitly modelled.

Hourly energy simulation is the first planning resolution. Where 15-minute load data exists, retain it for peak and scheduling analysis. Neither interval resolves motor starting, transfer transients or protection operation; use separate equipment evidence and engineering checks for those.

## 4. Battery, inverter and PV selection

Battery sizing must satisfy both energy duration and instantaneous power. Include operating reserve, temperature, permitted state-of-charge range, degradation and the promised end-of-life capacity. Check charging power and whether the system can recharge before the next plausible outage.

Illustrative night-outage energy check only: a constant 2 kW critical load for six hours requires 12 kWh delivered AC. If capacity is quoted as nominal DC, allowed discharge fraction is 0.8, retained capacity at the design age is 0.8 and DC-to-AC discharge efficiency is 0.9, nominal capacity is at least `12 / (0.8 x 0.8 x 0.9) = 20.83 kWh`. This assumes a full starting state of charge, no additional reserve, no standby losses and no solar contribution. It is not a product recommendation. If a datasheet quotes usable energy, do not deduct its included discharge limitation again.

Separately verify inverter continuous kW and kVA, phase imbalance, short-term overload duration, motor starting, islanding/grid-forming and black-start behaviour, transfer time and battery output at the relevant voltage and state of charge. A larger battery energy rating does not establish sufficient discharge power.

PV selection must meet roof and mounting constraints, cold open-circuit voltage, hot operating voltage/MPPT range, operating/short-circuit current limits, string configuration and permitted DC-to-AC loading. Manufacturer compatibility, firmware, regional approvals and warranty conditions need traceable evidence. Protection, earthing, cable/thermal calculations and structural assessment remain qualified design tasks.

## 5. Resilience and lifecycle stress tests

First simulate normal operation to establish battery state. Start outages at different times across the load/weather record, including evening peak, poor-solar sequences and high-load periods. Test operation at the selected service age and after plausible component outages. A full-battery test is a separately labelled best-case scenario, not the default reliability result.

Report unserved critical energy, maximum unmet critical power, intervals with unmet load, time to reserve depletion, recharge time and which tested outage starts pass the defined service requirement. State the sample period and scenarios. The fraction of tested starts that passes is not automatically a real-world outage-survival probability.

Define availability's service boundary, denominator, exclusions and treatment of missing telemetry. Do not infer a contractual 99.9% availability claim from annual solar yield or a single outage test. Model redundancy only where the service requirements call for it, then test the relevant component failures.

## 6. Scenario search and decision

Start with a bounded search of valid catalogue combinations: module/string counts, inverter options, battery units and permitted generator options. Simulate the same evidence and controls for every candidate. Rank feasible results by lifecycle cost and show energy, reliability, emissions and cost trade-offs. Label the result the best of evaluated candidates, not a proven global optimum.

Treat contract revenue and customer affordability as a second-stage evaluation of technically feasible systems. When a service price cannot support maintenance, replacement and the required reliability, show the conflict; do not silently reduce the physical service level.

Keep computation outside the interactive rendering path, with progress/cancellation, bounded input sizes and deterministic calculation versions. A future optimiser or external modelling API must be benchmarked against the same fixtures and local assumptions before use.

## Specialist extensions

- **Residential EV charging:** add arrival/departure, required charging energy, charger/vehicle limits, phase and site-import limits. Schedule flexible charging around household critical loads and test whether each departure target is met. Do not assume every charger operates at maximum power simultaneously.
- **Mini-grids:** add customer/anchor profiles, growth, feeder losses, voltage constraints, phase balance, metering, load shedding and protection studies. Single-site dispatch is not distribution-network validation.
- **Repair/reuse:** use measured state of health and permitted manufacturer compatibility/warranty evidence. Do not treat nameplate capacity or an undocumented repaired battery as verified usable capacity.

## Outputs and release evidence

Create a technical service report tied to the reviewed design/hash and model version: service requirements, evidence quality, equipment and compatibility checks, interval energy flows, battery state, import/export limits, tested outages, ageing assumptions, unmet demand, exclusions and outstanding engineering reviews. Make the client view understandable while retaining reproducible detail for authorised technical review.

Minimum implementation tests:

1. Energy conservation across intervals and converter boundaries; no negative storage or excess discharge/charge power.
2. No-solar, no-grid, no-battery, zero-load and infeasible-service cases; missing data fails visibly.
3. Identical daily kWh with different load timing produces different backup results where appropriate.
4. Repeated outages and reserve-policy tests, including a partially charged starting battery.
5. Published nominal versus usable battery capacity and one-way versus round-trip efficiency tests.
6. Peak kW/kVA/starting checks separate from kWh sufficiency.
7. End-of-life/temperature capacity, replacements, leap-year/timezone boundaries and source-loss duplication tests.
8. Independently calculated benchmark cases and selected REopt comparisons using matched inputs; differences are investigated rather than waived.
9. Pilot commissioning and actual-data reconciliation before any live service guarantee.

The existing 42 local regression suites passed for the preceding workspace changes. They do not test this proposed simulator, which has not been implemented.

## Primary references

- [European Commission JRC: PVGIS hourly data](https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/pvgis-5-tools/hourly-radiation_en): hourly resource and PV-output series, metadata, units and model assumptions.
- [REopt: Resilience inputs](https://www.nlr.gov/reopt/curriculum/videos/reopt-lite-tutorial-module-4-text): critical-load profiles, outage start and duration, peak-load outage scenarios and generator options.
- [REopt: User guides](https://www.nlr.gov/reopt/curriculum/user-guides): detailed load, tariff, resilience, API and international-location guidance. REopt assumptions require adaptation and checking for the Kenyan project.
- [Sandia: Optimal DER Portfolio Design](https://energy.sandia.gov/wp-content/uploads/2022/08/SNL-Optimal-DER-Portfolio-Design-Final-Report_SAND2022-11264_Final-Version.pdf): distinguishes storage power/energy capacity and charge/discharge efficiency accounting. Its example performance and cost values are not adopted as Voltflow defaults.

# Water heating and heat pumps - Development candidate

## Implemented scope

Voltflow now has an engineering workspace at **Design > Water heating & heat pumps**. The first version models domestic and commercial hot water. Space heating, cooling, swimming pools, refrigerant selection and a manufacturer equipment catalogue are outside this version.

The module is disabled on existing projects until explicitly enabled. Its inputs survive project save/open and JSON round trips. Active thermal inputs and the module calculation version enter the design revision hash; disabled defaults do not change legacy design hashes. Client, finance and field accounts do not gain access to the sizing workspace.

### Demand and equipment

- Delivered-water demand and peak draw are entered at the point-of-use temperature. Incoming, delivery and storage temperatures are distinct.
- Useful heat is litres x 4.186 x temperature rise / 3,600, in kWh thermal. Water density is approximated as 1 kg/L. Tank/distribution heat loss is an explicit percentage uplift on useful heat.
- Mixing temperatures and usable storage fraction determine usable stored heat and the tank volume needed without peak-period recovery. Required heater output covers both daily recovery and any peak shortfall after stored heat.
- Heat-pump electricity is thermal demand divided by entered COP. COP and thermal output must describe the same ambient and water-temperature conditions. Maximum electrical input includes the integral booster; circulation/control energy and starting demand are separately accounted for. Electrical phase remains unknown until reviewed in Load Assessment.
- Solar sizing uses twelve user-entered monthly mean daily irradiation values on the collector plane and a net collector-loop efficiency. A design-month solar target produces an estimated collector aperture area. Zero design-month irradiation never produces an invented finite area.
- Each month's usable solar heat is capped at thermal demand. Residual heat is supplied by electric resistance or a heat pump. Backup heat output must meet the no-sun recovery/peak requirement even when the mean solar month looks adequate.

The three options are heat pump, solar thermal plus electric backup, and solar thermal plus heat pump. The comparison baseline is an existing electric resistance heater.

### Electrical integration

The planner prepares one stable-ID row in draft loads. Users explicitly select existing heaters being replaced; unrelated loads remain. Preparing again replaces the planner row. Changes take effect through the existing **Update Sizing** action.

Grid-only rows stay outside PV/battery sizing. Direct solar offset requires daytime operation. Backup integration requires a no-sun electrical demand basis. Worst-month means and annual averages remain available for other planning comparisons. Equivalent electrical run hours preserve energy but do not simulate hourly dispatch.

Changed demand, ratings, timing or supply cannot leave an inconsistent applied row marked ready. Pricing/proposal readiness is held until the row is reconciled and committed. EV charging and mini-grid projects use aggregate demand, so the module does not claim that an appliance row changes those aggregate totals automatically.

### Costs, quotes and reports

No Kenya tariff or supplier price is invented. Users enter a reviewed electricity price, with an optional explicit copy from the project's price assumption. Annual operating costs use that flat price and the entered operating days. Days are distributed across a fixed 365-day reference year using calendar-month weights.

An optional installed water-heating package is added once to the existing project quote, with explicit KES pricing, package reference and tax treatment. Existing contingency and tax are applied through the canonical quote engine. Missing pricing evidence or a non-KES project quote blocks inclusion. The package should exclude PV costs already quoted elsewhere.

Water-heating energy savings stay separate from PV savings; they are not silently added to PV cash flows. Simple water-heating payback excludes tax, maintenance, financing and PV effects. Combined project economics require separate review.

On-screen proposals, copied proposal text, quotation/full PDFs and audience reports include a thermal summary. Commercial exports recheck the thermal/load/pricing conditions. Water-heating quotation PDFs are labelled **Draft estimate**.

## Validation evidence

- All **45 local regression suites** passed on Node 22, including **22 grouped water-heating checks**. The records are `qa/regression-context.json`, `qa/regression-summary.json` and `qa/water-heating-results.json`.
- Independent hand calculations cover heat demand, mixing/storage, COP, month-weighted solar contribution, no-sun backup, auxiliaries and collector area. Integration checks cover duplicate/replacement handling, stale loads, quote totals, revision hashes, old-project compatibility, report gates and actual save/open normalization.
- Browser checks on the synthetic project confirmed live recalculation, collector-area application, no-sun backup selection, one row after repeated preparation, Update Sizing and local save/open after a preview restart. The saved record had seven loads and restored 250 L/day, COP 3, 14.63 m2 collectors, a June irradiation of 1 kWh/m2/day and backup/no-sun settings.
- At a 390 px mobile breakpoint, the page had no horizontal overflow and the fields/results fit. Comparison tables scroll within their own container. Screenshot: `qa/water-heating-browser-20261105/mobile-demand-results.png`.
- The synthetic quotation and engineer report were generated and all four rendered pages inspected. The added water-heating section and package line were readable. The final draft-label correction is included in the final automated check/build records.
- A subsequent manual browser attempt to add another replacement heater was interrupted by browser-control timeouts. That additional manual scenario is not recorded as passed; replacement and idempotency still have local regression coverage.

These are software and synthetic-browser checks. They are not field validation, manufacturer approval, hydraulic design certification, a cloud save/recovery proof or an ordinary-user isolation proof.

## Limits and next verification

The solar model is a monthly mean balance, not an hourly stratified-tank or weather simulation. Capping daily mean solar heat does not prove that actual draw timing or cloudy days can be served. COP is an entered operating-point assumption rather than a temperature-dependent annual performance curve. Real site measurements and supplier data are needed before equipment selection or a customer commitment.

Final review includes actual draw schedules, cold-condition performance, storage/stratification, hygiene, mixing/scald and pressure protection, plumbing, water quality, roof loading, airflow, service capacity and start current. No local permit or compliance approval is granted by the software.

For an external pilot, benchmark a measured household and a measured hospitality/institutional site against equipment supplier calculations. Preserve the source data, temperatures, weather basis and differences in the validation record.

## Hosting status

Final tested source fingerprint: `bbd7ec7c24c083d019922d7a03395eaa455a6b8eb90775fef4675a77057658c9`. The matching local-demo and Catalyst builds passed; the 5 November source-pattern scan found no matches and both dependency audits reported zero known vulnerabilities. These scans are bounded software checks, not a comprehensive security assessment.

The isolated package is `../development-water-heating-20261105/` relative to this working source root. Its release manifest records 19 client files and 8 function source/configuration files. All 27 recorded hashes were rechecked with zero mismatches, and the existing hosted sign-in homepage and app redirect were preserved. Installed function dependencies follow the pinned lockfile.

This batch prepares a local Development candidate. It does not establish a successful hosted deployment. The previous Evidence/AuditEvents schema/permission repair was applied in Development on 2 November; the prepared Node 22 function and matching client still require an observed rollout and real-user tests. The deployment package deliberately leaves `VOLTFLOW_EVIDENCE_PROTOCOL` unset until the live schema, permissions, authentication rule and bucket settings are verified. Production approval remains false.

References: [EMSD solar water-heating sizing procedure](https://re.emsd.gov.hk/english/solar/solar_wh/solar_wh_ac.html), [ENERGY STAR heat-pump water-heater technical guide](https://www.energystar.gov/sites/default/files/2024-07/ENERGY%20STAR%20Heat%20Pump%20Water%20Heater%20Technical%20Guide%20508C.pdf), [PNNL solar water-heating systems](https://www.pnnl.gov/projects/om-best-practices/solar-water-heating-systems).

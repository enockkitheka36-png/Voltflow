# Technical installation design and animation

Implemented 5–6 November 2026 in the isolated local working copy.

Open http://127.0.0.1:4192/, load a sample project, then choose Design > Installation design & walkthrough. The Energy flow designer also links to it. Use Animate installation, Next/Previous stage, or Show full design. Actual size and zoom make the schematic readable without overflowing the page.

## Delivered scope

Eight presentation stages reveal survey/set-out, roof modules, PV strings and DC protection, inverter/battery placement, battery power and BMS, AC/utility distribution, protective bonding and surge paths, then monitoring/commissioning review. This is a design explanation, not a safe work or energisation procedure. Playback does not record evidence, mark installation complete or change project settings.

The functional single-line concept has separate PV DC, battery DC, AC, protective-bonding/SPD and communications layers. BMS and meter/monitoring data are distinct from power paths. SPD connections are shunts to the protective-bonding bar. No neutral bond or PV/battery-pole earth connection is specified. Bonding paths are routed outside unrelated equipment boxes, with a geometry regression guard. Crossings without junction dots are explicitly labelled as unconnected.

The drawing follows the actual supported project topology. Conventional grid-tied systems omit battery/backup distribution; off-grid systems omit utility, grid meter and ordinary-grid branches. Unsupported specialist topologies do not silently become hybrids.

## Technical schedules and checks

- Applied module count is reconciled with the actual string rows. Stale schedule totals do not establish consistency.
- Each string shows module count, roof face, MPPT, estimated cold Voc, STC Vmp, reviewed hot Vmp where available and module currents.
- Cold Voc is recalculated from current module/minimum-temperature inputs, preserving a real 0°C entry. Supported module tolerance is included when documented; unknown references remain unverified.
- Duplicate identities, invalid MPPTs, per-input string counts, unequal parallel strings, selected-equipment mismatches and some documented current/voltage conflicts are visible. These checks supplement rather than replace the full equipment validation.
- Cable rows display entered section, route, existing current and correctly converted voltage-drop percentages. A changed sketch route withholds a mismatched older voltage-drop result.
- Known BMS-current, cable-ampacity and existing planning voltage-drop conflicts are carried into the review list.
- Existing BOS quantities are available as planning material lines. Catalogue descriptions do not establish device ratings, suitability, procurement availability or local approval.
- Breaker/fuse ratings, pole counts, RCD requirements, SPD selection, fault duty, discrimination, earthing arrangement and conductor installation conditions remain engineering selections. They are not invented by the animation.

## Export and accessibility

The UI includes full-draft SVG and technical CSV downloads. SVG exports retain draft labels and include layers hidden during exploration. CSV cells protect formula-like text. Component explanations and stage buttons support keyboard input. Reduced-motion preferences disable automatic playback and drawing animation; the stage controls and schedules remain available.

The full SVG downloaded through the UI on 5 November was parsed as valid XML without executable elements. The current React component was also rendered outside the browser into a synthetic example with full SVG, PNG, CSV and eight presentation frames. A derived animated GIF lets the user inspect the stage progression independently of the browser connection. This example deliberately includes BMS-current and DC-drop conflicts and is not a real customer design or an equipment recommendation.

## Validation and remaining runtime checks

The added regression suite has 16 grouped checks covering scope/topology, numerical input handling, string/MPPT coherence, physical-domain separation, bonding-path geometry, percentages, route staleness, known failures, export escaping, bounded rendering and role access. Standard regression/build records are under `qa/`; current source, build and test fingerprints must agree before any release claim.

Final local validation on 6 November: all 47 suites passed with unchanged source, the build passed, and the current component render passed without title/hydration warnings. The synthetic animation contains eight distinct presentation stages at 1240 × 735, lasting 21.8 seconds per loop. The existing large JavaScript-chunk build warning remains. Exact provenance and browser-check limitations are recorded in `qa/installation-preview-20261106/final-validation.json`.

Browser observations on 5 November confirmed the route, schedules, full-design reveal and SVG download for the existing synthetic project. On 6 November, the preview server was restarted and returned HTTP 200, but the browser automation repeatedly failed to attach a webview. Automatic playback/pause, layer toggles, zoom, mobile layout and CSV-download runtime verification therefore remain pending. Component rendering and the GIF preview do not replace these browser checks.

## Files and artifacts

- UI: `src/components/InstallationDesigner.jsx` and `.css`.
- Read-only design model/export schedule: `src/utils/installationDesign.js`.
- Regression: `scripts/installation-design-regression.mjs`.
- Source-rendered synthetic example: `qa/installation-preview-20261106/`.
- Earlier browser-exported sample: `qa/installation-browser-20261105/`.

Current local source includes the earlier energy-flow and water-heating work. The previously staged `development-water-heating-20261105` package is an older candidate and has not been updated with these installation/energy-flow features. No Catalyst/Production deployment, GitHub publication or hardware command was performed for this work.

## Reference boundary

GoodWe ES/SBP G2 manual search excerpts were reviewed as an example of model/regional variation, especially separate on-grid/backup arrangements and neutral/PE requirements. The public PDF URL could not be fully parsed by the web tool, so no precise protective-device ratings, pinouts or country settings were adopted from it. The example link in the UI is not evidence that the project's unspecified hardware is a GoodWe system. The actual selected manufacturer manuals and approved local design must supply those details.

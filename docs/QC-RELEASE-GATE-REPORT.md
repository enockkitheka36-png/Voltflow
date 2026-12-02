# Voltflow — Pre-Release QC / Release-Gate Report

**Date:** 2026-12-02
**Build under test:** live Development deployment (`project-rainfall-941921258.development.catalystserverless.com`), app bundle `index-BBW5_sjQ.js`, CSS `App-DJaJBEuq.css`
**Scope:** Adversarial engine testing, live end-to-end flow on the real deployment, real-backend persistence verification, security spot-checks. This is a *pre-pilot* gate, not a full production certification (see "Coverage gaps" for what still must be run).

---

## Verdict: 🟢 GO for controlled pilot — 1 security fix applied, 3 low-severity items remain

The calculation engine is robust and correct under extreme/adversarial input, the live create→save→reload loop works against the real Catalyst backend with correct ownership, and the name field is injection-safe in the web UI. No release-blocking defects were found. One verified CSV formula-injection gap (R1) was **fixed during this session**; the remaining items (F1–F3) are hardening, not blockers.

---

## 1. Adversarial engine testing (automated)

Harness bombarded the **real** `src/utils` engine modules with 425 extreme/degenerate/malicious cases: `0, -0, -1, NaN, ±Infinity, 1e12, 1e-12`, nulls, wrong types, empty/huge arrays, strings-for-numbers.

| Target | Cases | Result |
|---|---|---|
| `billEstimate` (bill → kWh) | 90 | ✅ finite & correct; `10000 KES @25` → `320 kWh/mo` |
| `loadEngine.summarizeLoads` | 66 | ✅ no NaN; throws on `null`/string (see F1) |
| `quoteEngine.calculateQuote` | 36 | ✅ rejects bad money inputs with clear errors; `2×1000 +VAT` → `2320` |
| `paybackScenarios` | 47 | ✅ **division-by-zero guarded**: 0 savings → `{years:null, viable:false}`, never Infinity |
| `energyFlow` (simulation) | 36 | ✅ no NaN; throws on `null` config (F1) |
| `electricityTariff` | 12 | ✅ finite |
| `batterySelection` | 6 | ✅ |
| `boreholeEngine` (hydraulics) | 55 | ✅ finite; positive power for real duty point |
| `installationDesign` | 6 | ✅ |

**Result: 0 NaN/Infinity leaks, 0 unphysical outputs, 0 crashes on valid data across 425 cases.** All "throws" were the engine correctly rejecting garbage (desirable for a financial tool).

## 2. Local regression suites

`npm run check:local` → **50/50 suites pass** (re-run 4× during this session, including after each fix). Covers workflow, sizing, delivery, commercial correctness, evidence lifecycle, tariff, role workspaces, predeployment gate, and more.

## 3. Live end-to-end on the real deployment

Drove the deployed app via browser automation as the signed-in admin:

- ✅ Wizard (5 steps: Client → Site → Objective → Load source → Create) completed and created a project.
- ✅ **Extreme-input stress:** entered a **5,000,000 KES/month** bill on a *Residential* site (≈200,000 kWh/mo — physically absurd). Engine produced a large but **finite, internally-consistent** system (~782 kW PV, 6,060 kWh/day). **Zero `NaN`/`Infinity`/`undefined` rendered anywhere in the UI.**
- ✅ **No console errors** during the flow.
- ✅ **XSS probe:** client name set to `… <img src=x onerror=window.__xss=1> …` — **did not execute** (`window.__xss` never set). React escapes on render.

## 4. Real-backend persistence (authoritative)

- ✅ Save → full page reload → saved-projects panel shows **"1 project"** (loaded cold from Catalyst).
- ✅ Confirmed directly in the Catalyst **DataStore** `Projects` table: `ROWID …089001`, `CREATORID …020002` (correct app-user owner), `RevisionNo 1`, compressed `gz:` snapshot, `Snapshot2 null`.
- ✅ Stored XSS payload sits in the DB as **inert text** (not executed).

---

## Findings & recommendations

| ID | Sev | Finding | Status |
|---|---|---|---|
| **R1** | Low (verified) | Export injection audit: **PDF safe** (jsPDF `.text()` renders literal text, no HTML execution). **`installationScheduleCsv` safe** (already guards `=+-@`). **`procurementRowsToCsv` was NOT guarded** — free-text `supplier`/`item` like `=1+1` would execute in Excel. | ✅ **Fixed this session** — added the same formula-injection guard to `procurementRowsToCsv`. Residual: eyeball the proposal PDF once with a hostile name to confirm layout (not a security risk). |
| **F1** | Low | A few engine fns (`summarizeLoads`, `simulateEnergyDay`, `solveFlowStep`, `computePaybackScenarios`, `deriveBatterySelection`) throw a raw `TypeError` on `null` instead of a graceful guard. UI passes structured objects, so low impact. | Add `value ?? default`/array guards so bad data degrades gracefully. |
| **F2** | Low (UX/trust) | No sanity warning when a site's inputs imply an impossible system (782 kW on a "Residential" home). Engine faithfully sizes nonsense. | Add a soft warning when implied size is wildly out of band for the chosen site type. |
| **F3** | Minor (UX) | Wizard Step 3 "Next" is correctly disabled until an objective is picked, but nothing tells the user *why*. | Add a one-line hint ("Choose an objective to continue"). |

## Coverage gaps (must run before full production)

- **DB-backed security suites** (tenant isolation, revision immutability, evidence storage, audit trail, access revocation) require a live Supabase DB and were **not run** in this environment. Run them against the real DB.
- **Evidence upload (Stratus):** the `voltflow-evidence-control` function is not deployed yet — live evidence upload/verify is unverified.
- **Concurrency/conflict:** revision-conflict handling is unit-tested but not live-tested (two tabs editing the same project).
- **Export rendering** (R1), **mobile/responsive & accessibility**, and **load/performance with many projects/large snapshots** were not exercised live this session.

## Test artifact to clean up

This campaign created one real project row in the Development DataStore named `QC "Müller" & Sons <img …> 🌞` (`ROWID …089001`). Recommend deleting it before the pilot.

import fs from "node:fs";
import { sourceManifest, scanSourceSecrets, sha256 } from "./lib/buildProvenance.mjs";

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const root = process.cwd();
const manifest = sourceManifest(root);
const secrets = scanSourceSecrets(root, manifest);
const regression = readJson("qa/regression-context.json");
const results = readJson("qa/regression-summary.json");
const build = readJson("dist/voltflow-build.json");
const audit = readJson("qa/dependency-audit.json");
const lockHash = sha256(fs.readFileSync("package-lock.json"));
const expectedSuites = Array.from(JSON.parse(fs.readFileSync("package.json", "utf8")).scripts["test:all"].matchAll(/npm run ([\w:-]+)/g), (match) => match[1]);
const testMatches = !!regression && regression.sourceUnchanged === true && regression.sourceFingerprint === manifest.sourceFingerprint
  && regression.failed === 0 && regression.suites === expectedSuites.length && Array.isArray(results)
  && results.length === expectedSuites.length && expectedSuites.every((name, index) => results[index]?.name === name && results[index]?.exitCode === 0);
const auditAge = audit ? Date.now() - Date.parse(audit.checkedAt) : NaN;
const auditCurrent = !!audit && audit.lockfileSha256 === lockHash && Number.isFinite(auditAge) && auditAge >= 0 && auditAge <= 86400000
  && audit.report?.auditReportVersion === 2 && Number.isInteger(audit.report?.metadata?.vulnerabilities?.total);
const report = {
  schemaVersion: 1, assessedAt: new Date().toISOString(), sourceFingerprint: manifest.sourceFingerprint,
  checks: {
    regressions: { status: testMatches ? "PASS" : "MISSING_OR_STALE", expectedSuites: expectedSuites.length },
    build: { status: build?.sourceFingerprint === manifest.sourceFingerprint ? "PASS" : "MISSING_OR_STALE", configuredProvider: build?.configuredProvider || null },
    dependencyAudit: { status: auditCurrent ? audit.report.metadata.vulnerabilities.total === 0 ? "PASS" : "FINDINGS" : "MISSING_OR_STALE", counts: auditCurrent ? audit.report.metadata.vulnerabilities : null },
    sourceSecretScan: secrets,
  },
  liveChecks: "NOT_EXECUTED: current-build ordinary-user isolation, private evidence, recovery, server-controlled review/sharing and independent real-project validation remain separate requirements.",
  releaseApproval: false,
};
report.localSoftwareChecksPassed = testMatches && report.checks.build.status === "PASS" && report.checks.dependencyAudit.status === "PASS" && secrets.status === "NO_MATCHES";
fs.mkdirSync("qa", { recursive: true });
fs.writeFileSync("qa/predeployment-manifest.json", JSON.stringify(manifest, null, 2));
fs.writeFileSync("qa/predeployment-preflight-results.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.localSoftwareChecksPassed ? 0 : 1;

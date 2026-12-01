import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { sourceManifest } from "./lib/buildProvenance.mjs";

const root = process.cwd();
const startedAt = new Date().toISOString();
const before = sourceManifest(root).sourceFingerprint;
const configuration = JSON.parse(fs.readFileSync("package.json", "utf8"));
const names = Array.from(configuration.scripts["test:all"].matchAll(/npm run ([\w:-]+)/g), (match) => match[1]);
const results = [];
fs.mkdirSync("qa", { recursive: true });
fs.writeFileSync("qa/regression-results.txt", "");
for (const name of names) {
  const command = configuration.scripts[name];
  if (!/^node scripts\/[\w-]+\.mjs$/.test(command)) throw new Error(`Unsupported local regression command: ${name}`);
  const execution = spawnSync(process.execPath, [command.slice(5)], { encoding: "utf8", timeout: 180000 });
  const output = `${execution.stdout || ""}${execution.stderr || ""}`;
  fs.appendFileSync("qa/regression-results.txt", `\n=== ${name} ===\n${output}`);
  results.push({ name, exitCode: execution.status, assertions: Array.from(output.matchAll(/(?:^|\n)\s*PASS:/g)).length });
  console.log(`${name}: ${execution.status === 0 ? "PASS" : "FAIL"}`);
}
const after = sourceManifest(root).sourceFingerprint;
const failed = results.filter((result) => result.exitCode !== 0);
fs.writeFileSync("qa/regression-summary.json", JSON.stringify(results, null, 2));
fs.writeFileSync("qa/regression-context.json", JSON.stringify({ schemaVersion: 1, startedAt, completedAt: new Date().toISOString(), sourceFingerprint: before, sourceUnchanged: before === after, suites: results.length, failed: failed.length }, null, 2));
console.log(`\n${results.length} suites; ${failed.length} failing. Source ${before === after ? "unchanged" : "changed during tests"}.`);
process.exitCode = failed.length || before !== after ? 1 : 0;

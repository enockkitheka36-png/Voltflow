import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const sourceEntries = ["src", "public", "api", "server", "catalyst-functions", "index.html", "package.json", "package-lock.json", "vite.config.js", "scripts"];
export const sha256 = (value) => createHash("sha256").update(value).digest("hex");

export function sourceManifest(root) {
  const files = [];
  const visit = (relative) => {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) return;
    const details = fs.lstatSync(absolute);
    if (details.isSymbolicLink()) throw new Error(`Source provenance does not follow links: ${relative}`);
    if (details.isDirectory()) {
      for (const name of fs.readdirSync(absolute).sort()) {
        if (name !== "node_modules" && name !== ".git" && !name.startsWith(".env")) visit(path.join(relative, name));
      }
      return;
    }
    if (!details.isFile()) return;
    const bytes = fs.readFileSync(absolute);
    files.push({ path: relative.replaceAll("\\", "/"), bytes: bytes.length, sha256: sha256(bytes) });
  };
  for (const relative of sourceEntries) visit(relative);
  files.sort((left, right) => left.path.localeCompare(right.path, "en"));
  return { sourceFingerprint: sha256(JSON.stringify(files)), files };
}

export function scanSourceSecrets(root, manifest) {
  const findings = [];
  const patterns = [
    ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
    ["anthropic-key", /\bsk-ant-[A-Za-z0-9_-]{32,}/],
    ["openai-key", /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/],
    ["aws-access-key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
    ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ];
  for (const file of manifest.files) {
    if (!/\.(?:[cm]?js|jsx|json|html|css|pem|key)$/i.test(file.path)) continue;
    const lines = fs.readFileSync(path.join(root, file.path), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const [kind, pattern] of patterns) if (pattern.test(line)) findings.push({ path: file.path, line: index + 1, kind });
    });
  }
  return { status: findings.length ? "FINDINGS" : "NO_MATCHES", scope: "Pattern scan of selected source files; not a comprehensive security or history audit.", findings };
}

function declaredVersion(root, relative, name) {
  const source = fs.readFileSync(path.join(root, relative), "utf8");
  return source.match(new RegExp(`export const ${name}\\s*=\\s*["']([^"']+)["']`))?.[1] || "not-recorded";
}

export function buildProvenancePlugin(root) {
  let initialFingerprint;
  let provider = "local-demo";
  return {
    name: "voltflow-build-provenance", apply: "build",
    configResolved(config) {
      provider = String(config.env.VITE_VOLTFLOW_PROVIDER || "local-demo").trim().toLowerCase();
      if (!["local-demo", "catalyst", "supabase"].includes(provider)) throw new Error("Unknown Voltflow provider in the build configuration.");
    },
    buildStart() { initialFingerprint = sourceManifest(root).sourceFingerprint; },
    generateBundle() {
      const manifest = sourceManifest(root);
      if (manifest.sourceFingerprint !== initialFingerprint) throw new Error("Voltflow source changed during the build. Rebuild the reviewed source.");
      this.emitFile({ type: "asset", fileName: "voltflow-build.json", source: JSON.stringify({
        schemaVersion: 1, builtAt: new Date().toISOString(), sourceFingerprint: manifest.sourceFingerprint,
        sourceFileCount: manifest.files.length, configuredProvider: provider,
        runtimeProviderPolicy: "Catalyst hosting selects the Catalyst provider; other origins use the configured provider.",
        applicationVersion: declaredVersion(root, "src/utils/schemaMigration.js", "APP_VERSION"),
        calculationVersion: declaredVersion(root, "src/utils/designRevision.js", "DESIGN_CALCULATION_VERSION"),
        releaseApproval: false,
      }, null, 2) });
    },
  };
}

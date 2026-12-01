import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document } from "yaml";
import { ConfigError } from "./load.ts";
import type { Catalog } from "./types.ts";

/** Contexts of the bundled catalog, for help text. `init` and `check` validate against the catalog actually loaded; a test keeps this list in sync. */
export const KNOWN_CONTEXTS = [
  "nextjs",
  "express-fastify",
  "graphql",
  "multi-tenant",
  "uploads",
  "webhooks",
  "cookies",
  "jwt",
  "api-keys",
  "oauth",
  "container",
  "decisions",
] as const;

export interface InitOptions {
  root: string;
  project: string;
  contexts: string[];
  force?: boolean;
}

export function buildBaseline(catalog: Catalog, project: string, contexts: string[]): string {
  const doc = new Document({
    version: 1,
    project,
    contexts,
    max_evidence_age_days: 180,
    controls: catalog.controls.map((control) => {
      const applicable = control.applies === "always" || contexts.includes(control.applies);
      if (!applicable) return { id: control.id, status: "NA" };
      return control.verify_type === "evidence"
        ? { id: control.id, status: "FAIL", evidence: "", evidence_date: "" }
        : { id: control.id, status: "FAIL", verifier: "" };
    }),
  });
  doc.commentBefore = [
    " Groundwork baseline: one entry per catalog control.",
    " status: PASS | FAIL | NA | EXCEPTION. Severity comes from the catalog and can't be overridden here.",
    " PASS needs a verifier (test file, ci:<workflow>[/<job>], semgrep:<rule-id>) or, for evidence controls, evidence + evidence_date.",
    " NA on an applicable control needs a checkable justification. EXCEPTION needs a human-approved entry in exceptions.yaml.",
    " Run `groundwork check` locally; CI runs it on every PR.",
  ].join("\n");
  return doc.toString({ lineWidth: 0 });
}

export const EXCEPTIONS_TEMPLATE = `# Risk acceptances. Claude may draft an entry; only a human may approve it.
# Each entry lasts at most 90 days. CI fails on expired or AI-approved entries.
#
# - control: DB-BAK-01
#   risk: Restore test not yet performed on the new cluster.
#   compensating_control: Daily logical dumps verified by checksum.
#   owner: Jane Doe
#   approver: Jane Doe
#   created: 2026-01-10
#   expires: 2026-03-10
exceptions: []
`;

export const FLAGS_TEMPLATE = `# Feature flags are for rollout only. Each lives at most 30 days, then becomes code or is deleted.
#
# - name: new-checkout
#   owner: Jane Doe
#   purpose: Gradual rollout of the new checkout flow.
#   created: 2026-01-10
#   expires: 2026-02-09
flags: []
`;

export function runInit(catalog: Catalog, options: InitOptions): string[] {
  const known = [...new Set(catalog.controls.map((c) => c.applies).filter((a) => a !== "always"))].sort();
  const unknown = options.contexts.filter((c) => !known.includes(c));
  if (unknown.length > 0) {
    throw new ConfigError(`Unknown context(s): ${unknown.join(", ")}. Known: ${known.join(", ")}.`);
  }
  const dir = join(options.root, "security");
  const baseline = join(dir, "baseline.yaml");
  if (existsSync(baseline) && !options.force) {
    throw new ConfigError(`Refusing to overwrite ${baseline}. Pass --force to replace it.`);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(baseline, buildBaseline(catalog, options.project, options.contexts));
  const written = [baseline];
  // Exceptions and flags hold human approvals, so they are created once and never replaced, even with --force.
  for (const [path, content] of [[join(dir, "exceptions.yaml"), EXCEPTIONS_TEMPLATE], [join(dir, "flags.yaml"), FLAGS_TEMPLATE]] as const) {
    if (existsSync(path)) continue;
    writeFileSync(path, content);
    written.push(path);
  }
  return written;
}

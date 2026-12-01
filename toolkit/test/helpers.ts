import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import type { Catalog } from "../src/types.ts";

export const TODAY = new Date("2026-06-15T00:00:00Z");

/** A small catalog that exercises every severity, verify type and an applies tag. */
export const CATALOG: Catalog = {
  version: 1,
  controls: [
    { id: "AUTHZ-01", severity: "C", area: "authorization", applies: "always", verify_type: "test", requirement: "Deny by default.", verification: "Enumeration test." },
    { id: "HDR-01", severity: "M", area: "transport", applies: "always", verify_type: "test", requirement: "Security headers.", verification: "Header test." },
    { id: "DB-BAK-01", severity: "C", area: "database", applies: "always", verify_type: "evidence", requirement: "Restore tested.", verification: "Dated evidence." },
    { id: "NEXT-01", severity: "C", area: "nextjs", applies: "nextjs", verify_type: "test", requirement: "Server actions authorize.", verification: "Generated test." },
  ],
};

export interface Project {
  root: string;
  write(path: string, content: unknown): void;
}

export function makeProject(files: Record<string, unknown> = {}): Project {
  const root = mkdtempSync(join(tmpdir(), "groundwork-test-"));
  const write = (path: string, content: unknown) => {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, typeof content === "string" ? content : stringify(content));
  };
  for (const [path, content] of Object.entries(files)) write(path, content);
  return { root, write };
}

/** A baseline where everything passes; tests mutate one thing at a time. */
export function passingBaseline(overrides: Record<string, unknown>[] = []): Record<string, unknown> {
  const controls: Record<string, unknown>[] = [
    { id: "AUTHZ-01", status: "PASS", verifier: "tests/authz.test.ts" },
    { id: "HDR-01", status: "PASS", verifier: "ci:headers" },
    { id: "DB-BAK-01", status: "PASS", evidence: "docs/restore-2026-06.md", evidence_date: "2026-06-01" },
    { id: "NEXT-01", status: "NA" },
  ];
  for (const override of overrides) {
    const index = controls.findIndex((c) => c["id"] === override["id"]);
    if (index === -1) controls.push(override);
    else controls[index] = override;
  }
  return { version: 1, project: "demo", contexts: [], controls };
}

export function passingProject(overrides: Record<string, unknown>[] = []): Project {
  return makeProject({
    "security/baseline.yaml": passingBaseline(overrides),
    "tests/authz.test.ts": "// verifier for AUTHZ-01\n",
    "docs/restore-2026-06.md": "Restore drill notes\n",
    ".github/workflows/headers.yml": { on: "pull_request", jobs: { headers: { "runs-on": "ubuntu-latest", steps: [] } } },
  });
}

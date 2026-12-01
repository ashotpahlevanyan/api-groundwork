import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { hasBlockingFindings, runCheck } from "../src/check.ts";
import { ConfigError } from "../src/load.ts";
import { CATALOG, TODAY, makeProject, passingBaseline, passingProject } from "./helpers.ts";

function check(root: string, extra: { strict?: boolean; today?: Date } = {}) {
  return runCheck({ root, catalog: CATALOG, today: extra.today ?? TODAY, strict: extra.strict ?? false });
}

function codes(result: ReturnType<typeof check>, level?: "error" | "warning") {
  return result.findings.filter((f) => !level || f.level === level).map((f) => f.code);
}

describe("check: baseline structure", () => {
  it("passes a complete, evidenced baseline", () => {
    const result = check(passingProject().root);
    assert.deepEqual(result.findings, []);
    assert.equal(hasBlockingFindings(result), false);
    assert.equal(result.controls.length, 4);
  });

  it("blocks when a catalog control is missing from the baseline", () => {
    const baseline = passingBaseline();
    baseline["controls"] = (baseline["controls"] as Record<string, unknown>[]).filter((c) => c["id"] !== "HDR-01");
    const project = makeProject({ "security/baseline.yaml": baseline, "tests/authz.test.ts": "// AUTHZ-01\n", "docs/restore-2026-06.md": "" });
    assert.deepEqual(codes(check(project.root), "error"), ["missing-control"]);
  });

  // decision: GW-X-01
  it("blocks duplicate and unknown controls", () => {
    const project = passingProject([{ id: "FOO-01", status: "PASS", verifier: "ci:x" }]);
    const baseline = passingBaseline([{ id: "FOO-01", status: "PASS", verifier: "ci:x" }]);
    (baseline["controls"] as unknown[]).push({ id: "HDR-01", status: "PASS", verifier: "ci:y" });
    project.write("security/baseline.yaml", baseline);
    assert.deepEqual(codes(check(project.root), "error").sort(), ["duplicate-control", "unknown-control"]);
  });

  // decision: GW-SEV-01
  it("refuses a severity override (severity is owned by the catalog)", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier: "tests/authz.test.ts", severity: "L" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["severity-override"]);
  });

  it("throws a configuration error for a malformed baseline", () => {
    const project = makeProject({ "security/baseline.yaml": { version: 2, controls: [] } });
    assert.throws(() => check(project.root), ConfigError);
  });

  it("throws a configuration error when the baseline is missing", () => {
    assert.throws(() => check(makeProject().root), ConfigError);
  });
});

describe("check: statuses", () => {
  // decision: GW-BLOCK-01
  it("blocks a failing Critical control", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "FAIL" }]);
    const result = check(project.root);
    assert.deepEqual(codes(result, "error"), ["control-failing"]);
    assert.equal(hasBlockingFindings(result), true);
  });

  // decision: GW-BLOCK-01
  it("only warns on a failing Medium control, unless --strict", () => {
    const project = passingProject([{ id: "HDR-01", status: "FAIL" }]);
    assert.deepEqual(codes(check(project.root), "warning"), ["control-failing"]);
    assert.equal(hasBlockingFindings(check(project.root)), false);
    assert.deepEqual(codes(check(project.root, { strict: true }), "error"), ["control-failing"]);
  });

  it("rejects an invalid status", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "DONE" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["invalid-status"]);
  });
});

describe("check: PASS needs proof", () => {
  // decision: GW-PASS-01
  it("blocks PASS without a verifier", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["missing-verifier"]);
  });

  // decision: GW-PASS-01
  it("blocks PASS whose verifier file does not exist", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier: "tests/nope.test.ts" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["verifier-not-found"]);
  });

  it("accepts a verifier with a #fragment pointing at a test name", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier: "tests/authz.test.ts#deny by default" }]);
    assert.deepEqual(check(project.root).findings, []);
  });

  // decision: GW-PASS-01
  it("rejects verifiers outside the repository", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier: "../elsewhere.ts" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["verifier-outside-repo"]);
  });

  // decision: GW-PASS-01
  it("blocks evidence controls without evidence or date", () => {
    const noEvidence = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence_date: "2026-06-01" }]);
    assert.deepEqual(codes(check(noEvidence.root), "error"), ["missing-evidence"]);
    const noDate = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "docs/restore-2026-06.md" }]);
    assert.deepEqual(codes(check(noDate.root), "error"), ["missing-evidence-date"]);
  });

  it("blocks evidence paths that do not exist, and accepts URLs", () => {
    const missing = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "docs/nope.md", evidence_date: "2026-06-01" }]);
    assert.deepEqual(codes(check(missing.root), "error"), ["evidence-not-found"]);
    const url = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "https://example.com/runbook#restore", evidence_date: "2026-06-01" }]);
    assert.deepEqual(check(url.root).findings, []);
  });

  // decision: GW-EVID-01
  it("blocks stale and future evidence", () => {
    const stale = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "docs/restore-2026-06.md", evidence_date: "2025-01-01" }]);
    assert.deepEqual(codes(check(stale.root), "error"), ["stale-evidence"]);
    const future = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "docs/restore-2026-06.md", evidence_date: "2026-07-01" }]);
    assert.deepEqual(codes(check(future.root), "error"), ["future-evidence"]);
  });

  it("rejects an impossible date", () => {
    const project = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: "docs/restore-2026-06.md", evidence_date: "2026-02-30" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["missing-evidence-date"]);
  });

  // decision: GW-EVID-01
  it("caps max_evidence_age_days at one year", () => {
    const project = passingProject();
    project.write("security/baseline.yaml", { ...passingBaseline(), max_evidence_age_days: 1000 });
    assert.deepEqual(codes(check(project.root), "error"), ["evidence-age-too-long"]);
  });
});

describe("check: NA", () => {
  it("accepts NA without justification when the context is not declared", () => {
    assert.deepEqual(check(passingProject().root).findings, []);
  });

  // decision: GW-NA-01
  it("requires a justification when the context is declared", () => {
    const project = passingProject();
    project.write("security/baseline.yaml", { ...passingBaseline(), contexts: ["nextjs"] });
    assert.deepEqual(codes(check(project.root), "error"), ["missing-justification"]);
  });

  // decision: GW-NA-01
  it("flags an always-applicable Critical NA for independent verification", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "NA", justification: "No HTTP entry points exist; this is a batch CLI." }]);
    const result = check(project.root);
    assert.deepEqual(codes(result, "warning"), ["na-needs-verification"]);
    assert.equal(hasBlockingFindings(result), false);
  });

  // decision: GW-NA-01
  it("rejects a token justification", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "NA", justification: "n/a" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["missing-justification"]);
  });
});

describe("check: exceptions", () => {
  const valid = {
    control: "AUTHZ-01",
    risk: "Matrix test not yet generated for admin routes.",
    compensating_control: "Admin routes behind VPN.",
    owner: "Jane Doe",
    approver: "Jane Doe",
    created: "2026-06-01",
    expires: "2026-08-01",
  };

  function withException(entry: Record<string, unknown>) {
    const project = passingProject([{ id: "AUTHZ-01", status: "EXCEPTION" }]);
    project.write("security/exceptions.yaml", { exceptions: [entry] });
    return check(project.root);
  }

  // decision: GW-EXC-01
  it("blocks AI approvers written as one word or with separators, and placeholder approvers", () => {
    for (const approver of ["ClaudeAI", "Claude_Code", "ChatGPT", "gemini-cli", "OpenAI", "Anthropic", "TBD", "n/a", "-", "?"]) {
      const result = withException({ ...valid, approver });
      assert.ok(result.findings.some((f) => f.code === "exception-invalid"), approver);
    }
    assert.deepEqual(withException({ ...valid, approver: "Aiden Brooks" }).findings, [], "names that merely contain 'ai' are people");
  });

  it("accepts a valid, human-approved, unexpired exception", () => {
    assert.deepEqual(withException(valid).findings, []);
  });

  it("blocks EXCEPTION without an entry", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "EXCEPTION" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["exception-missing"]);
  });

  // decision: GW-EXC-01
  it("blocks an AI approver", () => {
    for (const approver of ["Claude", "AI agent", "renovate-bot"]) {
      const result = withException({ ...valid, approver });
      assert.ok(result.findings.some((f) => f.code === "exception-invalid" && f.message.includes("not a person")), approver);
    }
  });

  // decision: GW-EXC-01
  it("blocks exceptions longer than 90 days", () => {
    const result = withException({ ...valid, expires: "2026-12-01" });
    assert.ok(result.findings.some((f) => f.message.includes("maximum is 90")));
  });

  // decision: GW-EXC-01
  it("blocks expired exceptions", () => {
    const result = withException({ ...valid, created: "2026-03-01", expires: "2026-05-01" });
    assert.ok(result.findings.some((f) => f.message.includes("expired")));
  });

  // decision: GW-EXC-01
  it("blocks exceptions with missing fields", () => {
    const result = withException({ control: "AUTHZ-01", created: "2026-06-01", expires: "2026-07-01" });
    assert.ok(codes(result, "error").length >= 4);
  });

  it("warns about stale exception entries", () => {
    const project = passingProject();
    project.write("security/exceptions.yaml", { exceptions: [valid] });
    assert.deepEqual(codes(check(project.root), "warning"), ["stale-exception"]);
  });
});

describe("check: feature flags", () => {
  function withFlags(flags: unknown[]) {
    const project = passingProject();
    project.write("security/flags.yaml", { flags });
    return check(project.root);
  }

  it("accepts a short-lived owned flag", () => {
    assert.deepEqual(withFlags([{ name: "new-checkout", owner: "Jane", created: "2026-06-10", expires: "2026-07-05" }]).findings, []);
  });

  // decision: GW-FLAG-01
  it("blocks expired, ownerless and overlong flags", () => {
    const result = withFlags([
      { name: "old", owner: "Jane", created: "2026-05-01", expires: "2026-05-20" },
      { name: "orphan", created: "2026-06-10", expires: "2026-06-20" },
      { name: "forever", owner: "Jane", created: "2026-06-10", expires: "2026-12-31" },
    ]);
    assert.deepEqual(codes(result, "error").sort(), ["flag-expired", "flag-no-owner", "flag-too-long"]);
  });

  it("treats an empty flags file as fine", () => {
    const project = passingProject();
    project.write("security/flags.yaml", "flags: []\n");
    assert.deepEqual(check(project.root).findings, []);
  });
});

describe("check: project controls", () => {
  it("accepts a complete X- control", () => {
    const project = passingProject([{ id: "X-BILL-01", status: "PASS", verifier: "ci:headers", severity: "H", verify_type: "test", requirement: "Invoices are immutable once issued." }]);
    assert.deepEqual(check(project.root).findings, []);
  });

  // decision: GW-X-01
  it("blocks an incomplete X- control", () => {
    const project = passingProject([{ id: "X-BILL-01", status: "PASS", verifier: "ci:headers" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["incomplete-project-control"]);
  });
});

// Findings from the independent verification pass (2026-12-01). Each test failed before its fix.
describe("check: hardening from the verification pass", () => {
  // decision: GW-PASS-01
  it("rejects a bare #fragment or a directory as a verifier", () => {
    for (const verifier of ["#", "tests", "tests/"]) {
      const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier }]);
      assert.deepEqual(codes(check(project.root), "error"), ["verifier-not-found"], verifier);
    }
  });

  // decision: GW-PASS-01
  it("resolves ci: verifiers against the project's workflows", () => {
    const project = passingProject();
    project.write(".github/workflows/ci.yml", { on: "push", jobs: { test: { "runs-on": "ubuntu-latest", steps: [] } } });
    project.write(".github/workflows/groundwork-pr.yml", { on: "pull_request", jobs: { groundwork: { uses: "org/groundwork/.github/workflows/pr.yml@abc" } } });
    const verdict = (verifier: string) => {
      project.write("security/baseline.yaml", passingBaseline([{ id: "AUTHZ-01", status: "PASS", verifier }]));
      return codes(check(project.root), "error");
    };
    assert.deepEqual(verdict("ci:ci"), []);
    assert.deepEqual(verdict("ci:ci/test"), []);
    assert.deepEqual(verdict("ci:groundwork-pr/test"), [], "jobs of a called reusable workflow can't be listed, so the caller is enough");
    assert.deepEqual(verdict("ci:ci/deploy"), ["verifier-not-found"]);
    assert.deepEqual(verdict("ci:nightly"), ["verifier-not-found"]);
  });

  // decision: GW-PASS-01
  it("resolves semgrep: verifiers against the shipped rule pack and the project's rules", () => {
    const project = passingProject();
    project.write("tools/semgrep/local.yaml", {
      rules: [
        { id: "acme-no-eval", languages: ["ts"], message: "m", severity: "ERROR", pattern: "eval(...)" },
        { id: "acme-authz", languages: ["ts"], message: "m", severity: "ERROR", pattern: "x", metadata: { control: "AUTHZ-01" } },
      ],
    });
    const verdict = (verifier: string) => {
      project.write("security/baseline.yaml", passingBaseline([{ id: "AUTHZ-01", status: "PASS", verifier }]));
      return codes(check(project.root), "error");
    };
    assert.deepEqual(verdict("semgrep:acme-authz"), []);
    assert.deepEqual(verdict("semgrep:acme-no-eval"), []);
    assert.deepEqual(verdict("semgrep:does-not-exist"), ["verifier-not-found"]);
  });

  // decision: GW-PASS-01
  it("rejects verifier references nothing can check", () => {
    for (const verifier of ["scan:zap", "job:nightly", "https://ci.example.com/run/1"]) {
      const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier }]);
      assert.deepEqual(codes(check(project.root), "error"), ["verifier-unverifiable"], verifier);
    }
  });

  // decision: GW-EVID-01
  it("rejects a max_evidence_age_days that is not a whole number of days from 1 to 365", () => {
    for (const value of [Number.NaN, 0, -5, 30.5, "90"]) {
      const project = passingProject();
      project.write("security/baseline.yaml", { ...passingBaseline(), max_evidence_age_days: value });
      assert.ok(codes(check(project.root), "error").includes("evidence-age-invalid"), String(value));
    }
  });

  // decision: GW-FLAG-01
  it("blocks a flag created in the future, which would push its 30-day limit back", () => {
    const project = passingProject();
    project.write("security/flags.yaml", { flags: [{ name: "later", owner: "Jane", created: "2028-01-01", expires: "2028-01-31" }] });
    assert.deepEqual(codes(check(project.root), "error"), ["flag-dates"]);
  });

  // decision: GW-NA-01
  it("rejects contexts the catalog doesn't know, so a typo can't turn controls into free NAs", () => {
    const project = passingProject();
    project.write("security/baseline.yaml", { ...passingBaseline(), contexts: ["next-js"] });
    assert.deepEqual(codes(check(project.root), "error"), ["unknown-context"]);
  });
});

// Findings from the second verification pass (2026-12-02). Each test failed before its fix.
describe("check: hardening from the second verification pass", () => {
  const withVerifier = (verifier: unknown, setup?: (p: ReturnType<typeof passingProject>) => void) => {
    const project = passingProject();
    setup?.(project);
    project.write("security/baseline.yaml", passingBaseline([{ id: "AUTHZ-01", status: "PASS", verifier }]));
    return codes(check(project.root), "error");
  };
  const workflow = (jobs: Record<string, unknown>) => ({ on: "push", jobs });

  // decision: GW-PASS-01
  it("does not treat inherited object properties as workflow jobs", () => {
    const setup = (p: ReturnType<typeof passingProject>) => p.write(".github/workflows/plain.yml", workflow({ lint: { "runs-on": "x", steps: [] } }));
    for (const job of ["toString", "__proto__", "constructor"]) assert.deepEqual(withVerifier(`ci:plain/${job}`, setup), ["verifier-not-found"], job);
  });

  // decision: GW-PASS-01
  it("requires a ci: workflow to be a real workflow with a trigger and jobs", () => {
    assert.deepEqual(withVerifier("ci:nothing", (p) => p.write(".github/workflows/nothing.yml", "")), ["verifier-not-found"]);
    assert.deepEqual(withVerifier("ci:fake/authz", (p) => p.write(".github/workflows/fake.yml", { jobs: { authz: {} } })), ["verifier-not-found"]);
  });

  // decision: GW-PASS-01
  it("resolves jobs of Groundwork's own reusable workflows and of local reusable workflows", () => {
    const setup = (p: ReturnType<typeof passingProject>) => {
      p.write(".github/workflows/groundwork-pr.yml", workflow({ groundwork: { uses: "acme/api-groundwork/.github/workflows/pr.yml@0123" } }));
      p.write(".github/workflows/local.yml", workflow({ call: { uses: "./.github/workflows/shared.yml" } }));
      p.write(".github/workflows/shared.yml", { on: { workflow_call: null }, jobs: { authz: { "runs-on": "x", steps: [] } } });
    };
    assert.deepEqual(withVerifier("ci:groundwork-pr/test", setup), []);
    assert.deepEqual(withVerifier("ci:groundwork-pr/anything-made-up", setup), ["verifier-not-found"]);
    assert.deepEqual(withVerifier("ci:local/authz", setup), []);
    assert.deepEqual(withVerifier("ci:local/nope", setup), ["verifier-not-found"]);
  });

  // decision: GW-PASS-01
  it("requires a shipped semgrep: rule to belong to the control it verifies", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "PASS", verifier: "semgrep:groundwork-gha-unpinned-action" }]);
    const findings = check(project.root).findings;
    assert.deepEqual(findings.map((f) => f.code), ["verifier-not-found"]);
    assert.match(findings[0]?.message ?? "", /verifies SUP-02, not AUTHZ-01/, "the shipped rule pack was loaded and its metadata read");
  });

  // decision: GW-PASS-01
  it("requires a file verifier to name its control and to live outside security/", () => {
    assert.deepEqual(withVerifier("tests/other.test.ts", (p) => p.write("tests/other.test.ts", "it('adds', () => {});\n")), ["verifier-not-found"]);
    assert.deepEqual(withVerifier("security/baseline.yaml"), ["verifier-not-found"]);
  });

  // decision: GW-PASS-01
  it("rejects verifiers and evidence that resolve outside the repository through a symlink", () => {
    const outside = makeProject({ "secret.ts": "// AUTHZ-01\n" });
    assert.deepEqual(
      withVerifier("tests/link.test.ts", (p) => symlinkSync(join(outside.root, "secret.ts"), join(p.root, "tests/link.test.ts"))),
      ["verifier-not-found"],
    );
  });

  // decision: GW-PASS-01
  it("reports non-string verifiers and evidence as findings instead of crashing", () => {
    assert.deepEqual(withVerifier(123), ["malformed-entry"]);
    const project = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence: 42, evidence_date: "2026-06-01" }]);
    assert.deepEqual(codes(check(project.root), "error"), ["malformed-entry"]);
  });

  // decision: GW-EVID-01
  it("rejects evidence that points at nothing", () => {
    for (const evidence of ["https://", ".", "#x", "docs"]) {
      const project = passingProject([{ id: "DB-BAK-01", status: "PASS", evidence, evidence_date: "2026-06-01" }]);
      assert.ok(codes(check(project.root), "error").includes("evidence-not-found"), evidence);
    }
  });

  // decision: GW-NA-01
  it("rejects contexts that are not a list", () => {
    const project = passingProject();
    project.write("security/baseline.yaml", { ...passingBaseline(), contexts: "nextjs" });
    assert.ok(codes(check(project.root), "error").includes("malformed-contexts"));
  });

  // decision: GW-EXC-01
  it("rejects AI approvers by product or model name, look-alike letters or punctuation", () => {
    for (const approver of ["Codex", "Sonnet 4", "Opus", "Cursor", "Grok", "Сlaude", "A.I.", "c-l-a-u-d-e"]) {
      const project = passingProject([{ id: "AUTHZ-01", status: "EXCEPTION" }]);
      project.write("security/exceptions.yaml", {
        exceptions: [{ control: "AUTHZ-01", risk: "r", compensating_control: "c", owner: "Jane", approver, created: "2026-06-01", expires: "2026-08-01" }],
      });
      assert.ok(codes(check(project.root), "error").includes("exception-invalid"), approver);
    }
  });

  // decision: GW-EXC-01
  it("refuses YAML directives, so 1.1 merge keys can't inherit an approver", () => {
    const project = passingProject([{ id: "AUTHZ-01", status: "EXCEPTION" }]);
    project.write(
      "security/exceptions.yaml",
      "%YAML 1.1\n---\ndefaults: &d {approver: Jane Doe}\nexceptions:\n  - control: AUTHZ-01\n    <<: *d\n    risk: r\n    compensating_control: c\n    owner: Jane\n    created: 2026-06-01\n    expires: 2026-08-01\n",
    );
    assert.throws(() => check(project.root), ConfigError);
  });
});

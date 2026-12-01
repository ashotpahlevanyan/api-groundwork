import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { classifyDatabaseUrl, decide } from "../guard.mjs";

const bash = (command, env = {}) => decide({ tool_name: "Bash", tool_input: { command } }, env);
const verdict = (result) => result?.hookSpecificOutput.permissionDecision;

describe("database URL classification", () => {
  it("recognizes local *_test databases", () => {
    assert.equal(classifyDatabaseUrl("postgres://u:p@localhost:5432/app_test"), "test");
    assert.equal(classifyDatabaseUrl("postgresql://u@127.0.0.1/shop_test?sslmode=disable"), "test");
    assert.equal(classifyDatabaseUrl("postgres://u@db:5432/app_test"), "test");
  });

  it("treats remote hosts or non-test names as non-test", () => {
    assert.equal(classifyDatabaseUrl("postgres://u@prod.example.com/app"), "non-test");
    assert.equal(classifyDatabaseUrl("postgres://u@localhost/app"), "non-test");
    assert.equal(classifyDatabaseUrl("postgres://u@prod.example.com/app_test"), "non-test");
  });

  it("is unknown without a parseable URL", () => {
    assert.equal(classifyDatabaseUrl(undefined), "unknown");
    assert.equal(classifyDatabaseUrl("not a url"), "unknown");
  });
});

describe("destructive database commands", () => {
  it("allows them against a local test database", () => {
    assert.equal(bash("npx prisma migrate reset --force", { DATABASE_URL: "postgres://u@localhost/app_test" }), undefined);
    assert.equal(bash(`psql "postgres://u@localhost/app_test" -c "TRUNCATE users"`), undefined);
  });

  // decision: GW-GUARD-01
  it("denies them against a non-test database", () => {
    assert.equal(verdict(bash("npx prisma migrate reset --force", { DATABASE_URL: "postgres://u@prod.internal/app" })), "deny");
    assert.equal(verdict(bash(`psql postgres://u@prod.internal/app -c "DROP TABLE users"`)), "deny");
    assert.equal(verdict(bash("dropdb app", { DATABASE_URL: "postgres://u@localhost/app" })), "deny");
  });

  // decision: GW-GUARD-01
  it("asks when the target is unknown", () => {
    assert.equal(verdict(bash("npx prisma db push --accept-data-loss")), "ask");
    assert.equal(verdict(bash("psql -c 'truncate orders'")), "ask");
  });

  it("ignores ordinary commands", () => {
    assert.equal(bash("npm test"), undefined);
    assert.equal(bash("npx prisma migrate dev"), undefined);
    assert.equal(bash("git log --oneline"), undefined);
    assert.equal(bash("psql -c 'SELECT 1'"), undefined);
  });
});

describe("edits", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));

  // decision: GW-GUARD-02
  it("asks before adding a scanner suppression", () => {
    const result = decide({ tool_name: "Edit", cwd: dir, tool_input: { file_path: "src/a.ts", old_string: "fetch(url)", new_string: "fetch(url) // nosemgrep" } });
    assert.equal(verdict(result), "ask");
    const write = decide({ tool_name: "Write", cwd: dir, tool_input: { file_path: "src/b.ts", content: "/* eslint-disable security/detect-object-injection */" } });
    assert.equal(verdict(write), "ask");
  });

  it("does not ask when the suppression already existed in the replaced text", () => {
    const result = decide({ tool_name: "Edit", cwd: dir, tool_input: { file_path: "src/a.ts", old_string: "x // nosemgrep", new_string: "y // nosemgrep" } });
    assert.equal(result, undefined);
  });

  // decision: GW-GUARD-02
  it("asks before changing a protected @security test", () => {
    const file = join(dir, "authz.test.ts");
    writeFileSync(file, "// @security\nit('denies other tenants', () => {});\n");
    const result = decide({ tool_name: "Edit", cwd: dir, tool_input: { file_path: file, old_string: "denies", new_string: "allows" } });
    assert.equal(verdict(result), "ask");
  });

  // decision: GW-GUARD-02
  it("denies Claude filling in an exception approver, but allows drafting", () => {
    const path = join(dir, "security", "exceptions.yaml");
    const approved = decide({ tool_name: "Write", cwd: dir, tool_input: { file_path: path, content: "exceptions:\n  - control: DB-BAK-01\n    approver: Jane Doe\n" } });
    assert.equal(verdict(approved), "deny");
    const draft = decide({ tool_name: "Write", cwd: dir, tool_input: { file_path: path, content: "exceptions:\n  - control: DB-BAK-01\n    approver: \"\"\n" } });
    assert.equal(draft, undefined);
  });

  it("checks every edit in a MultiEdit", () => {
    const result = decide({ tool_name: "MultiEdit", cwd: dir, tool_input: { file_path: "src/c.ts", edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "d // gitleaks:allow" }] } });
    assert.equal(verdict(result), "ask");
  });

  it("ignores ordinary edits", () => {
    assert.equal(decide({ tool_name: "Edit", cwd: dir, tool_input: { file_path: "src/a.ts", old_string: "a", new_string: "b" } }), undefined);
  });
});

describe("hook process", () => {
  const script = fileURLToPath(new URL("../guard.mjs", import.meta.url));
  const run = (input) => spawnSync(process.execPath, [script], { input, encoding: "utf8", env: { PATH: process.env.PATH } });

  it("emits a JSON decision on stdout", () => {
    const result = run(JSON.stringify({ tool_name: "Bash", tool_input: { command: "dropdb app" } }));
    assert.equal(result.status, 0);
    assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, "ask");
  });

  // decision: GW-GUARD-03
  it("fails open on malformed input", () => {
    const result = run("{not json");
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });
});

// Bypasses and false positives found by the independent verification pass (2026-12-01).
// Each case was reproduced against the previous guard before the fix.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { classifyDatabaseUrl, decide } from "../guard.mjs";

const TEST_ENV = { DATABASE_URL: "postgres://u@localhost/app_test" };
const verdict = (result) => result?.hookSpecificOutput.permissionDecision ?? "defer";
const bash = (command, env = TEST_ENV, cwd) => verdict(decide({ tool_name: "Bash", tool_input: { command }, cwd }, env));
const tool = (tool_name, tool_input, cwd) => verdict(decide({ tool_name, tool_input, cwd }, {}));

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "guard-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

describe("guard: database targets", () => {
  // decision: GW-GUARD-01
  it("treats libpq host and dbname query parameters as overriding the URL", () => {
    assert.equal(classifyDatabaseUrl("postgres://u@localhost/app_test?host=prod.internal"), "non-test");
    assert.equal(classifyDatabaseUrl("postgres://u@localhost/app_test?dbname=app"), "non-test");
    assert.equal(classifyDatabaseUrl("postgres://u@localhost/app_test?sslmode=disable"), "test");
    assert.equal(bash(`psql "postgres://u@localhost/app_test?host=prod.internal" -c "DROP TABLE users"`), "deny");
  });

  // decision: GW-GUARD-01
  it("checks every URL in the command, so a test URL can't vouch for a production one", () => {
    assert.equal(bash(`psql postgres://u@localhost/app_test -c "select 1"; psql postgres://u@prod.internal/app -c "DROP TABLE users"`), "deny");
  });

  // decision: GW-GUARD-01
  it("asks when the command picks its own target through variables, flags or env files", () => {
    for (const command of [
      `psql "$PROD_URL" -c "TRUNCATE users" # postgres://u@localhost/x_test`,
      "DATABASE_URL=$PROD_URL npx prisma migrate reset --force",
      "dotenv -e .env.production -- npx prisma migrate reset --force",
      "node --env-file=.env.prod node_modules/.bin/prisma migrate reset --force",
      `psql -h prod.internal -d app -c "TRUNCATE users"`,
    ]) {
      assert.notEqual(bash(command), "defer", command);
    }
    assert.equal(bash(`psql -h localhost -d app_test -c "TRUNCATE users"`), "defer");
  });
});

describe("guard: destructive commands", () => {
  // decision: GW-GUARD-01
  it("recognizes destructive SQL inside a database client in its common forms", () => {
    for (const command of [
      `psql -h prod.internal -d app -c "DELETE FROM users"`,
      `psql postgres://u@prod.internal/app -c "DELETE FROM public.users WHERE true"`,
      `psql postgres://u@prod.internal/app -c "DROP/**/TABLE users"`,
      `psql postgres://u@prod.internal/app -c "ALTER TABLE users DROP COLUMN email"`,
      `psql postgres://u@prod.internal/app -c "DROP INDEX users_email"`,
      `mongosh mongodb://prod.internal/app --eval "db.dropDatabase()"`,
      "redis-cli -h prod.internal FLUSHALL",
    ]) {
      assert.notEqual(bash(command, {}), "defer", command);
    }
  });

  // decision: GW-GUARD-01
  it("recognizes destructive tool commands and project scripts", () => {
    for (const command of ["supabase db reset --db-url postgres://u@prod.internal/app", "npm run db:reset", "pnpm db:drop", "npx drizzle-kit push"]) {
      assert.notEqual(bash(command, { DATABASE_URL: "postgres://u@prod.internal/app" }), "defer", command);
    }
  });

  // decision: GW-GUARD-01
  it("asks before running a SQL file against a database that isn't a local test one", () => {
    assert.notEqual(bash("psql postgres://u@prod.internal/app -f wipe.sql", {}), "defer");
    assert.equal(bash("psql postgres://u@localhost/app_test -f seed.sql", {}), "defer");
  });

  it("does not ask for read-only commands that merely mention SQL keywords", () => {
    for (const command of [`git log --grep "truncate"`, `rg "DROP TABLE" src/`, `echo "-- remember to truncate logs"`, `grep -rn "DELETE FROM" migrations/`]) {
      assert.equal(bash(command, {}), "defer", command);
    }
  });
});

describe("guard: protected files changed from the shell", () => {
  // decision: GW-GUARD-02
  it("asks before shell writes to exceptions, baseline or scanner ignore files", () => {
    for (const command of [
      `sed -i "" 's/approver: ""/approver: Jane/' security/exceptions.yaml`,
      "echo 'approver: Jane' >> security/exceptions.yaml",
      "perl -pi -e 's/FAIL/PASS/' security/baseline.yaml",
      "echo 'src/' >> .semgrepignore",
      "printf 'abc' > .gitleaksignore",
    ]) {
      assert.equal(bash(command, {}), "ask", command);
    }
    assert.equal(bash("cat security/exceptions.yaml", {}), "defer");
  });

  // decision: GW-GUARD-02
  it("asks before shell edits, moves or deletes of @security test files", () => {
    const root = repo({ "src/authz.test.ts": "// @security\nit('denies', () => {});\n", "src/util.test.ts": "it('adds', () => {});\n" });
    for (const command of [`sed -i "" s/denies/allows/ src/authz.test.ts`, "git rm src/authz.test.ts", "rm -f src/authz.test.ts", "mv src/authz.test.ts /tmp/"]) {
      assert.equal(bash(command, {}, root), "ask", command);
    }
    assert.equal(bash("rm src/util.test.ts", {}, root), "defer");
    assert.equal(bash("cat src/authz.test.ts", {}, root), "defer");
  });
});

describe("guard: exception approver", () => {
  const draft = 'exceptions:\n  - control: AUTHZ-01\n    risk: r\n    approver: ""\n';

  // decision: GW-GUARD-02
  it("denies filling the approver however the edit is shaped", () => {
    const root = repo({ "security/exceptions.yaml": draft });
    const file = join(root, "security/exceptions.yaml");
    assert.equal(tool("Edit", { file_path: file, old_string: '""', new_string: '"Jane Doe"' }), "deny");
    assert.equal(tool("Write", { file_path: file, content: '{"exceptions": [{"control": "X", "approver": "Jane"}]}' }), "deny");
    assert.equal(tool("Write", { file_path: file, content: "exceptions:\n  - {control: X, approver: Jane}\n" }), "deny");
    assert.equal(tool("Write", { file_path: file, content: 'exceptions:\n  - control: X\n    approver: "#Jane"\n' }), "deny");
    assert.equal(tool("Write", { file_path: join(root, "Security/Exceptions.yaml"), content: "exceptions:\n  - approver: Jane\n" }), "deny");
  });

  it("allows edits that keep an existing human approval unchanged", () => {
    const root = repo({ "security/exceptions.yaml": 'exceptions:\n  - control: X\n    risk: r\n    approver: "Jane Doe"\n' });
    assert.equal(tool("Edit", { file_path: join(root, "security/exceptions.yaml"), old_string: "risk: r", new_string: "risk: clearer wording" }), "defer");
  });
});

describe("guard: suppressions", () => {
  // decision: GW-GUARD-02
  it("asks for every new suppression form, counting rather than checking presence", () => {
    const root = repo({ "src/a.ts": "x(); // nosemgrep\n" });
    const file = join(root, "src/a.ts");
    for (const added of ["/* eslint-disable */", "// eslint-disable-next-line", "// eslint-disable-next-line -- flaky", "y(); // nosem", "y(); // nosemgrep"]) {
      const edit = { file_path: file, old_string: "x(); // nosemgrep", new_string: `x(); // nosemgrep\n${added}` };
      assert.equal(tool("Edit", edit), "ask", added);
    }
    assert.equal(tool("Write", { file_path: join(root, ".eslintrc.json"), content: '{"rules": {"security/detect-object-injection": "off"}}' }), "ask");
    assert.equal(tool("NotebookEdit", { notebook_path: join(root, "a.ipynb"), new_source: "x = 1  # nosemgrep" }), "ask");
  });

  it("does not ask for docs that mention suppressions or the @security tag", () => {
    const root = repo({ "docs/approach.md": "Tests tagged @security are protected.\n" });
    assert.equal(tool("Edit", { file_path: join(root, "docs/approach.md"), old_string: "protected.", new_string: "protected; nosemgrep needs an exception." }), "defer");
  });
});

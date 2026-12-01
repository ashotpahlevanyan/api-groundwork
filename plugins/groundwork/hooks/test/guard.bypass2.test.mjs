// Bypasses, false positives and slow inputs found by the second verification pass (2026-12-02).
// Each case was reproduced against the guard before the fix.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { decide } from "../guard.mjs";

const TEST_ENV = { DATABASE_URL: "postgres://u@localhost/app_test" };
const verdict = (result) => result?.hookSpecificOutput.permissionDecision ?? "defer";
const bash = (command, env = TEST_ENV, cwd) => verdict(decide({ tool_name: "Bash", tool_input: { command }, cwd }, env));
const tool = (tool_name, tool_input) => verdict(decide({ tool_name, tool_input }, {}));

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "guard2-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

describe("guard: approver (second pass)", () => {
  const template = "# Example:\n#   approver: Jane Doe\nexceptions: []\n";

  // decision: GW-GUARD-02
  it("doesn't let a name from a comment or another entry count as already approved", () => {
    const root = repo({ "security/exceptions.yaml": template });
    const file = join(root, "security/exceptions.yaml");
    assert.equal(tool("Edit", { file_path: file, old_string: "exceptions: []", new_string: "exceptions:\n  - control: X\n    approver: Jane Doe" }), "deny");
    const approved = repo({ "security/exceptions.yaml": 'exceptions:\n  - control: A\n    approver: "Jane Doe"\n  - control: B\n    approver: ""\n' });
    const second = join(approved, "security/exceptions.yaml");
    assert.equal(tool("Edit", { file_path: second, old_string: 'control: B\n    approver: ""', new_string: 'control: B\n    approver: "Jane Doe"' }), "deny");
  });

  // decision: GW-GUARD-02
  it("catches an approver written on the next line, behind an escaped key, or through anchors and merge keys", () => {
    const root = repo({ "security/exceptions.yaml": "exceptions: []\n" });
    const file = join(root, "security/exceptions.yaml");
    for (const content of [
      "exceptions:\n  - control: X\n    approver:\n      Claude Bot\n",
      'exceptions:\n  - control: X\n    "appr\\x6fver": Jane Doe\n',
      "defaults: &d\n  approver: Jane\nexceptions:\n  - control: X\n    <<: *d\n",
      "%YAML 1.1\n---\nexceptions: []\n",
    ]) {
      assert.notEqual(tool("Write", { file_path: file, content }), "defer", content);
    }
  });
});

describe("guard: deleting protected tests (second pass)", () => {
  const files = { "tests/authz.test.ts": "// @security\nit('denies', () => {});\n", "tests/util.test.ts": "it('adds', () => {});\n", "build/out.js": "x" };

  // decision: GW-GUARD-02
  it("asks for recursive, glob, find and cd-relative deletes that reach a tagged file", () => {
    const root = repo(files);
    for (const command of ["rm -rf tests/", "rm tests/*.test.ts", "cd tests && rm authz.test.ts", "find . -name authz.test.ts -delete", "git clean -fdx"]) {
      assert.equal(bash(command, {}, root), "ask", command);
    }
  });

  it("does not ask for recursive deletes of directories without tagged files", () => {
    const root = repo(files);
    for (const command of ["rm -rf build", "rm -rf node_modules dist", "rm tests/util.test.ts"]) {
      assert.equal(bash(command, {}, root), "defer", command);
    }
  });
});

describe("guard: database targets (second pass)", () => {
  // decision: GW-GUARD-01
  it("treats libpq environment, conninfo strings, positional names and repeated flags as the target", () => {
    for (const command of [
      `PGHOST=prod.internal PGDATABASE=app psql -c "DROP TABLE users"`,
      `psql "host=prod.internal dbname=app" -c "DROP TABLE users"`,
      `psql -U app app_prod -c "DROP TABLE users"`,
      `psql -h localhost -d app_test -h prod.internal -c "DROP TABLE users"`,
      "set -a; . ./.env.production; set +a; npx prisma migrate reset --force",
    ]) {
      assert.notEqual(bash(command), "defer", command);
    }
    assert.equal(bash(`psql "host=localhost dbname=app_test" -c "TRUNCATE users"`), "defer");
  });

  // decision: GW-GUARD-01
  it("recognizes more destructive forms", () => {
    const prod = { DATABASE_URL: "postgres://u@prod.internal/app" };
    for (const command of [
      `psql postgres://u@prod.internal/app -c "DROP -- x\nTABLE users"`,
      `mysql -h prod.internal -D app -e "DELETE users FROM users"`,
      `mongosh mongodb://prod.internal/app --eval "db.runCommand({dropDatabase: 1})"`,
      "mysqladmin -h prod.internal -f drop app",
      "bin/rails db:drop",
      "python manage.py flush --no-input",
      "npx prisma db execute --stdin --url postgres://u@prod.internal/app",
      "npm run reset:db",
    ]) {
      assert.notEqual(bash(command, prod), "defer", command);
    }
  });
});

describe("guard: shell writes and suppressions (second pass)", () => {
  // decision: GW-GUARD-02
  it("asks for in-place editors and scripts that write governance files", () => {
    for (const command of [
      `yq -i '.exceptions[0].approver = "Jane Doe"' security/exceptions.yaml`,
      "sed --in-place 's/a/b/' security/exceptions.yaml",
      "sed -e 's/a/b/' -i security/exceptions.yaml",
      "python3 - <<'EOF'\nopen('security/exceptions.yaml', 'a').write('approver: Jane')\nEOF",
    ]) {
      assert.equal(bash(command, {}), "ask", command);
    }
  });

  // decision: GW-GUARD-02
  it("asks for more suppression forms", () => {
    const root = repo({ "src/a.ts": "x();\n" });
    const file = join(root, "src/a.ts");
    for (const added of ["/* eslint security/detect-object-injection: off */", "x(); // NOSEMGREP"]) {
      assert.equal(tool("Edit", { file_path: file, old_string: "x();", new_string: `x();\n${added}` }), "ask", added);
    }
    assert.equal(tool("Write", { file_path: join(root, ".eslintrc.yml"), content: "rules:\n  security/detect-object-injection: off\n" }), "ask");
    assert.equal(tool("Write", { file_path: join(root, ".github/workflows/ci.yml"), content: "steps:\n  - run: semgrep ci || true\n" }), "ask");
    assert.equal(tool("Write", { file_path: join(root, ".github/workflows/ci.yml"), content: "steps:\n  - continue-on-error: ${{ true }}\n" }), "ask");
  });
});

describe("guard: ordinary commands stay quiet (second pass)", () => {
  it("does not ask or deny for redirects, installs, test runs, commits and searches", () => {
    const root = repo({ "src/authz.test.ts": "// @security\nit('denies', () => {});\n" });
    const devEnv = { DATABASE_URL: "postgres://u@localhost/app_dev" };
    for (const command of [
      "npx vitest run src/authz.test.ts 2>&1 | tail -20",
      "cat security/exceptions.yaml 2>/dev/null",
      "npm install && npx vitest src/authz.test.ts",
      `git commit -m "fix TRUNCATE handling in psql adapter"`,
      `grep -rn "DELETE FROM" src/mysql/`,
      `git log -p -- src/db/psql.ts | grep "DROP TABLE"`,
    ]) {
      assert.equal(bash(command, devEnv, root), "defer", command);
    }
  });
});

describe("guard: input size (second pass)", () => {
  it("decides quickly on very long commands and edits", () => {
    const inputs = [
      `psql postgres://u@prod.internal/app -c "DROP TABLE users" # ${"/* ".repeat(200_000)}`,
      `psql -c "${"ALTER TABLE ".repeat(50_000)}"`,
      `npx prisma db push ${"x ".repeat(300_000)}`,
    ];
    for (const command of inputs) {
      const started = performance.now();
      bash(command, {});
      assert.ok(performance.now() - started < 2000, `${command.length} chars took too long`);
    }
    const started = performance.now();
    tool("Write", { file_path: "/tmp/none.ts", content: `osv-scanner ${"a ".repeat(100_000)}` });
    assert.ok(performance.now() - started < 2000);
  });
});

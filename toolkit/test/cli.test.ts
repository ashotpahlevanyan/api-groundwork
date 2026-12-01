import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { main } from "../src/cli.ts";
import { KNOWN_CONTEXTS } from "../src/init.ts";
import { GROUNDWORK_REUSABLE_JOBS } from "../src/check.ts";
import { loadCatalog } from "../src/load.ts";
import { renderCatalogMarkdown } from "../src/render.ts";
import { makeProject } from "./helpers.ts";

async function run(args: string[]) {
  let stdout = "";
  let stderr = "";
  const code = await main(args, (t) => (stdout += t), (t) => (stderr += t));
  return { code, stdout, stderr };
}

describe("bundled catalog", () => {
  it("loads and is internally valid", () => {
    const catalog = loadCatalog();
    assert.ok(catalog.controls.length >= 60, `expected >= 60 controls, got ${catalog.controls.length}`);
  });

  it("matches the generated plugin reference (run `npm run catalog:docs` if this fails)", () => {
    const generated = renderCatalogMarkdown(loadCatalog());
    const committed = readFileSync(new URL("../../plugins/groundwork/skills/audit/references/controls.md", import.meta.url), "utf8");
    assert.equal(committed, generated);
  });
});

describe("shipped runtime code (DEC-02 applied to this repository)", () => {
  // decision: GW-PRIV-01
  it("the bundled CLI and the guard hook contain no network or process-spawning code", () => {
    for (const path of ["plugins/groundwork/bin/groundwork.mjs", "plugins/groundwork/hooks/guard.mjs"]) {
      const code = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
      const hit = code.match(/node:(?:http|https|http2|net|tls|dgram|child_process|worker_threads)\b|require\("(?:http|https|http2|net|tls|dgram|child_process)"\)|\bfetch\(|XMLHttpRequest|WebSocket/);
      assert.equal(hit, null, `${path} contains ${hit?.[0]}`);
    }
  });
});

describe("reusable workflows", () => {
  it("the checker's list of reusable-workflow jobs matches the workflows this repository ships", () => {
    for (const [name, jobs] of Object.entries(GROUNDWORK_REUSABLE_JOBS)) {
      const workflow = parse(readFileSync(new URL(`../../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
      assert.deepEqual(Object.keys(workflow.jobs).sort(), [...jobs].sort(), name);
    }
  });
});

describe("decision register (DEC-01 applied to this repository)", () => {
  it("every decision in docs/decisions.md has a test tagged with its ID, and every tag names a real decision", () => {
    const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    const decided = new Set([...read("docs/decisions.md").matchAll(/^\| (GW-[A-Z]+-\d+) \|/gm)].map((m) => m[1]));
    const tests = ["toolkit/test/check.test.ts", "toolkit/test/cli.test.ts", "plugins/groundwork/hooks/test/guard.test.mjs", "plugins/groundwork/hooks/test/guard.bypass.test.mjs"].map(read).join("\n");
    const tagged = new Set([...tests.matchAll(/\/\/ decision: (GW-[A-Z]+-\d+)/g)].map((m) => m[1]));
    assert.ok(decided.size >= 10, "docs/decisions.md lost its rows");
    assert.deepEqual([...decided].filter((id) => !tagged.has(id)), [], "decisions without a test");
    assert.deepEqual([...tagged].filter((id) => !decided.has(id)), [], "test tags without a decision");
  });
});

describe("cli", () => {
  it("prints help and exits 2 with no command", async () => {
    const result = await run([]);
    assert.equal(result.code, 2);
    assert.match(result.stdout, /Usage:/);
  });

  it("rejects unknown commands and options", async () => {
    assert.equal((await run(["deploy"])).code, 2);
    assert.equal((await run(["check", "--nope"])).code, 2);
  });

  // decision: GW-INIT-01
  it("init writes a baseline that check then blocks (applicable controls start as FAIL)", async () => {
    const project = makeProject();
    const init = await run(["init", "--project", "demo", "--contexts", "nextjs,cookies", "--root", project.root]);
    assert.equal(init.code, 0, init.stderr);

    const baseline = parse(readFileSync(join(project.root, "security", "baseline.yaml"), "utf8")) as { controls: { id: string; status: string }[] };
    const byId = new Map(baseline.controls.map((c) => [c.id, c.status]));
    assert.equal(byId.get("NEXT-01"), "FAIL");
    assert.equal(byId.get("CSRF-01"), "FAIL");
    assert.equal(byId.get("DB-RLS-01"), "NA");
    assert.equal(byId.get("INP-09"), "NA");

    const check = await run(["check", "--root", project.root, "--today", "2026-06-15"]);
    assert.equal(check.code, 1);
    assert.match(check.stdout, /BLOCKED/);
  });

  // decision: GW-INIT-01
  it("init refuses to overwrite without --force and rejects unknown contexts", async () => {
    const project = makeProject();
    assert.equal((await run(["init", "--project", "a", "--root", project.root])).code, 0);
    assert.equal((await run(["init", "--project", "a", "--root", project.root])).code, 2);
    assert.equal((await run(["init", "--project", "a", "--root", project.root, "--force"])).code, 0);
    assert.equal((await run(["init", "--project", "a", "--contexts", "mainframe", "--root", project.root, "--force"])).code, 2);
  });

  // decision: GW-INIT-01
  it("init --force replaces only the baseline and keeps approved exceptions and flags", async () => {
    const project = makeProject();
    assert.equal((await run(["init", "--project", "a", "--root", project.root])).code, 0);
    project.write("security/exceptions.yaml", "exceptions:\n  - control: AUTHZ-01\n    approver: Priya Raman\n");
    project.write("security/flags.yaml", "flags:\n  - name: flag-zeta\n");
    assert.equal((await run(["init", "--project", "a", "--root", project.root, "--force"])).code, 0);
    assert.match(readFileSync(join(project.root, "security/exceptions.yaml"), "utf8"), /Priya Raman/);
    assert.match(readFileSync(join(project.root, "security/flags.yaml"), "utf8"), /flag-zeta/);
  });

  it("init accepts the contexts of a custom catalog, and the help text lists the bundled catalog's contexts", async () => {
    const bundled = [...new Set(loadCatalog().controls.map((c) => c.applies).filter((a) => a !== "always"))].sort();
    assert.deepEqual([...KNOWN_CONTEXTS].sort(), bundled);
    const project = makeProject({
      "custom.yaml": { version: 1, controls: [{ id: "AI-01", severity: "C", area: "ai", applies: "llm", verify_type: "test", requirement: "r", verification: "v" }] },
    });
    const init = await run(["init", "--project", "a", "--contexts", "llm", "--catalog", join(project.root, "custom.yaml"), "--root", project.root]);
    assert.equal(init.code, 0, init.stderr);
  });

  it("check emits valid JSON and Markdown", async () => {
    const project = makeProject();
    await run(["init", "--project", "demo", "--root", project.root]);
    const json = await run(["check", "--root", project.root, "--format", "json"]);
    const parsed = JSON.parse(json.stdout) as { blocked: boolean; controls: unknown[] };
    assert.equal(parsed.blocked, true);
    assert.ok(parsed.controls.length > 0);
    const md = await run(["check", "--root", project.root, "--format", "md"]);
    assert.match(md.stdout, /^## ❌ Groundwork baseline: demo/);
  });

  it("check rejects a bad --today", async () => {
    const project = makeProject();
    await run(["init", "--project", "demo", "--root", project.root]);
    assert.equal((await run(["check", "--root", project.root, "--today", "tomorrow"])).code, 2);
  });
});

describe("plugin copies", () => {
  it("the plugin ships an identical copy of the catalog (run `npm run bundle` if this fails)", () => {
    const source = readFileSync(new URL("../catalog/controls.yaml", import.meta.url), "utf8");
    const copy = readFileSync(new URL("../../plugins/groundwork/catalog/controls.yaml", import.meta.url), "utf8");
    assert.equal(copy, source);
  });
});

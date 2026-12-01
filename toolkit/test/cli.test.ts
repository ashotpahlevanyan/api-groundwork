import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { main } from "../src/cli.ts";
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

  it("init refuses to overwrite without --force and rejects unknown contexts", async () => {
    const project = makeProject();
    assert.equal((await run(["init", "--project", "a", "--root", project.root])).code, 0);
    assert.equal((await run(["init", "--project", "a", "--root", project.root])).code, 2);
    assert.equal((await run(["init", "--project", "a", "--root", project.root, "--force"])).code, 0);
    assert.equal((await run(["init", "--project", "a", "--contexts", "mainframe", "--root", project.root, "--force"])).code, 2);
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

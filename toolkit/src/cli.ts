import { appendFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { hasBlockingFindings, runCheck } from "./check.ts";
import { parseDate, todayUtc } from "./dates.ts";
import { KNOWN_CONTEXTS, runInit } from "./init.ts";
import { ConfigError, defaultCatalogPath, loadCatalog } from "./load.ts";
import { renderCatalogMarkdown, renderJson, renderMarkdown, renderText } from "./render.ts";

export const VERSION = "0.1.0";

const HELP = `groundwork ${VERSION}: enforce the Groundwork baseline

Usage:
  groundwork check   [--root .] [--strict] [--format text|md|json] [--summary] [--today YYYY-MM-DD]
  groundwork init    --project <name> [--contexts a,b,c] [--root .] [--force]
  groundwork catalog [--format md|json] [--out <file>]

Commands:
  check     Validate security/baseline.yaml, exceptions.yaml and flags.yaml. Exit 1 on any blocking finding.
  init      Write a starter baseline with every catalog control (applicable ones start as FAIL).
  catalog   Print the control catalog (used to generate the plugin's reference docs).

Options:
  --catalog <file>  Use a different catalog file (default: the bundled catalog).
  --summary         Also append the Markdown report to $GITHUB_STEP_SUMMARY.
  --strict          Treat Medium/Low failures as blocking.

Contexts: ${KNOWN_CONTEXTS.join(", ")}

Exit codes: 0 passed, 1 blocked, 2 usage or configuration error.`;

type Write = (text: string) => void;

export async function main(argv: string[], out: Write = (t) => process.stdout.write(t), err: Write = (t) => process.stderr.write(t)): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h" || command === "help") {
    out(HELP + "\n");
    return command ? 0 : 2;
  }
  if (command === "--version" || command === "-v") {
    out(VERSION + "\n");
    return 0;
  }
  try {
    switch (command) {
      case "check":
        return check(rest, out);
      case "init":
        return init(rest, out);
      case "catalog":
        return catalog(rest, out);
      default:
        err(`Unknown command "${command}".\n\n${HELP}\n`);
        return 2;
    }
  } catch (error) {
    if (error instanceof ConfigError || (error as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
      err(`groundwork: ${(error as Error).message}\n`);
      return 2;
    }
    throw error;
  }
}

function check(args: string[], out: Write): number {
  const { values } = parseArgs({
    args,
    options: {
      root: { type: "string", default: "." },
      catalog: { type: "string" },
      format: { type: "string", default: "text" },
      strict: { type: "boolean", default: false },
      summary: { type: "boolean", default: false },
      today: { type: "string" },
    },
    strict: true,
  });
  const today = values.today ? parseDate(values.today) : todayUtc();
  if (!today) throw new ConfigError(`--today must be YYYY-MM-DD, got "${values.today}"`);
  const result = runCheck({
    root: resolve(values.root),
    catalog: loadCatalog(values.catalog ?? defaultCatalogPath()),
    today,
    strict: values.strict,
  });
  const format = values.format;
  if (format === "json") out(renderJson(result) + "\n");
  else if (format === "md") out(renderMarkdown(result));
  else if (format === "text") out(renderText(result) + "\n");
  else throw new ConfigError(`--format must be text, md or json, got "${format}"`);

  const summaryPath = process.env["GITHUB_STEP_SUMMARY"];
  if (values.summary && summaryPath) appendFileSync(summaryPath, renderMarkdown(result));
  return hasBlockingFindings(result) ? 1 : 0;
}

function init(args: string[], out: Write): number {
  const { values } = parseArgs({
    args,
    options: {
      root: { type: "string", default: "." },
      catalog: { type: "string" },
      project: { type: "string" },
      contexts: { type: "string", default: "" },
      force: { type: "boolean", default: false },
    },
    strict: true,
  });
  if (!values.project) throw new ConfigError("init needs --project <name>");
  const contexts = values.contexts.split(",").map((c) => c.trim()).filter(Boolean);
  const written = runInit(loadCatalog(values.catalog ?? defaultCatalogPath()), {
    root: resolve(values.root),
    project: values.project,
    contexts,
    force: values.force,
  });
  out(`Wrote:\n${written.map((p) => `  ${p}`).join("\n")}\nNext: replace each FAIL with evidence, then run \`groundwork check\`.\n`);
  return 0;
}

function catalog(args: string[], out: Write): number {
  const { values } = parseArgs({
    args,
    options: {
      catalog: { type: "string" },
      format: { type: "string", default: "md" },
      out: { type: "string" },
    },
    strict: true,
  });
  const data = loadCatalog(values.catalog ?? defaultCatalogPath());
  let text: string;
  if (values.format === "md") text = renderCatalogMarkdown(data);
  else if (values.format === "json") text = JSON.stringify(data, null, 2) + "\n";
  else throw new ConfigError(`--format must be md or json, got "${values.format}"`);
  if (values.out) writeFileSync(values.out, text);
  else out(text);
  return 0;
}

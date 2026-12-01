#!/usr/bin/env node
// Groundwork guard: a PreToolUse hook that turns the skills' safety rules into mechanics.
//
//  1. Destructive database commands are denied when they target a non-test database, and
//     need explicit approval when the target can't be determined.
//  2. Scanner suppressions need approval, because each one requires an entry in
//     security/exceptions.yaml. So do shell writes to the exceptions, baseline and scanner
//     ignore files, and to protected tests (files containing the @security tag).
//  3. Claude may draft risk acceptances but never fill in the approver.
//
// Output follows the Claude Code hook protocol: JSON on stdout with a permissionDecision,
// or no output (exit 0) to defer to the normal permission flow. The guard is a tripwire,
// not a sandbox: it fails open on malformed input so it never wedges a session, and
// `groundwork check` in CI remains the hard gate.

import { readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// --- Destructive database commands ---------------------------------------------------------

/** Tool and script commands that destroy data regardless of the SQL they run. */
const DESTRUCTIVE_TOOLS = [
  /\bprisma\s+migrate\s+reset\b/i,
  /\bprisma\s+db\s+push\b[^\n]*--(force-reset|accept-data-loss)\b/i,
  /\bdrizzle-kit\s+(push|drop)\b/i,
  /\bdropdb\b/i,
  /\bknex\s+migrate:rollback\b[^\n]*--all\b/i,
  /\bsequelize(-cli)?\s+db:drop\b/i,
  /\btypeorm\s+schema:drop\b/i,
  /\bsupabase\s+db\s+reset\b/i,
  // Project scripts whose names say they wipe or reset a database.
  /\b(npm|pnpm|yarn|bun)\s+(run\s+)?[\w:-]*\b(db|database|migrate|migration|schema)[:-](reset|drop|wipe|purge|truncate|nuke|push|fresh)\b/i,
];

/** Database clients. SQL keywords only count inside a command that runs one of these. */
const DB_CLIENT = /\b(psql|pgcli|mysql|mariadb|sqlite3|duckdb|clickhouse-client|cockroach\s+sql|mongosh|mongo|redis-cli)\b/i;
const DESTRUCTIVE_SQL = [
  /\bDROP\s+(DATABASE|SCHEMA|TABLE|OWNED|INDEX|VIEW|MATERIALIZED\s+VIEW|ROLE|USER|SEQUENCE|TYPE|FUNCTION|EXTENSION)\b/i,
  /\bTRUNCATE\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bALTER\s+TABLE\b[^;]*\bDROP\b/i,
  /\bdropDatabase\s*\(|\.drop\s*\(\s*\)|\.(deleteMany|remove)\s*\(\s*\{\s*\}\s*\)/,
  /\bFLUSH(ALL|DB)\b/i,
];
/** A client fed a script file or stdin can run anything. */
const CLIENT_SCRIPT = /\s(-f|--file)(\s|=)|\s<\s*[^\s<]|--eval-file\b/;

const DB_URL = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/[^\s'"`;|&)]+/gi;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "db", "database", "host.docker.internal"]);
/** Ways a command picks its own database, so the hook's DATABASE_URL says nothing about it. */
const SELF_TARGETING = [/\$\{?\w|\$\(|`/, /\bDATABASE_URL\s*=/, /\bdotenv\b/, /--env-file\b/, /\bexport\s+\w*DATABASE/i, /\bsource\s+\S*\.env/];

const RANK = { test: 0, unknown: 1, "non-test": 2 };
const worst = (verdicts) => verdicts.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "test");

/** Classifies a database URL as test, non-test, or unknown. libpq query parameters override the URL's host and database. */
export function classifyDatabaseUrl(url) {
  if (!url) return "unknown";
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "unknown";
  }
  if (parsed.searchParams.has("service")) return "unknown";
  const host = (parsed.searchParams.get("host") ?? parsed.searchParams.get("hostaddr") ?? parsed.hostname).toLowerCase();
  const name = parsed.searchParams.get("dbname") ?? decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  return isLocalTest(host, name) ? "test" : "non-test";
}

function isLocalTest(host, name) {
  return LOCAL_HOSTS.has(host) && /_test$/.test(name);
}

function flagValue(command, short, long) {
  const match = command.match(new RegExp(`(?:\\s${short}\\s*|\\s--${long}[=\\s]+)(["']?)([^\\s"']+)\\1`));
  return match?.[2];
}

/** The worst target a command can reach: every URL, client flags, then the hook's own DATABASE_URL. */
function targetOf(command, env) {
  const verdicts = [];
  const urls = command.match(DB_URL) ?? [];
  for (const url of urls) verdicts.push(classifyDatabaseUrl(url));
  const host = flagValue(command, "-h", "host");
  const name = flagValue(command, "-d", "dbname");
  if (host || name) verdicts.push(host && name ? (isLocalTest(host.toLowerCase(), name) ? "test" : "non-test") : "unknown");
  if (SELF_TARGETING.some((p) => p.test(command))) verdicts.push("unknown");
  if (urls.length === 0 && !host && !name) verdicts.push(classifyDatabaseUrl(env.DATABASE_URL));
  return worst(verdicts);
}

function checkDatabase(command, env) {
  const sql = command.replace(/\/\*[\s\S]*?\*\//g, " ");
  const destructive = DESTRUCTIVE_TOOLS.some((p) => p.test(command)) || (DB_CLIENT.test(command) && DESTRUCTIVE_SQL.some((p) => p.test(sql)));
  const script = !destructive && DB_CLIENT.test(command) && CLIENT_SCRIPT.test(command);
  if (!destructive && !script) return undefined;
  const target = targetOf(command, env);
  if (target === "test") return undefined;
  if (target === "non-test" && destructive) {
    return decision("deny", "this destructive database command targets a database that is not a local *_test database. Run it yourself if you really mean to; Claude must not.");
  }
  return decision(
    "ask",
    script
      ? "this runs a SQL script or stdin against a database that isn't provably a local *_test database. Approve only if you know the script is safe for that target."
      : "destructive database command and the target database can't be determined. Use a literal local *_test database URL, or approve only if you're sure.",
  );
}

// --- Protected files -----------------------------------------------------------------------

const EXCEPTIONS_FILE = /(^|\/)security\/exceptions\.ya?ml$/i;
const GOVERNANCE_FILE = /(^|\/)security\/(exceptions|baseline|flags)\.ya?ml$/i;
const IGNORE_FILE = /(^|\/)(\.semgrepignore|\.gitleaksignore|\.trivyignore(\.yaml)?|osv-scanner\.toml|\.snyk)$/i;
const SECURITY_TAG = /@security\b/;
/** Shell verbs that change or remove the files they name. Plain reads (cat, grep, less, git diff) are not here. */
const SHELL_WRITE = /\bsed\s+(-\w*\s+)*-i|\bperl\s+(-\w+\s+)*-\w*i|\b(rm|mv|cp|tee|truncate|dd|shred|unlink|install)\b|\bgit\s+(rm|mv|checkout|restore)\b|>{1,2}|\b(node|python3?|ruby)\s+-(e|c)\b/;

function checkShellWrites(command, cwd) {
  if (!SHELL_WRITE.test(command)) return undefined;
  const tokens = command.match(/[^\s'"`;|&<>()]+/g) ?? [];
  for (const token of tokens) {
    const path = token.replaceAll("\\", "/");
    if (GOVERNANCE_FILE.test(path) || IGNORE_FILE.test(path)) {
      return decision("ask", `this shell command may change ${token}. Approvals, baseline statuses and scanner ignores are human decisions; prefer an Edit the guard can inspect.`);
    }
    if (isTagged(resolve(cwd || ".", token))) {
      return decision("ask", `this shell command may change or remove ${token}, which contains protected @security tests. That needs approval and per-test mutation proof.`);
    }
  }
  return undefined;
}

function readText(path) {
  try {
    return statSync(path).isFile() ? readFileSync(path, "utf8") : "";
  } catch {
    return "";
  }
}

function isTagged(path) {
  return !path.endsWith(".md") && SECURITY_TAG.test(readText(path));
}

// --- Edits ---------------------------------------------------------------------------------

const SUPPRESSIONS = [
  { pattern: /\bnosem(grep)?\b/g, name: "nosemgrep" },
  { pattern: /eslint-disable(-next-line|-line)?[^\S\n]*(\*\/|--|$)/gm, name: "blanket eslint-disable" },
  { pattern: /eslint-disable[^\n]*\b(security|security-node|no-unsanitized|regexp|no-secrets)\//g, name: "security eslint-disable" },
  { pattern: /["'](security|security-node|no-unsanitized|no-secrets)\/[^"']+["']\s*:\s*\[?\s*["']?(off|0)\b/g, name: "security lint rule turned off" },
  { pattern: /\bgitleaks:allow\b/g, name: "gitleaks:allow" },
  { pattern: /\bosv-scanner\b[^\n]*\bignore\b|\[\[IgnoredVulns\]\]/g, name: "osv-scanner ignore" },
  { pattern: /\btrivy:ignore\b/g, name: "trivy ignore" },
  { pattern: /--exclude-rule\b|--exclude=\S*semgrep|\bcontinue-on-error:\s*true/g, name: "scanner switched off in CI" },
];

const count = (pattern, text) => (text.match(pattern) ?? []).length;

/** Every approver value in a YAML or JSON exceptions file, in any block, flow or JSON style. */
function approversIn(text) {
  const values = [];
  for (const m of text.matchAll(/["']?approver["']?\s*:[^\S\n]*("([^"\n]*)"|'([^'\n]*)'|([^,}\]\n]*))/gi)) {
    const value = m[2] ?? m[3] ?? (m[4] ?? "").replace(/\s#.*$|^#.*$/, "");
    if (value.trim() !== "") values.push(value.trim());
  }
  return values;
}

/** The file's text before and after the tool call. */
function beforeAndAfter(toolName, input, absolute) {
  const before = readText(absolute);
  if (toolName === "Write") return [before, String(input.content ?? "")];
  if (toolName === "NotebookEdit") return [before, before + "\n" + String(input.new_source ?? "")];
  const edits = toolName === "MultiEdit" && Array.isArray(input.edits) ? input.edits : [input];
  let [old, after] = [before, before];
  for (const edit of edits) {
    const from = String(edit?.old_string ?? "");
    const to = String(edit?.new_string ?? "");
    if (from && after.includes(from)) {
      after = edit?.replace_all ? after.split(from).join(to) : after.replace(from, to);
    } else {
      // An edit the guard can't place (file unreadable, text not found) is judged on its own strings.
      old += `\n${from}`;
      after += `\n${to}`;
    }
  }
  return [old, after];
}

function checkEdit(toolName, input, cwd) {
  const filePath = typeof input.file_path === "string" ? input.file_path : typeof input.notebook_path === "string" ? input.notebook_path : "";
  if (!filePath) return undefined;
  const absolute = resolve(cwd || ".", filePath);
  const normalized = absolute.replaceAll("\\", "/");
  const [before, after] = beforeAndAfter(toolName, input, absolute);

  if (EXCEPTIONS_FILE.test(normalized)) {
    const existing = approversIn(before);
    if (approversIn(after).some((value) => !existing.includes(value))) {
      return decision("deny", "only a human may approve a risk exception. Leave `approver:` empty for the owner to fill in.");
    }
  }
  if (IGNORE_FILE.test(normalized) && after !== before) {
    return decision("ask", `this edit changes ${basename(filePath)}, a scanner ignore file. Each ignore needs a human-approved entry in security/exceptions.yaml.`);
  }
  if (normalized.endsWith(".md")) return undefined;

  for (const { pattern, name } of SUPPRESSIONS) {
    if (count(pattern, after) > count(pattern, before)) {
      return decision("ask", `this edit adds a scanner suppression (${name}). Suppressions are never a fix; each needs a human-approved entry in security/exceptions.yaml.`);
    }
  }
  if (SECURITY_TAG.test(before)) {
    return decision("ask", `${filePath} contains protected @security tests. Changing them needs approval, and merging or deleting them needs per-test mutation proof.`);
  }
  return undefined;
}

// --- Entry ---------------------------------------------------------------------------------

function decision(permissionDecision, reason) {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision,
      permissionDecisionReason: `Groundwork guard: ${reason}`,
    },
  };
}

/** Pure decision function, exported for tests. Returns a hook output object or undefined. */
export function decide(payload, env = process.env) {
  if (!payload || typeof payload !== "object") return undefined;
  const toolName = payload.tool_name;
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};
  if (toolName === "Bash" && typeof input.command === "string") {
    return checkDatabase(input.command, env) ?? checkShellWrites(input.command, payload.cwd);
  }
  if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(toolName)) return checkEdit(toolName, input, payload.cwd);
  return undefined;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let payload;
  try {
    payload = JSON.parse(await readStdin());
  } catch {
    process.exit(0);
  }
  const result = decide(payload);
  if (result) process.stdout.write(JSON.stringify(result));
  process.exit(0);
}

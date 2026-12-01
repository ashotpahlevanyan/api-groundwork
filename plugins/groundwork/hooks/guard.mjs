#!/usr/bin/env node
// Groundwork guard: a PreToolUse hook that turns the skills' safety rules into mechanics.
//
//  1. Destructive database commands are denied when they target a non-test database, and
//     need explicit approval when the target can't be determined.
//  2. Scanner suppressions (nosemgrep, security eslint-disable, gitleaks:allow) need approval,
//     because each one requires an entry in security/exceptions.yaml.
//  3. Edits to protected tests (files containing the @security tag) need approval.
//  4. Claude may draft risk acceptances but never fill in the approver.
//
// Output follows the Claude Code hook protocol: JSON on stdout with a permissionDecision,
// or no output (exit 0) to defer to the normal permission flow. The guard fails open on
// malformed input so it never wedges a session; CI remains the hard gate.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DESTRUCTIVE_DB = [
  /\bprisma\s+migrate\s+reset\b/i,
  /\bprisma\s+db\s+push\b[^\n]*--(force-reset|accept-data-loss)\b/i,
  /\bdrizzle-kit\s+(push|drop)\b[^\n]*--force\b/i,
  /\bdropdb\b/i,
  /\b(knex\s+migrate:rollback\s+--all|sequelize(-cli)?\s+db:drop|typeorm\s+schema:drop|npx\s+supabase\s+db\s+reset)\b/i,
  /\bDROP\s+(DATABASE|SCHEMA|TABLE|OWNED)\b/i,
  /\bTRUNCATE\b/i,
  /\bDELETE\s+FROM\s+\w+\s*;?\s*$/im,
];

const DB_URL = /\b(postgres(?:ql)?|mysql|mariadb):\/\/[^\s'"`]+/i;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "db", "database", "host.docker.internal"]);

const SUPPRESSIONS = [
  { pattern: /\bnosemgrep\b/, name: "nosemgrep" },
  { pattern: /eslint-disable[^\n]*\b(security|no-unsanitized|regexp)\//, name: "security eslint-disable" },
  { pattern: /\bgitleaks:allow\b/, name: "gitleaks:allow" },
  { pattern: /\bosv-scanner\b[^\n]*\bignore\b|\[\[IgnoredVulns\]\]/, name: "osv-scanner ignore" },
  { pattern: /\btrivy:ignore\b|^\s*CVE-\d{4}-\d+\s*$/m, name: "trivy ignore" },
];

const SECURITY_TAG = /@security\b/;

/** Classifies a database URL as test, non-test, or unknown. */
export function classifyDatabaseUrl(url) {
  if (!url) return "unknown";
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "unknown";
  }
  const host = parsed.hostname.toLowerCase();
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  return LOCAL_HOSTS.has(host) && /_test$/.test(name) ? "test" : "non-test";
}

function decision(permissionDecision, reason) {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision,
      permissionDecisionReason: `Groundwork guard: ${reason}`,
    },
  };
}

function checkBash(command, env) {
  if (!DESTRUCTIVE_DB.some((pattern) => pattern.test(command))) return undefined;
  const inline = command.match(DB_URL)?.[0];
  const target = classifyDatabaseUrl(inline ?? env.DATABASE_URL);
  if (target === "test") return undefined;
  if (target === "non-test") {
    return decision(
      "deny",
      "this destructive database command targets a database that is not a local *_test database. Run it yourself if you really mean to; Claude must not.",
    );
  }
  return decision(
    "ask",
    "destructive database command and the target database can't be determined. Set DATABASE_URL to a local *_test database, or approve only if you're sure.",
  );
}

function newTextOf(toolName, input) {
  if (toolName === "Write") return String(input.content ?? "");
  if (toolName === "Edit") return String(input.new_string ?? "");
  if (toolName === "MultiEdit" && Array.isArray(input.edits)) return input.edits.map((e) => String(e?.new_string ?? "")).join("\n");
  return "";
}

function oldTextOf(toolName, input) {
  if (toolName === "Edit") return String(input.old_string ?? "");
  if (toolName === "MultiEdit" && Array.isArray(input.edits)) return input.edits.map((e) => String(e?.old_string ?? "")).join("\n");
  return "";
}

function checkEdit(toolName, input, cwd) {
  const filePath = typeof input.file_path === "string" ? input.file_path : "";
  if (!filePath) return undefined;
  const added = newTextOf(toolName, input);
  const removed = oldTextOf(toolName, input);
  const absolute = resolve(cwd || ".", filePath);
  const normalized = absolute.replaceAll("\\", "/");

  if (/\/security\/exceptions\.ya?ml$/.test(normalized)) {
    const approver = added.match(/^\s*-?\s*approver:\s*["']?([^"'\n#]*)/m);
    if (approver && approver[1] && approver[1].trim() !== "") {
      return decision("deny", "only a human may approve a risk exception. Leave `approver:` empty for the owner to fill in.");
    }
  }

  for (const { pattern, name } of SUPPRESSIONS) {
    if (pattern.test(added) && !pattern.test(removed)) {
      return decision(
        "ask",
        `this edit adds a scanner suppression (${name}). Suppressions are never a fix; each needs a human-approved entry in security/exceptions.yaml.`,
      );
    }
  }

  let current = "";
  try {
    if (existsSync(absolute)) current = readFileSync(absolute, "utf8");
  } catch {
    current = "";
  }
  if (SECURITY_TAG.test(current)) {
    return decision(
      "ask",
      `${filePath} contains protected @security tests. Changing them needs approval, and merging or deleting them needs per-test mutation proof.`,
    );
  }
  return undefined;
}

/** Pure decision function, exported for tests. Returns a hook output object or undefined. */
export function decide(payload, env = process.env) {
  if (!payload || typeof payload !== "object") return undefined;
  const toolName = payload.tool_name;
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};
  if (toolName === "Bash" && typeof input.command === "string") return checkBash(input.command, env);
  if (toolName === "Edit" || toolName === "Write" || toolName === "MultiEdit") return checkEdit(toolName, input, payload.cwd);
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

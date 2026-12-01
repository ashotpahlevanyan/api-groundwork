#!/usr/bin/env node
// Groundwork guard: a PreToolUse hook that turns the skills' safety rules into mechanics.
//
//  1. Destructive database commands are denied when they target a non-test database, and
//     need explicit approval when the target can't be determined.
//  2. Scanner suppressions need approval, because each one requires an entry in
//     security/exceptions.yaml. So do shell writes to the exceptions, baseline and scanner
//     ignore files, and changes to or deletion of protected tests (files tagged @security).
//  3. Claude may draft risk acceptances but never fill in the approver.
//
// Output follows the Claude Code hook protocol: JSON on stdout with a permissionDecision,
// or no output (exit 0) to defer to the normal permission flow. The guard is a tripwire,
// not a sandbox: it fails open on malformed input so it never wedges a session, and
// `groundwork check` in CI remains the hard gate.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Longer inputs are not pattern-matched (that could outrun the hook timeout); they ask instead. */
const MAX_INPUT = 100_000;

// --- Splitting a shell command ---------------------------------------------------------------

/** Splits a command line into simple commands at ;, &&, ||, | and newlines outside quotes and heredocs. */
function segmentsOf(command) {
  const segments = [];
  let current = "";
  let quote = "";
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = "";
      else if (ch === "\\" && quote === '"') current += command[i++] ?? "";
      current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
      // A heredoc belongs to the command that reads it; keep its body in that segment.
      const marker = command.slice(i + 2).match(/^-?\s*['"]?(\w+)['"]?/);
      const end = marker ? command.indexOf(`\n${marker[1]}`, i) : -1;
      const stop = end === -1 ? command.length : end + marker[1].length + 1;
      current += command.slice(i, stop);
      i = stop - 1;
      continue;
    }
    const two = command.slice(i, i + 2);
    if (two === "&&" || two === "||") {
      segments.push(current);
      current = "";
      i++;
    } else if (ch === ";" || ch === "|" || ch === "\n") {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  segments.push(current);
  return segments.map((s) => s.trim()).filter(Boolean);
}

/** Words of a simple command (quotes removed), without leading VAR=value assignments and wrappers like sudo or docker exec. */
function wordsOf(segment) {
  const words = (segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, ""));
  let i = 0;
  for (;;) {
    const w = words[i];
    if (w === undefined) break;
    if (/^\w+=/.test(w) || ["sudo", "env", "time", "nice", "nohup", "exec", "command", "npx", "bunx", "dotenv", "-e", "--"].includes(w)) i++;
    else if (/^\.env/.test(w) && words[i - 1] === "-e") i++;
    else if (w === "pnpm" && words[i + 1] === "exec") i += 2;
    else if ((w === "docker" || w === "podman") && words[i + 1] === "exec") {
      i += 2;
      while (words[i]?.startsWith("-")) i += /^-(u|w|e|-user|-workdir|-env)$/.test(words[i]) ? 2 : 1;
      i++;
    } else if (w === "docker" && words[i + 1] === "compose" && words[i + 2] === "exec") {
      i += 3;
      while (words[i]?.startsWith("-")) i++;
      i++;
    } else if (w === "kubectl" && words[i + 1] === "exec") {
      const dashes = words.indexOf("--", i);
      i = dashes === -1 ? words.length : dashes + 1;
    } else break;
  }
  return words.slice(i);
}

const commandWord = (words) => basename(words[0] ?? "");

// --- Destructive database commands ---------------------------------------------------------

/** Tools and scripts that destroy data whatever SQL they run. Checked per segment. */
const DESTRUCTIVE_TOOLS = [
  /\bprisma\s+migrate\s+reset\b/i,
  /\bprisma\s+db\s+push\b.*--(force-reset|accept-data-loss)\b/i,
  /\bprisma\s+db\s+execute\b/i,
  /\bdrizzle-kit\s+(push|drop)\b/i,
  /\bdropdb\b/i,
  /\bmysqladmin\b.*\bdrop\b/i,
  /\bknex\s+migrate:rollback\b.*--all\b/i,
  /\bsequelize(-cli)?\s+db:drop\b/i,
  /\btypeorm\s+schema:drop\b/i,
  /\bsupabase\s+db\s+reset\b/i,
  /\b(rails|rake)\s+db:(drop|reset|purge|schema:load|truncate_all)\b/i,
  /\bmanage\.py\s+(flush|reset_db)\b/i,
  // Project scripts whose names say they wipe or reset a database, in either word order.
  /\b(npm|pnpm|yarn|bun)\s+(run\s+)?[\w:-]*\b((db|database|migrate|migration|schema)[:-](reset|drop|wipe|purge|truncate|nuke|push|fresh)|(reset|drop|wipe|purge|truncate|nuke|fresh)[:-](db|database|schema))\b/i,
];

const DB_CLIENTS = new Set(["psql", "pgcli", "mysql", "mariadb", "sqlite3", "duckdb", "clickhouse-client", "cockroach", "mongosh", "mongo", "redis-cli"]);
const DESTRUCTIVE_SQL = [
  /\bDROP\s+(DATABASE|SCHEMA|TABLE|OWNED|INDEX|VIEW|MATERIALIZED\s+VIEW|ROLE|USER|SEQUENCE|TYPE|FUNCTION|EXTENSION)\b/i,
  /\bTRUNCATE\b/i,
  /\bDELETE\s+(?:[\w."`]+(?:\s*,\s*[\w."`]+)*\s+)?FROM\b/i,
  /\bALTER\s+TABLE\s+[\w."`]+\s+(?:\w+\s+){0,3}DROP\b/i,
  /\bdropDatabase\b|\.drop\s*\(\s*\)|\.(deleteMany|remove)\s*\(\s*\{\s*\}\s*\)|\bdrop\s*:/,
  /\bFLUSH(ALL|DB)\b/i,
];
/** A client fed a script file or stdin can run anything. */
const CLIENT_SCRIPT = /\s(-f|--file)(\s|=)|\s<\s*[^\s<]|--eval-file\b/;

const DB_URL = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/[^\s'"`;|&)]+/gi;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "db", "database", "host.docker.internal"]);
/** Ways a command picks its own database, so the hook's DATABASE_URL says nothing about it. */
const SELF_TARGETING = [/\$\{?\w|\$\(|`/, /\bDATABASE_URL\s*=/, /\b(PG|MYSQL_|MONGO|REDIS)\w*\s*=/, /\bdotenv\b/, /--env-file\b/, /\bexport\s+\w*(DATABASE|PG|MYSQL)/i, /(^|[\s;&|])(source|\.)\s+\S*env/];

const RANK = { test: 0, unknown: 1, "non-test": 2 };
const worst = (verdicts) => verdicts.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "test");
const hostVerdict = (host, name) =>
  !host ? "unknown" : !LOCAL_HOSTS.has(host.toLowerCase()) ? "non-test" : name === undefined ? "unknown" : /_test$/.test(name) ? "test" : "non-test";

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
  const host = parsed.searchParams.get("host") ?? parsed.searchParams.get("hostaddr") ?? parsed.hostname;
  const name = parsed.searchParams.get("dbname") ?? decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  return hostVerdict(host, name);
}

/** Every value of a client option, short (-h x, -hx) or long (--host x, --host=x). */
function optionValues(words, short, long) {
  const values = [];
  words.forEach((w, i) => {
    if (w === short || w === `--${long}`) values.push(words[i + 1]);
    else if (w.startsWith(`--${long}=`)) values.push(w.slice(long.length + 3));
    else if (w.startsWith(short) && w.length > short.length && !w.startsWith("--")) values.push(w.slice(short.length));
  });
  return values.filter((v) => v !== undefined);
}

/** The worst target a database client segment can reach. Clients don't read DATABASE_URL, so no explicit target means unknown. */
function clientTarget(words, segment) {
  const verdicts = (segment.match(DB_URL) ?? []).map(classifyDatabaseUrl);
  for (const conninfo of segment.match(/(?:^|["'\s])(?:host|hostaddr|dbname|service)=\S+(?:\s+\w+=\S+)*/g) ?? []) {
    const field = (k) => conninfo.match(new RegExp(`\\b${k}=([^\\s"']+)`))?.[1];
    verdicts.push(field("service") ? "unknown" : hostVerdict(field("host") ?? field("hostaddr"), field("dbname")));
  }
  const hosts = optionValues(words, "-h", "host");
  const names = [...optionValues(words, "-d", "dbname"), ...optionValues(words, "-D", "database")];
  if (hosts.length || names.length) {
    for (const host of hosts.length ? hosts : [undefined]) for (const name of names.length ? names : [undefined]) verdicts.push(hostVerdict(host, name));
  }
  if (verdicts.length === 0) verdicts.push("unknown");
  return worst(verdicts);
}

function toolTarget(segment, env) {
  const urls = segment.match(DB_URL) ?? [];
  return urls.length ? worst(urls.map(classifyDatabaseUrl)) : classifyDatabaseUrl(env.DATABASE_URL);
}

/** Removes /* … *\/ and -- comments so they can't split SQL keywords. Linear: no backtracking on long input. */
function stripSqlComments(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("/*", i);
    if (open === -1) break;
    const close = text.indexOf("*/", open + 2);
    out += `${text.slice(i, open)} `;
    i = close === -1 ? text.length : close + 2;
  }
  return (out + text.slice(i)).replace(/--[^\S\n][^\n]*|--$/gm, " ");
}

function checkDatabase(command, segments, env) {
  const verdicts = [];
  let destructive = false;
  let script = false;
  for (const segment of segments) {
    const words = wordsOf(segment);
    const client = DB_CLIENTS.has(commandWord(words));
    const destroys = DESTRUCTIVE_TOOLS.some((p) => p.test(segment)) || (client && DESTRUCTIVE_SQL.some((p) => p.test(stripSqlComments(segment))));
    const runsScript = !destroys && client && CLIENT_SCRIPT.test(segment);
    if (!destroys && !runsScript) continue;
    destructive ||= destroys;
    script ||= runsScript;
    verdicts.push(client ? clientTarget(words, segment) : toolTarget(segment, env));
  }
  if (verdicts.length === 0) return undefined;
  if (SELF_TARGETING.some((p) => p.test(command))) verdicts.push("unknown");
  const target = worst(verdicts);
  if (target === "test") return undefined;
  if (target === "non-test" && destructive) {
    return decision("deny", "this destructive database command targets a database that is not a local *_test database. Run it yourself if you really mean to; Claude must not.");
  }
  return decision(
    "ask",
    destructive
      ? "destructive database command and the target database can't be determined. Name a local *_test database explicitly, or approve only if you're sure."
      : "this runs a SQL script or stdin against a database that isn't provably a local *_test database. Approve only if you know the script is safe for that target.",
  );
}

// --- Protected files changed from the shell ------------------------------------------------

const EXCEPTIONS_FILE = /(^|\/)security\/exceptions\.ya?ml$/i;
const GOVERNANCE_FILE = /(^|\/)security\/(exceptions|baseline|flags)\.ya?ml$/i;
const IGNORE_FILE = /(^|\/)(\.semgrepignore|\.gitleaksignore|\.trivyignore(\.yaml)?|osv-scanner\.toml|\.snyk)$/i;
const SECURITY_TAG = /@security\b/;
/** Commands that only read the files they name. */
const READ_ONLY = new Set(["cat", "less", "more", "head", "tail", "grep", "egrep", "fgrep", "rg", "wc", "diff", "ls", "stat", "file", "bat", "jq", "echo", "printf", "test", "["]);
const READ_ONLY_GIT = new Set(["diff", "log", "show", "status", "blame", "grep", "ls-files"]);
/** Commands that change or remove the files they name. */
const WRITERS = new Set(["rm", "mv", "cp", "tee", "truncate", "dd", "shred", "unlink", "ln", "patch", "install", "rsync"]);
const SCAN_LIMIT = 5_000;

function writes(words, segment) {
  const word = commandWord(words);
  if (WRITERS.has(word)) return true;
  if (word === "git") return /^(rm|mv|checkout|restore|clean|apply|am|reset)$/.test(words[1] ?? "");
  if (word === "sed" || word === "perl") return words.some((w) => /^-\w*i|^--in-place/.test(w));
  if (word === "awk" || word === "gawk") return words.includes("inplace");
  if (word === "yq") return words.some((w) => /^-\w*i$|^--inplace/.test(w));
  if (word === "find") return words.some((w) => w === "-delete" || w === "-exec" || w === "-execdir");
  // Interpreters only when they run inline code; `node --test tests/` or `python script.py` just read.
  if (/^(node|python\d?(\.\d+)?|ruby|deno|bun|php)$/.test(word)) return words.some((w) => /^(-e|-c|-p|--eval|--print|-)$/.test(w)) || segment.includes("<<");
  // Output redirection into a file (not into /dev/null or another descriptor).
  return />{1,2}\s*(?!&|\/dev\/null)[^\s>&]/.test(segment.replace(/\d*>&\d+|&>\s*\/dev\/null/g, ""));
}

function readsOnly(words) {
  const word = commandWord(words);
  if (word === "git") return READ_ONLY_GIT.has(words[1] ?? "");
  if (word === "yq") return !words.some((w) => /^-\w*i$|^--inplace/.test(w));
  return READ_ONLY.has(word);
}

function readText(path) {
  try {
    return statSync(path).isFile() ? readFileSync(path, "utf8") : "";
  } catch {
    return "";
  }
}

const isTagged = (path) => !path.endsWith(".md") && SECURITY_TAG.test(readText(path));

/** True when a directory holds a tagged file, or is too big to scan (then the caller asks). */
function holdsTagged(dir, match = () => true) {
  let seen = 0;
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      if (++seen > SCAN_LIMIT) return true;
      const path = join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== ".git" && walk(path)) return true;
      } else if (match(entry.name) && isTagged(path)) return true;
    }
    return false;
  };
  return walk(dir);
}

const globToRegExp = (glob) => new RegExp(`^${glob.replace(/[.+^${}()|\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`);

function kindOf(path) {
  try {
    return statSync(path).isDirectory() ? "dir" : "file";
  } catch {
    return "none";
  }
}

/** Does a writing segment reach a file tagged @security? Paths resolve against the cwd and any directory the command cd's into. */
function reachesTagged(words, bases) {
  const word = commandWord(words);
  if (word === "git" && words[1] === "clean") return bases.some((b) => holdsTagged(b));
  if (word === "find") {
    const start = words[1] && !words[1].startsWith("-") ? words[1] : ".";
    const name = words[words.indexOf("-name") + 1];
    return bases.some((b) => holdsTagged(resolve(b, start), name && words.includes("-name") ? (n) => globToRegExp(name).test(n) : undefined));
  }
  for (const token of words.slice(1)) {
    if (token.startsWith("-")) continue;
    for (const base of bases) {
      const path = resolve(base, token);
      if (/[*?[]/.test(token)) {
        const dir = dirname(path);
        if (/[*?[]/.test(dir) ? holdsTagged(base) : holdsTagged(dir, (n) => globToRegExp(basename(path)).test(n))) return true;
        continue;
      }
      const kind = kindOf(path);
      if ((kind === "file" && isTagged(path)) || (kind === "dir" && holdsTagged(path))) return true;
    }
  }
  return false;
}

function checkShellWrites(segments, cwd) {
  const bases = [resolve(cwd || ".")];
  for (const segment of segments) {
    const words = wordsOf(segment);
    if (commandWord(words) === "cd" && words[1]) {
      bases.push(resolve(bases[bases.length - 1], words[1]));
      continue;
    }
    const names = segment.match(/[^\s'"`;|&<>()=]+/g) ?? [];
    const governance = names.find((t) => GOVERNANCE_FILE.test(t.replaceAll("\\", "/")) || IGNORE_FILE.test(t.replaceAll("\\", "/")));
    if (governance && (!readsOnly(words) || writes(words, segment))) {
      return decision("ask", `this command may change ${governance}. Approvals, baseline statuses and scanner ignores are human decisions; prefer an Edit the guard can inspect.`);
    }
    if (writes(words, segment) && reachesTagged(words, bases)) {
      return decision("ask", "this command may change or delete protected @security tests. That needs approval and per-test mutation proof.");
    }
  }
  return undefined;
}

// --- Edits ---------------------------------------------------------------------------------

const SUPPRESSIONS = [
  { pattern: /\bnosem(grep)?\b/gi, name: "nosemgrep" },
  { pattern: /eslint-disable(-next-line|-line)?[^\S\n]*(\*\/|--|$)/gm, name: "blanket eslint-disable" },
  { pattern: /eslint-disable[^\n]*\b(security|security-node|no-unsanitized|regexp|no-secrets)\//g, name: "security eslint-disable" },
  { pattern: /["']?\b(security|security-node|no-unsanitized|no-secrets)\/[\w-]+["']?\s*:\s*\[?\s*["']?(off|0)\b/g, name: "security lint rule turned off" },
  { pattern: /\bgitleaks:allow\b/g, name: "gitleaks:allow" },
  { pattern: /\bosv-scanner\b[^\n]{0,200}\bignore\b|\[\[IgnoredVulns\]\]/g, name: "osv-scanner ignore" },
  { pattern: /\btrivy:ignore\b/g, name: "trivy ignore" },
  { pattern: /--exclude-rule\b|--exclude=\S*semgrep|\bcontinue-on-error:\s*(?!false\b)\S/g, name: "scanner switched off in CI" },
  { pattern: /\b(semgrep|gitleaks|osv-scanner|trivy|zap[\w.-]*|squawk|schemathesis|npm\s+audit|groundwork)\b[^\n|]{0,200}\|\|\s*(true|:|exit\s+0)\b/g, name: "scanner failure ignored" },
];

const count = (pattern, text) => (text.match(pattern) ?? []).length;

/** YAML comments removed: a name in a comment approves nothing. */
const uncommented = (text) => text.replace(/(^|\s)#[^\n]*/g, "$1");

/** Approver values (as a multiset) in any block, flow or JSON style, including a value on the following line. */
function approversIn(text) {
  const values = [];
  for (const m of uncommented(text).matchAll(/["']?approver["']?\s*:[^\S\n]*(?:"([^"\n]*)"|'([^'\n]*)'|([^,}\]\n]*))(?:\n([^\S\n]+)(\S[^\n]*))?/gi)) {
    let value = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (value === "" && m[5] && !/^-|^[\w"'-]+\s*:/.test(m[5])) value = m[5].trim();
    if (value !== "") values.push(value);
  }
  return values;
}

/** Constructs the guard can't read reliably in an exceptions file: escaped keys, anchors, aliases, merge keys, directives. */
const OPAQUE_YAML = [/["'][^"'\n]*\\[^"'\n]*["']\s*:/g, /<<\s*:/g, /(^|[\s:,[{-])[&*][\w-]+/gm, /^%/gm];

function approvalAdded(before, after) {
  const remaining = approversIn(before);
  for (const value of approversIn(after)) {
    const at = remaining.indexOf(value);
    if (at === -1) return true;
    remaining.splice(at, 1);
  }
  return OPAQUE_YAML.some((p) => count(p, uncommented(after)) > count(p, uncommented(before)));
}

/** The file's text before and after the tool call. */
function beforeAndAfter(toolName, input, absolute) {
  const before = readText(absolute);
  if (toolName === "Write") return [before, String(input.content ?? "")];
  if (toolName === "NotebookEdit") return [before, `${before}\n${String(input.new_source ?? "")}`];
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
  if (after.length > MAX_INPUT) return decision("ask", "this edit is too large for the guard to inspect quickly. Review it yourself.");

  if (EXCEPTIONS_FILE.test(normalized) && approvalAdded(before, after)) {
    return decision("deny", "only a human may approve a risk exception. Leave `approver:` empty for the owner to fill in, and keep the file plain YAML (no anchors, merge keys or escaped keys).");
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
    if (input.command.length > MAX_INPUT) return decision("ask", "this command is too long for the guard to inspect quickly. Review it yourself.");
    const segments = segmentsOf(input.command);
    return checkDatabase(input.command, segments, env) ?? checkShellWrites(segments, payload.cwd);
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

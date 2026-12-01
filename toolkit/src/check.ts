import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { daysBetween, parseDate } from "./dates.ts";
import { ConfigError, isRecord, readOptionalYaml, readYaml } from "./load.ts";
import {
  SEVERITIES,
  STATUSES,
  VERIFY_TYPES,
  type BaselineEntry,
  type Catalog,
  type CatalogControl,
  type CheckResult,
  type ControlResult,
  type ExceptionEntry,
  type FeatureFlag,
  type Finding,
  type Severity,
  type VerifyType,
} from "./types.ts";

export const MAX_EXCEPTION_DAYS = 90;
export const MAX_FLAG_DAYS = 30;
export const DEFAULT_EVIDENCE_AGE_DAYS = 180;

/**
 * Approvers that are clearly not a human. Exceptions must be approved by a person.
 * Substring match, so "ClaudeAI" and "Claude_Code" are caught; "ai" and "bot" only as separate words so names like Aiden or Talbot pass.
 */
const NON_HUMAN_APPROVER = /claude|anthropic|chatgpt|gpt|openai|copilot|gemini|llm|assistant|agent|automation|dependabot|renovate|github-actions|(^|[^a-z])(ai|bot)([^a-z]|$)/i;

/** Values that fill the approver field without naming anyone. */
const PLACEHOLDER_APPROVER = /^(tbd|tba|todo|n\/?a|none|nobody|unknown|pending|[\W_]*)$/i;

/** Where the shipped Semgrep rules sit relative to the running code (toolkit/src, toolkit/dist or the plugin's bin/). */
const SHIPPED_SEMGREP_DIRS = ["../semgrep/rules", "../semgrep"].map((p) => join(dirname(fileURLToPath(import.meta.url)), p));

/** Where a project keeps its own Semgrep rules. */
const PROJECT_SEMGREP_DIRS = [".semgrep", "semgrep", "tools/semgrep"];

export interface CheckOptions {
  root: string;
  catalog: Catalog;
  today: Date;
  /** Treat Medium/Low failures and warnings as blocking. */
  strict?: boolean;
  baselinePath?: string;
  exceptionsPath?: string;
  flagsPath?: string;
}

interface ResolvedControl {
  id: string;
  severity: Severity;
  area: string;
  applies: string;
  verifyType: VerifyType;
  requirement: string;
}

function isBlockingSeverity(severity: Severity): boolean {
  return severity === "C" || severity === "H";
}

export function runCheck(options: CheckOptions): CheckResult {
  const findings: Finding[] = [];
  const error = (code: string, message: string, control?: string) =>
    findings.push(control === undefined ? { level: "error", code, message } : { level: "error", code, message, control });
  const warn = (code: string, message: string, control?: string) =>
    findings.push(control === undefined ? { level: "warning", code, message } : { level: "warning", code, message, control });
  const failBySeverity = (severity: Severity, code: string, message: string, control: string) =>
    isBlockingSeverity(severity) || options.strict ? error(code, message, control) : warn(code, message, control);

  const baselinePath = options.baselinePath ?? join(options.root, "security", "baseline.yaml");
  const exceptionsPath = options.exceptionsPath ?? join(options.root, "security", "exceptions.yaml");
  const flagsPath = options.flagsPath ?? join(options.root, "security", "flags.yaml");

  const raw = readYaml(baselinePath);
  if (!isRecord(raw) || raw["version"] !== 1 || !Array.isArray(raw["controls"])) {
    throw new ConfigError(`${baselinePath}: expected { version: 1, project, contexts, controls: [...] }`);
  }
  const project = typeof raw["project"] === "string" ? raw["project"] : "(unnamed project)";
  const contexts = Array.isArray(raw["contexts"]) ? raw["contexts"].filter((c): c is string => typeof c === "string") : [];
  const ageSetting = raw["max_evidence_age_days"];
  let maxEvidenceAge = DEFAULT_EVIDENCE_AGE_DAYS;
  if (typeof ageSetting === "number" && Number.isInteger(ageSetting) && ageSetting > 365) {
    error("evidence-age-too-long", `max_evidence_age_days is ${ageSetting}; it may not exceed 365.`);
  } else if (typeof ageSetting === "number" && Number.isInteger(ageSetting) && ageSetting >= 1) {
    maxEvidenceAge = ageSetting;
  } else if (ageSetting !== undefined) {
    error("evidence-age-invalid", `max_evidence_age_days must be a whole number of days from 1 to 365; got ${String(ageSetting)}.`);
  }

  const knownContexts = new Set(options.catalog.controls.map((c) => c.applies).filter((a) => a !== "always"));
  for (const context of contexts) {
    if (!knownContexts.has(context)) {
      error("unknown-context", `Context "${context}" is not used by any catalog control. Known: ${[...knownContexts].sort().join(", ")}.`);
    }
  }

  const catalogById = new Map<string, CatalogControl>(options.catalog.controls.map((c) => [c.id, c]));
  const exceptions = loadExceptions(exceptionsPath, findings);
  const exceptionsByControl = new Map<string, ExceptionEntry[]>();
  for (const entry of exceptions) {
    const list = exceptionsByControl.get(entry.control) ?? [];
    list.push(entry);
    exceptionsByControl.set(entry.control, list);
  }

  const seen = new Set<string>();
  const results: ControlResult[] = [];

  raw["controls"].forEach((item, index) => {
    if (!isRecord(item) || typeof item["id"] !== "string") {
      error("malformed-entry", `controls[${index}] must be a mapping with an "id".`);
      return;
    }
    const entry = item as unknown as BaselineEntry;
    const id = entry.id;
    if (seen.has(id)) {
      error("duplicate-control", `Control ${id} appears more than once.`, id);
      return;
    }
    seen.add(id);

    const resolved = resolveControl(entry, catalogById.get(id), findings);
    if (!resolved) return;

    if (!STATUSES.includes(entry.status)) {
      error("invalid-status", `Status must be one of ${STATUSES.join(", ")}.`, id);
      return;
    }
    results.push({
      id,
      severity: resolved.severity,
      area: resolved.area,
      status: entry.status,
      requirement: resolved.requirement,
    });

    switch (entry.status) {
      case "PASS":
        checkPass(entry, resolved, options, maxEvidenceAge, failBySeverity, error);
        break;
      case "FAIL":
        failBySeverity(resolved.severity, "control-failing", `${labelFor(resolved.severity)} control is failing: ${resolved.requirement}`, id);
        break;
      case "NA":
        checkNotApplicable(entry, resolved, contexts, error, warn);
        break;
      case "EXCEPTION":
        checkException(resolved, exceptionsByControl.get(id) ?? [], options.today, error);
        break;
    }
  });

  for (const control of options.catalog.controls) {
    if (!seen.has(control.id)) {
      error(
        "missing-control",
        `Control ${control.id} is in the catalog but not in the baseline. Add it (use NA with a justification if it doesn't apply).`,
        control.id,
      );
    }
  }

  for (const [control, entries] of exceptionsByControl) {
    const status = results.find((r) => r.id === control)?.status;
    if (status !== "EXCEPTION") {
      warn("stale-exception", `exceptions.yaml has ${entries.length} entry(ies) for ${control}, which is not marked EXCEPTION. Remove them.`, control);
    }
  }

  checkFlags(flagsPath, options.today, findings);

  return { project, findings, controls: results };
}

function labelFor(severity: Severity): string {
  return { C: "Critical", H: "High", M: "Medium", L: "Low" }[severity];
}

function resolveControl(entry: BaselineEntry, catalogControl: CatalogControl | undefined, findings: Finding[]): ResolvedControl | undefined {
  if (catalogControl) {
    if (entry.severity !== undefined && entry.severity !== catalogControl.severity) {
      findings.push({
        level: "error",
        code: "severity-override",
        control: entry.id,
        message: `Severity is set by the catalog (${catalogControl.severity}) and can't be overridden in the baseline. Remove "severity" or record an exception.`,
      });
    }
    return {
      id: catalogControl.id,
      severity: catalogControl.severity,
      area: catalogControl.area,
      applies: catalogControl.applies,
      verifyType: catalogControl.verify_type,
      requirement: catalogControl.requirement,
    };
  }
  if (!entry.id.startsWith("X-")) {
    findings.push({
      level: "error",
      code: "unknown-control",
      control: entry.id,
      message: `Unknown control ${entry.id}. Project-specific controls must use the "X-" prefix.`,
    });
    return undefined;
  }
  const problems: string[] = [];
  if (!entry.severity || !SEVERITIES.includes(entry.severity)) problems.push("severity");
  if (!entry.verify_type || !VERIFY_TYPES.includes(entry.verify_type)) problems.push("verify_type");
  if (typeof entry.requirement !== "string" || entry.requirement.trim() === "") problems.push("requirement");
  if (problems.length > 0 || !entry.severity || !entry.verify_type || !entry.requirement) {
    findings.push({
      level: "error",
      code: "incomplete-project-control",
      control: entry.id,
      message: `Project control ${entry.id} needs valid: ${problems.join(", ")}.`,
    });
    return undefined;
  }
  return {
    id: entry.id,
    severity: entry.severity,
    area: "project",
    applies: "always",
    verifyType: entry.verify_type,
    requirement: entry.requirement,
  };
}

function checkPass(
  entry: BaselineEntry,
  control: ResolvedControl,
  options: CheckOptions,
  maxEvidenceAge: number,
  failBySeverity: (severity: Severity, code: string, message: string, control: string) => void,
  error: (code: string, message: string, control?: string) => void,
): void {
  const id = control.id;
  if (control.verifyType === "evidence") {
    if (!entry.evidence || entry.evidence.trim() === "") {
      failBySeverity(control.severity, "missing-evidence", "PASS requires an evidence link or path.", id);
      return;
    }
    const evidence = entry.evidence.trim();
    if (!/^https?:\/\//i.test(evidence)) {
      if (isAbsolute(evidence) || normalize(evidence).startsWith("..")) {
        error("evidence-outside-repo", `Evidence ${evidence} must be a URL or a path inside the repository.`, id);
        return;
      }
      if (!existsSync(join(options.root, evidence.split("#")[0] ?? evidence))) {
        failBySeverity(control.severity, "evidence-not-found", `Evidence file ${evidence} does not exist.`, id);
        return;
      }
    }
    const date = parseDate(entry.evidence_date);
    if (!date) {
      failBySeverity(control.severity, "missing-evidence-date", "PASS requires evidence_date (YYYY-MM-DD).", id);
      return;
    }
    const age = daysBetween(date, options.today);
    if (age < 0) {
      error("future-evidence", `evidence_date ${entry.evidence_date} is in the future.`, id);
    } else if (age > maxEvidenceAge) {
      failBySeverity(control.severity, "stale-evidence", `Evidence is ${age} days old (limit ${maxEvidenceAge}). Repeat the check and update evidence_date.`, id);
    }
    return;
  }

  if (!entry.verifier || entry.verifier.trim() === "") {
    failBySeverity(control.severity, "missing-verifier", "PASS requires a verifier (test path, ci:<workflow>[/<job>] or semgrep:<rule-id>).", id);
    return;
  }
  const verifier = entry.verifier.trim();
  const notFound = (why: string) => failBySeverity(control.severity, "verifier-not-found", `Verifier ${verifier}: ${why}`, id);
  if (/^ci:/i.test(verifier)) {
    const problem = resolveWorkflow(options.root, verifier.slice(3));
    if (problem) notFound(problem);
    return;
  }
  if (/^semgrep:/i.test(verifier)) {
    const rule = verifier.slice(8);
    if (!semgrepRuleIds(options.root).has(rule)) notFound(`no Semgrep rule with id "${rule}" in the shipped pack or in ${PROJECT_SEMGREP_DIRS.join(", ")}.`);
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(verifier)) {
    failBySeverity(control.severity, "verifier-unverifiable", `Verifier ${verifier} can't be checked. Use a test path inside the repository, ci:<workflow>[/<job>] or semgrep:<rule-id>.`, id);
    return;
  }
  if (isAbsolute(verifier) || normalize(verifier).startsWith("..")) {
    error("verifier-outside-repo", `Verifier ${verifier} must be a path inside the repository.`, id);
    return;
  }
  const filePath = verifier.split("#")[0] ?? "";
  if (!isFile(join(options.root, filePath))) notFound("no such file in the repository.");
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** ci:<workflow>[/<job>]: the workflow file must exist and define the job, unless it calls a reusable workflow whose jobs can't be listed. */
function resolveWorkflow(root: string, reference: string): string | undefined {
  const [name = "", job] = reference.split("/", 2);
  if (!/^[\w.-]+$/.test(name) || name.startsWith(".")) return "expected ci:<workflow>[/<job>] with a workflow file name.";
  const file = [".yml", ".yaml"].map((ext) => join(root, ".github", "workflows", name + ext)).find(isFile);
  if (!file) return `.github/workflows/${name}.yml does not exist.`;
  const workflow = readYaml(file);
  const jobs = isRecord(workflow) && isRecord(workflow["jobs"]) ? workflow["jobs"] : {};
  if (job === undefined || job in jobs) return undefined;
  const callsReusable = Object.values(jobs).some((j) => isRecord(j) && typeof j["uses"] === "string");
  return callsReusable ? undefined : `workflow ${name} has no job "${job}".`;
}

const ruleIdCache = new Map<string, Set<string>>();

function semgrepRuleIds(root: string): Set<string> {
  const cached = ruleIdCache.get(root);
  if (cached) return cached;
  const ids = new Set<string>();
  for (const dir of [...SHIPPED_SEMGREP_DIRS, ...PROJECT_SEMGREP_DIRS.map((d) => join(root, d))]) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const name of readdirSync(dir)) {
      if (!/\.ya?ml$/.test(name) || /\.test\.ya?ml$/.test(name)) continue;
      const parsed = readOptionalYaml(join(dir, name));
      const rules = isRecord(parsed) && Array.isArray(parsed["rules"]) ? parsed["rules"] : [];
      for (const rule of rules) if (isRecord(rule) && typeof rule["id"] === "string") ids.add(rule["id"]);
    }
  }
  ruleIdCache.set(root, ids);
  return ids;
}

function checkNotApplicable(
  entry: BaselineEntry,
  control: ResolvedControl,
  contexts: string[],
  error: (code: string, message: string, control?: string) => void,
  warn: (code: string, message: string, control?: string) => void,
): void {
  const id = control.id;
  if (control.applies !== "always" && !contexts.includes(control.applies)) {
    return; // Not applicable by declared context; no justification needed.
  }
  if (!entry.justification || entry.justification.trim().length < 15) {
    error("missing-justification", "NA requires a checkable justification (at least 15 characters) for a control that applies to this project.", id);
    return;
  }
  if (isBlockingSeverity(control.severity)) {
    warn("na-needs-verification", `${labelFor(control.severity)} control marked NA. The independent verification pass must confirm: "${entry.justification.trim()}"`, id);
  }
}

function checkException(
  control: ResolvedControl,
  candidates: ExceptionEntry[],
  today: Date,
  error: (code: string, message: string, control?: string) => void,
): void {
  const id = control.id;
  if (candidates.length === 0) {
    error("exception-missing", "Status is EXCEPTION but security/exceptions.yaml has no entry for this control.", id);
    return;
  }
  const valid = candidates.some((candidate) => validateException(candidate, today).length === 0);
  if (!valid) {
    for (const candidate of candidates) {
      for (const problem of validateException(candidate, today)) error("exception-invalid", problem, id);
    }
  }
}

export function validateException(entry: ExceptionEntry, today: Date): string[] {
  const problems: string[] = [];
  for (const field of ["risk", "compensating_control", "owner", "approver"] as const) {
    if (typeof entry[field] !== "string" || entry[field].trim() === "") problems.push(`Exception is missing "${field}".`);
  }
  if (typeof entry.approver === "string" && NON_HUMAN_APPROVER.test(entry.approver)) {
    problems.push(`Exception approver "${entry.approver}" is not a person. Exceptions must be approved by a human owner.`);
  } else if (typeof entry.approver === "string" && entry.approver.trim() !== "" && PLACEHOLDER_APPROVER.test(entry.approver.trim())) {
    problems.push(`Exception approver "${entry.approver}" is a placeholder. Name the person who accepts the risk.`);
  }
  const created = parseDate(entry.created);
  const expires = parseDate(entry.expires);
  if (!created) problems.push("Exception needs created (YYYY-MM-DD).");
  if (!expires) problems.push("Exception needs expires (YYYY-MM-DD).");
  if (created && expires) {
    const span = daysBetween(created, expires);
    if (span <= 0) problems.push("Exception expires on or before its created date.");
    if (span > MAX_EXCEPTION_DAYS) problems.push(`Exception spans ${span} days; the maximum is ${MAX_EXCEPTION_DAYS}.`);
    if (daysBetween(created, today) < 0) problems.push("Exception created date is in the future.");
  }
  if (expires && daysBetween(expires, today) > 0) problems.push(`Exception expired on ${String(entry.expires)}. Fix the control or renew with a new approval.`);
  return problems;
}

function loadExceptions(path: string, findings: Finding[]): ExceptionEntry[] {
  const raw = readOptionalYaml(path);
  if (raw === undefined || raw === null) return [];
  if (!isRecord(raw) || !(raw["exceptions"] === null || raw["exceptions"] === undefined || Array.isArray(raw["exceptions"]))) {
    throw new ConfigError(`${path}: expected { exceptions: [...] }`);
  }
  const list = Array.isArray(raw["exceptions"]) ? raw["exceptions"] : [];
  const entries: ExceptionEntry[] = [];
  list.forEach((item, index) => {
    if (!isRecord(item) || typeof item["control"] !== "string") {
      findings.push({ level: "error", code: "malformed-exception", message: `exceptions[${index}] needs a "control" id.` });
      return;
    }
    entries.push(item as unknown as ExceptionEntry);
  });
  return entries;
}

function checkFlags(path: string, today: Date, findings: Finding[]): void {
  const raw = readOptionalYaml(path);
  if (raw === undefined || raw === null) return;
  if (!isRecord(raw) || !(raw["flags"] === null || raw["flags"] === undefined || Array.isArray(raw["flags"]))) {
    throw new ConfigError(`${path}: expected { flags: [...] }`);
  }
  const list = Array.isArray(raw["flags"]) ? raw["flags"] : [];
  list.forEach((item, index) => {
    if (!isRecord(item) || typeof item["name"] !== "string") {
      findings.push({ level: "error", code: "malformed-flag", message: `flags[${index}] needs a "name".` });
      return;
    }
    const flag = item as unknown as FeatureFlag;
    const where = `Feature flag "${flag.name}"`;
    if (typeof flag.owner !== "string" || flag.owner.trim() === "") {
      findings.push({ level: "error", code: "flag-no-owner", message: `${where} has no owner.` });
    }
    const created = parseDate(flag.created);
    const expires = parseDate(flag.expires);
    if (!created || !expires) {
      findings.push({ level: "error", code: "flag-dates", message: `${where} needs created and expires (YYYY-MM-DD).` });
      return;
    }
    if (daysBetween(created, today) < 0) {
      findings.push({ level: "error", code: "flag-dates", message: `${where} has a created date in the future, which would extend its ${MAX_FLAG_DAYS}-day limit.` });
    }
    const span = daysBetween(created, expires);
    if (span > MAX_FLAG_DAYS) {
      findings.push({ level: "error", code: "flag-too-long", message: `${where} lives ${span} days; the maximum is ${MAX_FLAG_DAYS}. Make it permanent code or delete it.` });
    }
    if (daysBetween(expires, today) > 0) {
      findings.push({ level: "error", code: "flag-expired", message: `${where} expired on ${String(flag.expires)}. Make it permanent code or delete it.` });
    }
  });
}

export function hasBlockingFindings(result: CheckResult): boolean {
  return result.findings.some((f) => f.level === "error");
}

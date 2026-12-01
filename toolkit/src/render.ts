import { SEVERITY_LABEL, type Catalog, type CheckResult, type Finding, type Severity, type Status } from "./types.ts";

const STATUS_ORDER: Status[] = ["FAIL", "EXCEPTION", "NA", "PASS"];
const SEVERITY_ORDER: Severity[] = ["C", "H", "M", "L"];

function counts(result: CheckResult) {
  const bySeverity = new Map<Severity, Record<Status, number>>();
  for (const severity of SEVERITY_ORDER) bySeverity.set(severity, { PASS: 0, FAIL: 0, NA: 0, EXCEPTION: 0 });
  for (const control of result.controls) {
    const row = bySeverity.get(control.severity);
    if (row) row[control.status] += 1;
  }
  return bySeverity;
}

function verdict(result: CheckResult): string {
  const errors = result.findings.filter((f) => f.level === "error").length;
  const warnings = result.findings.length - errors;
  return errors === 0
    ? `PASSED with ${warnings} warning(s)`
    : `BLOCKED: ${errors} blocking finding(s), ${warnings} warning(s)`;
}

function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => (a.level === b.level ? (a.control ?? "").localeCompare(b.control ?? "") : a.level === "error" ? -1 : 1));
}

export function renderText(result: CheckResult): string {
  const lines: string[] = [];
  lines.push(`groundwork check: ${result.project}`);
  lines.push(verdict(result));
  lines.push("");
  lines.push("Severity   PASS  FAIL  EXCEPTION  NA");
  for (const [severity, row] of counts(result)) {
    lines.push(
      `${SEVERITY_LABEL[severity].padEnd(10)} ${String(row.PASS).padStart(4)}  ${String(row.FAIL).padStart(4)}  ${String(row.EXCEPTION).padStart(9)}  ${String(row.NA).padStart(2)}`,
    );
  }
  if (result.findings.length > 0) {
    lines.push("");
    for (const finding of sortFindings(result.findings)) {
      const tag = finding.level === "error" ? "ERROR" : "warn ";
      lines.push(`${tag} ${finding.control ? `${finding.control}: ` : ""}${finding.message} [${finding.code}]`);
    }
  }
  return lines.join("\n");
}

function escapeCell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

export function renderMarkdown(result: CheckResult): string {
  const lines: string[] = [];
  const blocked = result.findings.some((f) => f.level === "error");
  lines.push(`## ${blocked ? "❌" : "✅"} Groundwork baseline: ${result.project}`);
  lines.push("");
  lines.push(`**${verdict(result)}**`);
  lines.push("");
  lines.push("| Severity | PASS | FAIL | EXCEPTION | NA |");
  lines.push("|---|---:|---:|---:|---:|");
  for (const [severity, row] of counts(result)) {
    lines.push(`| ${SEVERITY_LABEL[severity]} | ${row.PASS} | ${row.FAIL} | ${row.EXCEPTION} | ${row.NA} |`);
  }
  if (result.findings.length > 0) {
    lines.push("");
    lines.push("| Level | Control | Finding |");
    lines.push("|---|---|---|");
    for (const finding of sortFindings(result.findings)) {
      lines.push(`| ${finding.level} | ${finding.control ?? ""} | ${escapeCell(finding.message)} |`);
    }
  }
  return lines.join("\n") + "\n";
}

export function renderJson(result: CheckResult): string {
  return JSON.stringify(
    {
      project: result.project,
      blocked: result.findings.some((f) => f.level === "error"),
      findings: result.findings,
      controls: [...result.controls].sort(
        (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
      ),
    },
    null,
    2,
  );
}

/** Markdown reference generated from the catalog. Committed to the plugin and checked for drift in CI. */
export function renderCatalogMarkdown(catalog: Catalog): string {
  const lines: string[] = [];
  lines.push("<!-- GENERATED from toolkit/catalog/controls.yaml by `groundwork catalog`. Do not edit by hand. -->");
  lines.push("");
  lines.push("# Groundwork baseline controls");
  lines.push("");
  lines.push(
    "Every control is a MUST. Severity comes from this catalog, not from judgement. A control is PASS only when its verification exists and ran green, or carries dated evidence. `applies` names the project context that makes a control relevant (`always` means every project).",
  );
  lines.push("");
  const total = catalog.controls.length;
  const bySeverity = SEVERITY_ORDER.map((s) => `${catalog.controls.filter((c) => c.severity === s).length} ${SEVERITY_LABEL[s]}`).join(", ");
  lines.push(`${total} controls: ${bySeverity}.`);
  const areas = [...new Set(catalog.controls.map((c) => c.area))];
  for (const area of areas) {
    lines.push("");
    lines.push(`## ${area}`);
    for (const control of catalog.controls.filter((c) => c.area === area)) {
      lines.push("");
      lines.push(`### ${control.id} [${SEVERITY_LABEL[control.severity]}] (applies: ${control.applies}, verify: ${control.verify_type})`);
      lines.push("");
      lines.push(`**Requirement:** ${control.requirement}`);
      lines.push("");
      lines.push(`**Verification:** ${control.verification}`);
    }
  }
  return lines.join("\n") + "\n";
}

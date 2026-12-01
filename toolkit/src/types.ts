export const SEVERITIES = ["C", "H", "M", "L"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const VERIFY_TYPES = ["test", "scan", "config", "evidence"] as const;
export type VerifyType = (typeof VERIFY_TYPES)[number];

export const STATUSES = ["PASS", "FAIL", "NA", "EXCEPTION"] as const;
export type Status = (typeof STATUSES)[number];

export const SEVERITY_LABEL: Record<Severity, string> = {
  C: "Critical",
  H: "High",
  M: "Medium",
  L: "Low",
};

/** A control as defined in the catalog. Severity is owned by the catalog, never by a project. */
export interface CatalogControl {
  id: string;
  severity: Severity;
  area: string;
  applies: string;
  verify_type: VerifyType;
  requirement: string;
  verification: string;
}

export interface Catalog {
  version: number;
  controls: CatalogControl[];
}

/** A project's record of one control. */
export interface BaselineEntry {
  id: string;
  status: Status;
  verifier?: string;
  evidence?: string;
  evidence_date?: string;
  justification?: string;
  notes?: string;
  /** Only for project-local controls (id prefix "X-"). */
  severity?: Severity;
  requirement?: string;
  verify_type?: VerifyType;
}

export interface Baseline {
  version: number;
  project: string;
  contexts: string[];
  max_evidence_age_days?: number;
  controls: BaselineEntry[];
}

export interface ExceptionEntry {
  control: string;
  risk: string;
  compensating_control: string;
  owner: string;
  approver: string;
  created: string;
  expires: string;
}

export interface FeatureFlag {
  name: string;
  owner: string;
  created: string;
  expires: string;
  purpose?: string;
}

export type FindingLevel = "error" | "warning";

export interface Finding {
  level: FindingLevel;
  control?: string;
  code: string;
  message: string;
}

export interface ControlResult {
  id: string;
  severity: Severity;
  area: string;
  status: Status;
  requirement: string;
}

export interface CheckResult {
  project: string;
  findings: Finding[];
  controls: ControlResult[];
}

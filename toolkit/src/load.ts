import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import {
  SEVERITIES,
  VERIFY_TYPES,
  type Catalog,
  type CatalogControl,
} from "./types.ts";

export class ConfigError extends Error {
  override name = "ConfigError";
}

export function readYaml(path: string): unknown {
  if (!existsSync(path)) {
    throw new ConfigError(`File not found: ${path}`);
  }
  const text = readFileSync(path, "utf8");
  // A %YAML 1.1 directive turns on merge keys (<<), which would let an entry inherit fields such as approver unseen.
  if (/^%/m.test(text)) throw new ConfigError(`${path}: YAML directives (%YAML, %TAG) are not allowed.`);
  try {
    return parse(text, { prettyErrors: true });
  } catch (error) {
    throw new ConfigError(`Invalid YAML in ${path}: ${(error as Error).message}`);
  }
}

export function readOptionalYaml(path: string): unknown {
  return existsSync(path) ? readYaml(path) : undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Path of the bundled catalog. The file always sits at ../catalog/controls.yaml relative to the
 * running code: toolkit/src, toolkit/dist and the plugin's bin/ all follow that layout.
 * There is deliberately no environment override: a step running earlier in CI could set one and swap the catalog.
 */
export function defaultCatalogPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "catalog", "controls.yaml");
}

const ID_PATTERN = /^[A-Z]+(-[A-Z]+)*-\d{2}$/;

export function loadCatalog(path = defaultCatalogPath()): Catalog {
  const raw = readYaml(path);
  if (!isRecord(raw) || raw["version"] !== 1 || !Array.isArray(raw["controls"])) {
    throw new ConfigError(`${path}: expected { version: 1, controls: [...] }`);
  }
  const seen = new Set<string>();
  const controls = raw["controls"].map((item, index): CatalogControl => {
    const where = `${path}: controls[${index}]`;
    if (!isRecord(item)) throw new ConfigError(`${where} must be a mapping`);
    const control = item as unknown as CatalogControl;
    for (const field of ["id", "area", "applies", "requirement", "verification"] as const) {
      if (typeof control[field] !== "string" || control[field].trim() === "") {
        throw new ConfigError(`${where} is missing "${field}"`);
      }
    }
    if (!ID_PATTERN.test(control.id)) throw new ConfigError(`${where} has a malformed id "${control.id}"`);
    if (control.id.startsWith("X-")) throw new ConfigError(`${where}: the X- prefix is reserved for project controls`);
    if (!SEVERITIES.includes(control.severity)) throw new ConfigError(`${where} has an invalid severity`);
    if (!VERIFY_TYPES.includes(control.verify_type)) throw new ConfigError(`${where} has an invalid verify_type`);
    if (seen.has(control.id)) throw new ConfigError(`${where} duplicates id ${control.id}`);
    seen.add(control.id);
    return control;
  });
  return { version: 1, controls };
}

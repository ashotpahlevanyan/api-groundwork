# Inventory and classification

## Inventory row (`audit/scope/inventory.md`)

One row per capability:

| Field | Content |
|---|---|
| Capability | One plain sentence |
| Footprint | Endpoints, tables, jobs, integrations, LOC, test count, dependencies |
| Usage evidence | Frontend references, row counts, log or traffic hits, last-used date |
| Depends on / used by | Links to other capabilities |
| Risk surface | PII, payments, uploads, outbound calls, processors, admin powers |
| Cost to keep | Baseline controls, tests and terms-of-use clauses it drags in |

Build the inventory from several sources and diff them: router registration, a filesystem glob (`app/**/route.ts`, `pages/api/**`, `"use server"` exports), the OpenAPI spec, jobs and cron definitions, and logs where available.

## Classes

| Class | Rule | Action |
|---|---|---|
| **Core** | The money path or core job fails without it | Keep, simplify, then audit |
| **Supporting** | Core needs it (auth, billing, legally required export or deletion) | Keep minimal, then audit |
| **Later** | Plausible value but no current customer need | Remove. Keep a git tag `parked/<feature>` plus a `docs/parked.md` entry: what it did, why parked, what would justify its return |
| **Cut** | Unused, speculative, duplicate, or contradicts the product | Delete |

Each proposed class needs a one-sentence reason tied to `audit/scope/core.md`.

## Signs of AI over-building (default to Later or Cut)

- Roles or permission systems richer than the real user types
- Admin dashboards nobody operates
- Generic engines (rules, workflow, plugins, templating) or multi-provider abstractions with one provider
- The same capability exposed through both REST and GraphQL
- Versioned APIs with no external clients
- i18n with one language
- Analytics or event pipelines nobody reads
- Webhooks or integrations with no partner
- Queues, caches or extra services with no measured need

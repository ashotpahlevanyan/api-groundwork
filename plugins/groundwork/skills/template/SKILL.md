---
name: template
description: Groundwork step 3. Extract the platform layer of an audited API into a reusable Copier starter template, so every new project starts with the architecture, security baseline, budget-capped CI and docs already in place. Use when asked to make a starter, boilerplate or template from a hardened project, or to start a new API project the Groundwork way.
---

# Groundwork: starter template (step 3 of 3)

Order: scope → audit → **template**.

## Preconditions (check first)

- `groundwork check` exits 0 in the source repository, and there are no open Critical or High findings. Otherwise stop: a template copies its flaws into every project.
- `docs/architecture.md` exists. If it doesn't, write it first, following `/groundwork:scope`.
- Work in a **new repository**. Never modify the source project.

## What goes in

- **`src/platform/`:**
  - authentication and the central policy module
  - validation; RFC 9457 errors; pagination
  - rate limiting; idempotency; outbox and worker; job runner
  - audit log; logger with redaction
  - config validated at boot
  - SSRF-guarded fetch
  - health and readiness; graceful shutdown
- **Ports plus fake adapters** for email, payments, storage and AI. No vendor credentials.
- **The schema-first pipeline:** the entity schema generates validation, types, OpenAPI and the client SDK.
- **Helpers:** the state-machine helper, and the feature-flag helper that writes `security/flags.yaml`.
- **One example module** (for example `notes`) showing the full pattern end to end:
  - schema, handler, service and data access
  - policy, state machine and an outbox event
  - tests at every layer, including authorization-matrix rows
- **Database:**
  - app, migration and read-only roles; role timeouts
  - the RLS-ready tenant pattern
  - a migration template with lock timeouts
  - the test-database guard
- **Tests:**
  - factories
  - the template-database clone setup
  - generated authorization-matrix and entry-point enumeration tests
  - `@security` tagging
  - a `tests/BEHAVIORS.md` with the example rows
- **CI:**
  - callers for the Groundwork reusable workflows (`pr.yml`, `main.yml`, `weekly.yml`, `gate.yml`), pinned by SHA
  - `lefthook.yml`
  - Renovate config with weekly grouping
- **Security files:** `security/baseline.yaml` from `groundwork init`, with business-dependent controls set by the template prompts, plus empty `exceptions.yaml` and `flags.yaml`.
- **Runtime and repo:** Dockerfile and runtime hardening, CODEOWNERS (on `security/` and `docs/decisions.md`), and a PR checklist.
- **Docs skeleton:**
  - `docs/flow.md`, an empty 10-sentence frame
  - `docs/decisions.md` with the rule categories, all UNDECIDED
  - `docs/service-facts.md`, `docs/architecture.md`, `docs/adr/0001-template-origin.md`
  - README

## What stays out

- Business modules, real entity names, pricing, copy and emails.
- Secrets, `.env` files, keys, real domains, user data, seeds with real data, production configuration.
- Concrete vendor adapters, except in optional folders enabled by config.
- Anything parked or cut in step 1.

## Phases

1. **Extract** the platform and patterns into the new repository.
   - Replace domain names with the example module and placeholders.
   - Start with fresh git history.
   - Run `gitleaks git --redact .` and a PII scan. Any hit blocks the extraction.
2. **Make it a Copier template** (Copier can update projects later).
   - Prompts: project name; tenancy (single or multi; multi enables RLS and tenant-matrix tests); auth style (cookie session or JWT, plus optional OAuth/OIDC sign-in); adapters; monthly CI minute budget.
   - Each answer toggles code **and** the matching `groundwork init --contexts` tags, so non-applicable controls start as NA.
3. **Prove it.** The template's CI generates a fresh project and runs install, lint, typecheck, tests, `groundwork check`, the scans, the image build and a smoke test of the example module.
   - Template PRs test one prompt combination.
   - The full matrix (at least single-tenant + cookie, and multi-tenant + JWT) runs on releases and weekly.
   - If the template has no proprietary code, offer to make it public: standard-runner minutes are free on public repositories. Never use self-hosted runners there.
4. **`TEMPLATE_USAGE.md`, the new-project checklist:**
   1. Generate the project.
   2. Set the Actions spending limit.
   3. Write `docs/flow.md` before any feature.
   4. Fill in `docs/decisions.md`.
   5. Copy the example module for each Core capability, then delete the example.
   6. Follow the independence rule for tests.
   7. Keep `groundwork check` green from the first commit.
   8. Before launch, run `/groundwork:scope` phases 6–9 and `/groundwork:audit` Phase 8.
5. **`CLAUDE.md` for AI builders.** Coding agents must:
   - follow `docs/architecture.md`
   - add no infrastructure, abstractions or roles without an ADR
   - add no feature that is not in `docs/flow.md`; update the flow first and ask the owner
   - follow the independence rule, and protect `@security` tests
   - update `docs/decisions.md` and `docs/service-facts.md` in the same PR as any rule change
   - never suppress a scanner or weaken a control
   - fit any new CI job into the existing tiers and budget
6. **Maintain.**
   - Semver plus a CHANGELOG.
   - Platform fixes go upstream into the template, then out to projects via `copier update`.
   - Quarterly: dependency refresh, a baseline review against current OWASP guidance, a CI cost review.

## Definition of done

- The template contains no secrets, PII or business code (scans clean).
- Generated projects pass every gate for each supported prompt combination in CI, and the PR lane runs in under 5 minutes of wall time.
- `TEMPLATE_USAGE.md` and `CLAUDE.md` exist.
- A dry run (generate a project, add one module by the checklist) passes with `groundwork check` green.

**Final message:** what the template includes, the prompt options, the one command to start a project, the expected CI minutes per PR, and how to pull template updates.

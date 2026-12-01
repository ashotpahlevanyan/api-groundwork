---
name: audit
description: Groundwork step 2. Audit and harden an API and its database against the 79-control Groundwork baseline (security, database, reliability, CI cost), fix findings test-first, consolidate the test suite into fewer stronger tests, and wire budget-capped CI gates. Use when asked to audit, harden, secure, review test quality, reduce test count or speed up CI for an API.
---

# Groundwork: audit and harden (step 2 of 3)

Order: scope → **audit** → template. If `docs/flow.md` and `docs/decisions.md` don't exist, step 1 hasn't run. Recommend `/groundwork:scope` first. If the user declines, proceed but audit everything.

**Two tiers:**
- **Baseline (blocking):** the controls in `references/controls.md`. Each is a MUST with a verifier.
- **Quality dimensions:** gated where stated below.

`groundwork` is on your PATH while this plugin is enabled. It is the source of truth for the baseline: `groundwork check` decides PASS or FAIL, not your judgement.

## Definition of done (binding)

The audit is complete **only** when all of these hold:

1. `groundwork check` exits 0. That means every control is PASS, NA (with a checkable justification), or EXCEPTION (approved by a human, unexpired), and no Critical or High control fails.
2. `groundwork check` is a required CI check (the `pr.yml` reusable workflow runs it).
3. The independent verification in Phase 8 finds no new Critical or High issue.

Rules:

- **No ratings or scores.** Only PASS or FAIL per control. A report is not completion.
- **PASS needs evidence:** a verifier that exists and ran green, or dated evidence for `evidence` controls. "Looks fine" is not evidence.
- **Severity comes from the catalog.** The CLI rejects overrides. Severity for new findings comes from `references/rubric.md`.
- **Scope:** the user may defer Medium and Low items only. Deferring Critical or High needs an exception.
- **Exceptions** go in `security/exceptions.yaml`. You may draft one; you must leave `approver` empty. The guard hook blocks you from filling it in, and the CLI rejects AI approvers and spans over 90 days.
- **Suppressing a scanner is never a fix.** Every `nosemgrep`, security `eslint-disable` or scanner ignore needs an exception entry. The guard hook asks before adding one.

Before running anything, read `references/safety.md`.

## Phases

**0. Recon (read-only).**
- Check the stack and versions against end-of-life dates and advisories.
- Inventory every entry point from several sources and diff them: router, filesystem glob, OpenAPI, jobs, cron, queues, websockets, webhooks, CLI scripts. Every mismatch is a finding.
- Write the threat model to `security/threat-model.md`: assets, data classes, actors, trust boundaries, sensitive business flows.
- Write `security/pii.yaml`, reusing `docs/service-facts.md` if present.
- Record baselines in `audit/baseline.md`: tests by layer, runtime, the 20 slowest tests, flaky tests (3 runs), branch coverage, mutation score on security modules, scanner results, p50/p95 latency, and CI minutes per PR and per month.

**1. Baseline.**
- Run `groundwork init --project <name> --contexts <tags>` (contexts: nextjs, express-fastify, graphql, multi-tenant, uploads, webhooks, cookies, jwt, api-keys, oauth, container, decisions). If `security/baseline.yaml` already exists, skip init.
- Work through `references/controls.md` area by area. For each control, find or write its verifier, set the status, and record findings in `audit/findings.md`: `ID | control | severity | location | problem | fix | verifier | status`.
- Run `groundwork check` after each area.
- **STOP:** show the user the `groundwork check` output and the ranked findings. Critical and High items are fixed by default; the user decides Medium and Low.

**2. Quality dimensions.** Read `references/quality.md`: performance budgets, architecture, DB design, maintainability, readability.

**3. Fix,** in severity order. For each finding:
1. Write a failing test and record the red run.
2. Fix the code.
3. Get the suite green.
4. Set the control to PASS with its verifier.

Then batch the Low hygiene items into one commit.

**4–6. Tests.** Read `references/tests.md`:
- build `tests/BEHAVIORS.md`
- protect `@security` tests
- classify and consolidate the rest with evidence
- fill gaps
- apply the independence rule to every new test from now on

**STOP:** before deleting or merging more than 5 tests, or before touching any `@security` test.

**7. CI on a budget.** Read `references/ci-budget.md`. Wire the reusable workflows (`pr.yml`, `main.yml`, `weekly.yml`, `gate.yml`) with spending caps, timeouts, cancellation, path filters and caching. Every Critical control's verifier runs on PRs.

**8. Independent verification (mandatory).** Spawn the `groundwork:verifier` agent with no access to your conclusions. Follow `references/verification.md`. Any new Critical or High finding reopens Phase 3.

## Deliverables

- `security/baseline.yaml`, `exceptions.yaml`, `flags.yaml`, `threat-model.md`, `pii.yaml`
- `audit/findings.md`, `audit/baseline.md`, `audit/final.md` (before/after: tests, runtime, coverage, mutation score, flaky count, vulnerabilities, p95, failing controls, CI minutes and cost per month), `audit/changelog.md`
- `tests/BEHAVIORS.md`, including the authorization matrix
- ADRs, rollout notes, an updated README, CI with all gates required, and the Actions spending limit set

**Final message:** a 5-line summary naming any FAIL or EXCEPTION first, the before/after metrics including CI cost, and the remaining Medium and Low items in order. Never claim completion unless `groundwork check` exits 0 and Phase 8 is done.

Next step: `/groundwork:template`.

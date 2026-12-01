# The Groundwork approach

How I take an AI-built API to production quality, and why each step is there.

## The problem with AI-built APIs

Coding agents are good at producing code that runs. Left alone, they also produce:

- **Scope creep.** Roles, admin panels, plugin systems, multi-provider abstractions and webhooks nobody asked for. Each adds attack surface, tests, CI minutes and clauses in the terms of use.
- **Plausible security.** Middleware that checks a session but no per-resource ownership, `findMany({ where: req.body })`, `jwt.decode` used for authorization, `rejectUnauthorized: false` to get past a certificate error.
- **Volume instead of quality.** Thousands of tests that assert mocks, snapshot whole payloads and repeat the same setup with different inputs. They are slow, and they rarely fail when the code is wrong.
- **Silent inconsistency.** The UI promises "cancel anytime", the code never stops billing, and the privacy policy says data is deleted while the code only soft-deletes.

## Step 1: scope before hardening

Hardening code that should be deleted is waste. Every capability starts as "not needed" and must be justified by the money path, a committed customer, or a legal or security requirement. Parked features leave the codebase and survive as a git tag plus a note, so they can come back in minutes.

**The 10-sentence test** checks the result. If a non-engineer can't follow the whole system in 10 sentences, it's too complex. The sentences that won't fit name the features to cut or the complexity to remove.

**One rule, one implementation.** Each business rule (refunds, retention, who may sign up) is decided by the owner, implemented once, tested once, and stated the same way in code, UI copy and policy. The facts for the terms of use are generated from that register, with each fact linked to its code. That way the business can stand behind every sentence in its terms.

## Step 2: controls as data

A checklist in prose is a suggestion. Groundwork's baseline is a catalog of 79 controls, each with:

- a stable ID
- a severity owned by the catalog, which a project can't downgrade
- a verification method (test, scan, config assertion or dated evidence)

`groundwork check` reads a project's `security/baseline.yaml` and blocks the PR when:

- a Critical or High control is failing, or claims PASS without a verifier that exists
- evidence is missing, stale (default 180 days) or dated in the future
- an NA on an applicable control has no justification
- a risk exception is missing, expired, longer than 90 days, or approved by an AI
- a feature flag has outlived 30 days

Claude can draft an exception but can't approve one. The guard hook denies Claude filling in the approver through its edit tools and asks before any shell command touches the file. Because a hook is a tripwire rather than a sandbox, the remaining gates are the CLI, which rejects AI, bot and placeholder approvers, and CODEOWNERS on `security/`, which puts every approval in front of a human reviewer. No tool can tell whether a plausible human name was typed by that human.

## Step 3: fewer, stronger tests

The suite is rebuilt around a **behaviour matrix** (`tests/BEHAVIORS.md`) instead of a test count.

- **Evidence decides what goes.** Per-test coverage and mutation results show which tests catch bugs nobody else catches. Duplicates, subsumed tests and input variants are merged into table-driven or scenario tests. Coverage and mutation score must not drop after any batch.
- **Protected tests.** Authorization, RLS, concurrency, reliability and regression tests are tagged `@security`. They run against the real middleware and a real Postgres, never mocks, and the guard hook asks before they're touched.
- **The independence rule** keeps the suite small for good. A new test is allowed only if it covers a behaviour not yet in the matrix, needs a different setup or action, fails for a different reason, and sits at the lowest layer that can catch the bug. Otherwise it becomes a table row or an assertion in an existing test.

## Step 4: CI that is strict and cheap

GitHub bills each job rounded up to the minute, so the pipeline uses few, fat jobs and runs expensive work only when it can matter:

- **Tier 0:** pre-commit checks, free.
- **Tier 1, every PR:** two jobs, about 10 billable minutes, including every Critical control's verifier.
- **Tier 2, merge to main:** image scans, DAST against the app started inside the job (no paid environment), incremental mutation testing.
- **Tier 3, weekly:** skipped if nothing changed; runs the deep scans and load thresholds.
- **Deploy gate:** blocks a release unless tier 2 is green for the commit and tier 3 is green within 7 days.

Hard limits apply throughout: a spending cap, job timeouts, cancellation of superseded runs, path filters, caching and short artifact retention.

## Step 5: independent verification

The auditor doesn't grade its own work. A separate verifier agent gets only the repository. It:

- rebuilds the entry-point inventory and threat model from scratch
- re-runs every check
- checks out each fix's parent commit to prove the regression test fails there
- challenges every NA on a Critical or High control

## Step 6: template the result

The audited platform layer becomes a Copier template. New projects start with the architecture, the baseline, the guard hooks, the CI tiers and the docs skeleton, plus a `CLAUDE.md` that tells coding agents not to rebuild the complexity that step 1 removed.

## Why split judgement from enforcement

Skills are instructions, and instructions can be skipped, misremembered or argued with. CI can't be talked out of a failing control, so anything checkable lives in the toolkit and runs on every PR. The plugin handles what needs judgement: scoping, design, writing the fixes and the tests, and explaining trade-offs to the owner. Each half covers the other's blind spot.

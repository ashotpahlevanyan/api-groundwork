# Adopting Groundwork in an existing project

Assumes a Node.js/TypeScript API on Postgres, hosted on GitHub. Allow a day for the first pass on a small API. Most of that time goes to fixing what the audit finds.

## 1. Install the plugin

```text
/plugin marketplace add ashotpahlevanyan/api-groundwork
/plugin install groundwork@groundwork
```

Restart Claude Code if prompted. Check `/plugin` for errors. While the plugin is enabled, `groundwork --help` works in Claude's shell.

## 2. Scope (`/groundwork:scope`)

Answer the short interview, then approve the classification table (Core, Supporting, Later, Cut). Review `docs/flow.md`, the 10-sentence summary of your system. Decide each UNDECIDED rule and each contradiction. Claude removes Later and Cut features in staged, reversible commits.

## 3. Baseline and CI

```bash
groundwork init --project my-api --contexts <tags>
```

Contexts: `nextjs`, `express-fastify`, `graphql`, `multi-tenant`, `uploads`, `webhooks`, `cookies`, `jwt`, `api-keys`, `oauth`, `container`, `decisions`. Controls whose context you don't declare start as NA, and every other control starts as FAIL.

Copy the callers from [`examples/consumer/.github/workflows`](../examples/consumer/.github/workflows). Replace the placeholder SHA with the Groundwork release commit, then make `groundwork / static` and `groundwork / test` required checks in branch protection.

Set an Actions spending limit (Settings → Billing → Budgets) and record it as evidence for CI-01.

Expect the first PR to be blocked. That's the point: the baseline starts honest.

## 4. Audit (`/groundwork:audit`)

Claude works through the controls area by area. It writes verifiers, fixes findings test-first, and moves controls to PASS. You decide Medium and Low scope, approve operational changes (key rotation, new limits, strict schemas), and approve or reject any drafted exception by filling in `approver` yourself.

Then the test consolidation: Claude builds `tests/BEHAVIORS.md`, classifies tests with coverage and mutation evidence, and asks before any batch deletion.

The audit ends with the independent verifier. Done means `groundwork check` exits 0 and the verifier reports no new Critical or High findings.

## 5. Keep it that way

- `/groundwork:pr-review` on each branch.
- `lefthook.yml` from `toolkit/configs/` for free pre-commit checks.
- Renovate for dependency, action-SHA and tool-version updates (see `renovate.json` in this repository for the regex manager that covers `toolkit/ci/versions.env`).
- Re-run `/groundwork:audit` Phase 8 before major releases.

## 6. Start the next project from a template (`/groundwork:template`)

---
name: pr-review
description: Groundwork everyday check. Review a branch or PR diff against the Groundwork baseline, behaviour matrix, decision register and architecture before merge. Use when asked to review a PR, a diff or a branch in a project that has security/baseline.yaml.
---

# Groundwork: PR review

A quick, diff-scoped review that keeps a hardened project hardened. It complements CI and does not replace it.

## Steps

1. **Get the diff:** `git diff --merge-base origin/main` (or the PR's base), plus the list of changed files.
2. **Run the cheap gates locally:**
   - `groundwork check`
   - `semgrep scan --config ${CLAUDE_PLUGIN_ROOT}/semgrep --baseline-commit $(git merge-base HEAD origin/main) --error --metrics=off`, if Semgrep is installed
3. **Review the diff against these questions.** Each "no" is a finding with a severity from the Groundwork rubric:
   - **Entry points:** does every new route, server action, job or webhook declare a policy, and does it have authorization-matrix rows in `tests/BEHAVIORS.md`?
   - **Input and output:** are new inputs validated by a strict schema from the single entity schema? Do new responses pass an output schema?
   - **Database:** do new migrations follow expand/contract and set lock timeouts? Are new tenant tables covered by FORCE RLS? Are new race-prone invariants backed by constraints?
   - **Side effects:** do new emails, webhooks or external calls go through the outbox and ports, with timeouts?
   - **Tests:** does each new test pass the independence rule? Should any of them have been a table row or an assertion in an existing test? Were any `@security` tests weakened?
   - **Rules:** does the diff change a business rule? If so, are `docs/decisions.md` and `docs/service-facts.md` updated in the same PR?
   - **Scope:** does the diff add a capability that is not in `docs/flow.md`? If so, it needs the owner's approval and a flow update first.
   - **CI cost:** do new workflow jobs have `timeout-minutes`, fit an existing tier, and use path filters?
   - **Suppressions:** does the diff add any scanner suppression without an exception entry?
4. **Report:**
   - a one-line verdict (`APPROVE`, or `CHANGES REQUESTED` with the blocking count)
   - a findings table: `severity | file:line | problem | fix`
   - any baseline controls whose status should change

Keep the review to what the diff touches. Suggest a full `/groundwork:audit` if the diff reveals systemic problems.

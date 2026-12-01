# CI on a budget

Agree a monthly minute budget with the user. By default, fit within the plan's included private-repository minutes. Check current GitHub Actions pricing before quoting numbers. Design around these billing facts:

- Each job is rounded **up** to the whole minute, so few, fat jobs are cheaper than many small ones.
- Standard runners on public repositories are free.
- Larger runners never use included minutes.
- Artifact and cache storage over the free allowance is billed.
- A job without `timeout-minutes` can bill for up to 6 hours.

## Hard cost controls (MUST)

- An Actions spending limit or budget set to the agreed cap, with an alert at 80%. Record it as evidence for control CI-01.
- `timeout-minutes` on every job (static 10, tests 15, scheduled 30). The Semgrep rule `groundwork-gha-job-without-timeout` checks this.
- `concurrency: { group: ${{ github.workflow }}-${{ github.ref }}, cancel-in-progress: true }` on PR workflows.
- No OS or Node version matrix for a deployed service; test the version that runs in production.
- Path filters: docs-only changes skip tests; migration, container, OpenAPI and dependency checks run only when those files change.
- Draft PRs run only the static lane.
- Cache the package store, Docker layers, the trivy database and Stryker incremental results.
- Artifacts are uploaded only for debugging, with `retention-days: 3`.
- Renovate or Dependabot updates are grouped weekly.
- Scheduled workflows skip when nothing changed since their last green run.

## Tiers (reusable workflows in this repository)

| Tier | Trigger | What runs | Workflow |
|---|---|---|---|
| 0 | pre-commit, free | format, lint-staged, gitleaks on staged files, typecheck, `groundwork check` | `toolkit/configs/lefthook.yml` |
| 1 | every PR (< 5 min wall time, ~10 billable minutes) | **static:** lint, typecheck, `groundwork check`, diff-aware Semgrep, gitleaks on new commits, path-filtered squawk, oasdiff, osv-scanner and lockfile-lint. **test:** the suite on one Postgres service, which includes **every Critical control's verifier** | `pr.yml` |
| 2 | merge to main | image build, hadolint, trivy; app started in the job, then ZAP baseline and a short Schemathesis run; incremental mutation; SBOM and registry signatures | `main.yml` |
| 3 | weekly, skipped if unchanged | full suite and mutation, full dependency and image rescan, ZAP API scan, full Schemathesis, k6 thresholds; opens an issue on failure | `weekly.yml` |
| gate | deploy | requires tier 2 green for the commit and tier 3 green within 7 days | `gate.yml` |

**Security is not traded for cost.** Every Critical control's verifier runs in tier 1. Slow checks block releases through the gate rather than slowing every push. CodeQL runs only on public repositories or with a Code Security licence. On private repositories without one, Semgrep and the Groundwork rules are the SAST control.

## Runners

Use standard 2-core Linux runners. Consider a self-hosted ephemeral runner (private repositories only, never public ones) or a third-party runner provider only once a measurement shows CI spend is material. Record the choice in an ADR with the measured saving.

## Monthly cost report

Report minutes per workflow, cost per PR, the slowest jobs and the cache hit rate. Past 80% of the budget, propose cuts that keep every tier 1 Critical verifier: more path filters, merged jobs, more caching, or moving checks down a tier.

Flaky tests: quarantine for at most 7 days with a ticket. Never quarantine an `@security` test. Retries are capped at 1, because each retry costs minutes.

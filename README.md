<p align="center"><img src="plugins/groundwork/.claude-plugin/icon.png" width="96" alt=""></p>

# Groundwork

**Scope, harden and template AI-built APIs. Claude does the judgement; code does the enforcement.**

AI can generate a working API in a weekend. What it rarely generates:

- a system scoped to what the business actually needs
- authorization that holds up under attack
- a database that protects itself
- tests that catch real bugs instead of padding a count
- CI that doesn't burn the budget

Groundwork is the method and tooling I use to take an AI-built API to production quality, and to start new projects there.

It has two halves that check each other:

| | What it does | Why it's separate |
|---|---|---|
| **Claude Code plugin** (`plugins/groundwork`) | Skills that scope the product, audit against the baseline, fix findings test-first, consolidate tests and extract a starter template. Guard hooks block destructive DB commands, scanner suppressions and AI-approved risk exceptions. An independent verifier agent re-checks the work. | Scoping, design and fixing need judgement. |
| **Toolkit** (`toolkit/`) | A 79-control catalog, a `groundwork` CLI that turns `security/baseline.yaml` into PASS/BLOCKED, a tested Semgrep rule pack, pinned, checksum- or hash-verified scanners, and reusable, budget-capped GitHub Actions workflows. | Checks that can be automated shouldn't depend on an AI remembering them. CI can't be talked out of a failing control. |

```mermaid
flowchart LR
  A[AI-built API] --> S["/groundwork:scope<br/>cut to the business core,<br/>10-sentence flow, decisions"]
  S --> AU["/groundwork:audit<br/>79 controls, fix test-first,<br/>fewer stronger tests"]
  AU --> V[verifier agent<br/>independent re-check]
  V --> T["/groundwork:template<br/>Copier starter for<br/>the next project"]
  AU -. writes .-> B[(security/baseline.yaml)]
  B --> C{{groundwork check<br/>in every PR}}
  C -->|Critical/High FAIL| X[blocked]
```

## Principles

1. **Scope before hardening.** Every capability starts as "not needed" until the business justifies it. Hardening and testing code you're about to delete is waste.
2. **The whole system in 10 sentences.** If the flow can't be explained in 10 plain sentences, something is too complex, and the exercise shows what to cut.
3. **Decide once, implement once, state it the same way everywhere.** Business rules live in a decision register with one implementation and one test. Code, UI copy and the terms of use are checked against each other for contradictions.
4. **Controls are data, not prose.** Each control has an ID, a catalog-owned severity and a verification method. `groundwork check` fails a PR when a Critical or High control isn't proven. Severity can't be overridden, PASS needs a verifier that exists, evidence expires, and risk exceptions need a human approver and expire within 90 days.
5. **Fewer, stronger tests.** A behaviour matrix plus an independence rule: a new test exists only if it covers a new behaviour, needs different setup and fails for a different reason. Everything else extends an existing test. Mutation score, not test count, decides what to delete.
6. **Security is not traded for cost.** Every Critical verifier runs on each PR, and slow scans block releases through a deploy gate instead of slowing every push. The PR lane targets about 10 billable minutes.
7. **Practise what you ship.** This repo runs Groundwork on itself: its own [baseline](security/baseline.yaml) and [decision register](docs/decisions.md) are checked in CI. It pins actions by SHA and images by digest, verifies every downloaded tool by checksum or locked hash, tests its Semgrep rules and fails CI when generated files drift.

## What the baseline covers

79 controls (16 Critical, 52 High, 11 Medium) across:

- **Inventory and configuration**
- **Authentication:** password hashing parameters, JWT pinning, sessions, token lifecycles
- **Authorization:** deny-by-default, a generated authz matrix, tenant scoping, field-level authz
- **Input and output:** strict schemas, injection, prototype pollution, RFC 9457 errors
- **Abuse and outbound:** rate limits, business-flow abuse, SSRF with DNS-rebinding defence, open redirects, webhooks
- **Browser transport:** headers, CORS, CSRF
- **Framework-specific:** Next.js (server actions, the middleware bypass, secret leakage), Express and Fastify
- **Logging and audit trail**
- **Secrets and supply chain**
- **Container and runtime**
- **Database security:** least-privilege roles, FORCE RLS, TLS, timeouts, encryption, PII lifecycle, restore-tested backups, safe migrations, race-safe constraints
- **Reliability:** idempotency, transactional outbox, timeouts and breakers, safe jobs, backward-compatible changes
- **Business-rule consistency**
- **CI cost**

The full list is generated from [`toolkit/catalog/controls.yaml`](toolkit/catalog/controls.yaml) into [`controls.md`](plugins/groundwork/skills/audit/references/controls.md).

## Quick start

### 1. Install the plugin in Claude Code

```text
/plugin marketplace add ashotpahlevanyan/api-groundwork
/plugin install groundwork@groundwork
```

Then, in your API's repository:

```text
/groundwork:scope      # step 1: cut to the business core, target architecture, decisions, service facts
/groundwork:audit      # step 2: baseline, fixes, test consolidation, CI, independent verification
/groundwork:template   # step 3: extract a starter for the next project
/groundwork:pr-review  # everyday: review a diff against the baseline
```

While the plugin is enabled, `groundwork` is on Claude's PATH, and the guard hook is active.

### 2. Enforce the baseline in CI

```bash
groundwork init --project my-api --contexts nextjs,cookies,multi-tenant
groundwork check
```

Then add the reusable workflows (see [`examples/consumer`](examples/consumer)), pinned by commit SHA:

```yaml
jobs:
  groundwork:
    uses: ashotpahlevanyan/api-groundwork/.github/workflows/pr.yml@<sha> # v0.1.0
    with:
      groundwork-ref: <sha>
```

| Tier | When | Contents |
|---|---|---|
| 0 | pre-commit (free) | gitleaks, lint, typecheck, `groundwork check` ([`lefthook.yml`](toolkit/configs/lefthook.yml)) |
| 1 | every PR | `static` + `test`: baseline check, diff-aware Semgrep, gitleaks, path-filtered squawk, oasdiff and osv-scanner, and the test suite with every Critical verifier |
| 2 | merge to main | hadolint, trivy, ZAP baseline and Schemathesis against the app started in the job, incremental mutation testing, SBOM |
| 3 | weekly, skipped if unchanged | full suite, full mutation, ZAP API scan, full Schemathesis, k6, dependency and image rescans |
| gate | deploy | tier 2 green for the commit and tier 3 green within 7 days |

The step-by-step guide is in [docs/adoption.md](docs/adoption.md), and the reasoning behind each choice in [docs/approach.md](docs/approach.md).

## Repository layout

```text
.claude-plugin/marketplace.json     marketplace (this repo is installable as-is)
plugins/groundwork/                 the Claude Code plugin
  skills/{scope,audit,template,pr-review}/   SKILL.md + references, loaded on demand
  agents/verifier.md                independent verifier
  hooks/guard.mjs                   PreToolUse guard (tested)
  bin/groundwork(.mjs)              bundled CLI, zero dependencies (generated)
  catalog/, semgrep/                copies shipped with the plugin (generated)
toolkit/                            source of truth for enforcement
  catalog/controls.yaml             the 79 controls
  src/, test/                       CLI (TypeScript, strict) and tests
  semgrep/rules/                    rule pack plus annotated test cases
  ci/                               pinned versions and checksum-verifying installer
  configs/                          squawk, ZAP, lefthook
.github/workflows/                  reusable pr/main/weekly/gate workflows plus this repo's CI
examples/consumer/                  a project wired to Groundwork (passes `groundwork check`)
```

## Status and limits

- **v0.2.0 (unreleased).** The CLI, Semgrep rules and guard hook are unit-tested, including every bypass found by an independent verification pass. The guard hook is a tripwire, not a sandbox; `groundwork check` in CI is the hard gate. The Semgrep pack is a focused set for patterns AI-generated TypeScript gets wrong; it complements the registry rulesets rather than replacing them.
- The reusable workflows assume a Node.js and Postgres stack on GitHub Actions. Other stacks can use the CLI and the plugin, with their own CI.
- The plugin's skills guide Claude; the hooks and CI enforce. Neither replaces a human security review or a lawyer. The terms-of-use work produces facts and drafts *for* legal review.
- Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

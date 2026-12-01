# How Groundwork is built

## One source of truth, everything else generated

```text
toolkit/catalog/controls.yaml ──► plugins/groundwork/skills/audit/references/controls.md   (npm run catalog:docs)
                               ├─► plugins/groundwork/catalog/controls.yaml                 (npm run bundle)
                               └─► security/baseline.yaml in each project                   (groundwork init)
toolkit/src/*.ts ─────────────────► plugins/groundwork/bin/groundwork.mjs                   (npm run bundle, esbuild)
toolkit/semgrep/rules/*.yaml ────► plugins/groundwork/semgrep/                              (npm run bundle)
```

CI regenerates all of these and fails on any diff, so the plugin can never ship a stale catalog, CLI or rule set.

## Why the CLI is bundled into the plugin

Claude Code puts a plugin's `bin/` on the shell PATH while the plugin is enabled. One dependency-free ESM file (`groundwork.mjs`, with a small `groundwork` shell wrapper) means:

- `groundwork check` works in any project with no `npm install`
- the reusable PR workflow runs the check in about a second, with no toolkit install step

The bundle includes a `createRequire` banner because the `yaml` dependency loads Node built-ins through `require`.

## The CLI

- **`load.ts`:** YAML loading and catalog validation (IDs, severities, verify types, duplicates).
- **`check.ts`:** the rules. Severity comes from the catalog; project controls use the `X-` prefix. The checks cover PASS proof, evidence age, NA justification, exceptions (human approver, at most 90 days, unexpired) and flags (owner, at most 30 days, unexpired). Critical and High problems are errors; Medium and Low are warnings unless `--strict`.
- **`render.ts`:** text, Markdown (written to `$GITHUB_STEP_SUMMARY`) and JSON reports, and the catalog reference.
- **`init.ts`:** writes a starter baseline from the catalog and the declared contexts.

Exit codes: `0` passed, `1` blocked, `2` usage or configuration error.

## The guard hook

`plugins/groundwork/hooks/guard.mjs` is a `PreToolUse` hook for `Bash`, `Edit`, `Write` and `MultiEdit`. It is a pure decision function (unit-tested) behind a thin stdin/stdout wrapper:

| Situation | Decision |
|---|---|
| Destructive DB command, target is a local `*_test` database | allow |
| Destructive DB command, target is anything else | deny |
| Destructive DB command, target unknown | ask |
| Edit adds a scanner suppression | ask |
| Edit to a file containing `@security` | ask |
| Edit fills `approver:` in `security/exceptions.yaml` | deny |

It fails open on malformed input, so a broken hook never wedges a session. CI remains the hard gate.

## Supply chain of the pipeline itself

- Every action is pinned to a full commit SHA, and the Semgrep rule `groundwork-gha-unpinned-action` checks this repository too.
- Every scanner binary is downloaded at a pinned version and checksum-verified (`toolkit/ci/install-tool.sh`, `toolkit/ci/versions.env`).
- Checkouts use `persist-credentials: false`, and workflow permissions default to `contents: read`.

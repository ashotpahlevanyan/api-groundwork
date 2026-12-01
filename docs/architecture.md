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

`plugins/groundwork/hooks/guard.mjs` is a `PreToolUse` hook for `Bash`, `Edit`, `Write`, `MultiEdit` and `NotebookEdit`. It is a pure decision function (unit-tested, including every bypass found by the verification pass) behind a thin stdin/stdout wrapper, with no dependencies.

| Situation | Decision |
|---|---|
| Destructive database command (ORM reset or drop, `db:reset`-style scripts, or `DROP`/`TRUNCATE`/`DELETE FROM`/`ALTER … DROP`/Mongo drops/`FLUSHALL` inside a database client) and every target it can reach is a local `*_test` database | defer to your normal permissions |
| …and any target is something else | deny |
| …and the target can't be determined (`$VAR`, `DATABASE_URL=`, `PG*=`, `dotenv`, `--env-file`, sourcing a `.env`, or a client with no explicit host and database: clients don't read `DATABASE_URL`) | ask |
| A database client runs a SQL file or stdin against anything but a local test database | ask |
| A shell command other than a plain read touches `security/{exceptions,baseline,flags}.yaml` or a scanner ignore file | ask |
| A shell command writes, moves or deletes a file containing `@security`, including through `rm -r`, globs, `find -delete`, `git clean` or after a `cd` | ask |
| A command or edit over 100 KB | ask (too large to inspect quickly) |
| Edit adds a scanner suppression (counted, so a second `nosemgrep` also asks), or changes a scanner ignore file | ask |
| Edit to a file containing `@security` | ask |
| Edit or Write gives `security/exceptions.yaml` an approver value one more time than before (comments ignored; any YAML or JSON style, value on the next line, any path case), or adds anchors, merge keys, escaped keys or a YAML directive | deny |

Commands are split at `;`, `&&`, `||`, `|` and newlines and judged per part by its command word (after `sudo`, `env`, `npx`, `docker exec` and the like). Every database target in a part is checked (URLs with libpq `?host=`/`?dbname=` overrides, conninfo strings, every `-h`/`-d`) and the worst one decides. SQL keywords only count when the part runs a database client, with SQL comments stripped first, so `git commit -m "fix TRUNCATE"` doesn't ask. Markdown files are exempt from the suppression and `@security` checks.

It fails open on malformed input, so a broken hook never wedges a session. It is a tripwire, not a sandbox: a determined script can get past any pattern list. `groundwork check` in CI is the hard gate.

## Supply chain of the pipeline itself

- Every action is pinned to a full commit SHA, and the Semgrep rule `groundwork-gha-unpinned-action` checks this repository too.
- Every scanner binary is downloaded at a pinned version and checksum-verified (`toolkit/ci/install-tool.sh`, `toolkit/ci/versions.env`).
- Checkouts use `persist-credentials: false`, and workflow permissions default to `contents: read`.

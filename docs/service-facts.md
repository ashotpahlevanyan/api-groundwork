# Service facts

Groundwork is software you run yourself. There is no hosted service, account or telemetry. Each fact links to the decision and code that make it true.

| Fact | Decision | Code |
|---|---|---|
| The CLI and the guard hook make no network calls, spawn no processes and send no telemetry. | GW-PRIV-01 | `plugins/groundwork/bin/groundwork.mjs`, `plugins/groundwork/hooks/guard.mjs` |
| The CLI reads only `security/*.yaml`, the paths named as verifiers or evidence, and the catalog it ships with; it writes only when you run `init` or pass `--out`. | GW-PRIV-01 | `toolkit/src/check.ts`, `toolkit/src/init.ts`, `toolkit/src/cli.ts` |
| The guard hook reads the hook payload Claude Code sends on stdin (the tool name and its input) and the `DATABASE_URL`-style variables in its environment, and prints a decision. It stores nothing. | GW-PRIV-01 | `plugins/groundwork/hooks/guard.mjs` |
| The reusable CI workflows run in your GitHub Actions account. They download pinned scanner binaries from GitHub releases with checksum verification and pinned Python tools (Semgrep, Schemathesis) from PyPI, and send no project data anywhere except where a scanner you enable does so itself. | — | `toolkit/ci/install-tool.sh`, `.github/workflows/*.yml` |
| Skills run inside your Claude Code session; their data handling is Claude Code's. | — | `plugins/groundwork/skills/` |

Personal data processed: none. Processors: none. Retention: not applicable.

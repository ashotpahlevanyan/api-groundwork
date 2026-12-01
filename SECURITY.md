# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's **Security → Report a vulnerability** on this repository. Don't open a public issue.

Include what you found, how to reproduce it and the impact you expect. You'll get an acknowledgement within 5 working days and a status update within 14.

## Scope

In scope:

- the `groundwork` CLI
- the guard hook (for example, a bypass that lets a destructive command through against a non-test database)
- the reusable workflows (for example, script injection or token exposure)
- the installer's checksum verification

Gaps in the control catalog or the Semgrep rules are welcome as regular issues, unless they expose users to active exploitation.

## Supported versions

Only the latest release receives fixes.

# Incident response

Contact: report privately through GitHub **Security → Report a vulnerability** on this repository (see [SECURITY.md](../SECURITY.md)). Private vulnerability reporting is enabled.

Consumers pin Groundwork by commit SHA, so a bad commit only reaches someone who moves their pin. Every runbook below protects the pins people are about to move to.

## A malicious or broken commit reached `main` or a release tag

1. Open a GitHub security advisory (draft) for the repository.
2. Revert on `main` and cut a patch release; never rewrite a released tag.
3. In the advisory and the CHANGELOG, list the affected SHAs and the first safe SHA.
4. If the commit changed a reusable workflow or `install-tool.sh`, say exactly what it could have run in consumers' CI and with which token permissions.

## A maintainer account or token is compromised

1. Revoke the token or sessions in GitHub settings and rotate 2FA recovery codes.
2. Review the audit log and every push, tag and release since the earliest suspicious event.
3. Treat any unreviewed commit in that window as malicious (runbook above).

## A pinned scanner release or checksum is wrong

1. `install-tool.sh` fails closed on a checksum mismatch; do not update the checksum until the upstream project confirms the release.
2. If an upstream release was replaced, pin the previous version in `toolkit/ci/versions.env` and note it in the CHANGELOG.

## A guard-hook or checker bypass is reported

1. Reproduce it with a failing test in `plugins/groundwork/hooks/test/` or `toolkit/test/`.
2. Fix, release, and credit the reporter in the advisory.

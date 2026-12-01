#!/usr/bin/env bash
# Installs a pinned CI tool into $HOME/.local/bin and verifies it: binaries against the release's
# checksum file, Python tools against the hashes locked in requirements/*.txt.
# Usage: install-tool.sh <gitleaks|osv-scanner|trivy|oasdiff|actionlint|k6|semgrep|schemathesis>
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
source "${here}/versions.env"

bin_dir="${HOME}/.local/bin"
mkdir -p "${bin_dir}"
work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

fetch() {
  curl --fail --silent --show-error --location --retry 3 --proto '=https' --tlsv1.2 -o "$2" "$1"
}

# verify <checksums-file> <artifact-file>: the artifact's basename must be listed.
verify() {
  local name
  name="$(basename "$2")"
  (cd "$(dirname "$2")" && grep -E "[[:space:]]\*?${name}\$" "$1" | sha256sum --check --strict -)
}

case "${1:-}" in
  gitleaks)
    v="${GITLEAKS_VERSION}"
    base="https://github.com/gitleaks/gitleaks/releases/download/v${v}"
    fetch "${base}/gitleaks_${v}_linux_x64.tar.gz" "${work}/gitleaks_${v}_linux_x64.tar.gz"
    fetch "${base}/gitleaks_${v}_checksums.txt" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/gitleaks_${v}_linux_x64.tar.gz"
    tar -xzf "${work}/gitleaks_${v}_linux_x64.tar.gz" -C "${work}" gitleaks
    install -m 0755 "${work}/gitleaks" "${bin_dir}/gitleaks"
    ;;
  osv-scanner)
    v="${OSV_SCANNER_VERSION}"
    base="https://github.com/google/osv-scanner/releases/download/v${v}"
    fetch "${base}/osv-scanner_linux_amd64" "${work}/osv-scanner_linux_amd64"
    fetch "${base}/osv-scanner_SHA256SUMS" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/osv-scanner_linux_amd64"
    install -m 0755 "${work}/osv-scanner_linux_amd64" "${bin_dir}/osv-scanner"
    ;;
  trivy)
    v="${TRIVY_VERSION}"
    base="https://github.com/aquasecurity/trivy/releases/download/v${v}"
    fetch "${base}/trivy_${v}_Linux-64bit.tar.gz" "${work}/trivy_${v}_Linux-64bit.tar.gz"
    fetch "${base}/trivy_${v}_checksums.txt" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/trivy_${v}_Linux-64bit.tar.gz"
    tar -xzf "${work}/trivy_${v}_Linux-64bit.tar.gz" -C "${work}" trivy
    install -m 0755 "${work}/trivy" "${bin_dir}/trivy"
    ;;
  oasdiff)
    v="${OASDIFF_VERSION}"
    base="https://github.com/oasdiff/oasdiff/releases/download/v${v}"
    fetch "${base}/oasdiff_${v}_linux_amd64.tar.gz" "${work}/oasdiff_${v}_linux_amd64.tar.gz"
    fetch "${base}/checksums.txt" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/oasdiff_${v}_linux_amd64.tar.gz"
    tar -xzf "${work}/oasdiff_${v}_linux_amd64.tar.gz" -C "${work}" oasdiff
    install -m 0755 "${work}/oasdiff" "${bin_dir}/oasdiff"
    ;;
  actionlint)
    v="${ACTIONLINT_VERSION}"
    base="https://github.com/rhysd/actionlint/releases/download/v${v}"
    fetch "${base}/actionlint_${v}_linux_amd64.tar.gz" "${work}/actionlint_${v}_linux_amd64.tar.gz"
    fetch "${base}/actionlint_${v}_checksums.txt" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/actionlint_${v}_linux_amd64.tar.gz"
    tar -xzf "${work}/actionlint_${v}_linux_amd64.tar.gz" -C "${work}" actionlint
    install -m 0755 "${work}/actionlint" "${bin_dir}/actionlint"
    ;;
  k6)
    v="${K6_VERSION}"
    base="https://github.com/grafana/k6/releases/download/v${v}"
    fetch "${base}/k6-v${v}-linux-amd64.tar.gz" "${work}/k6-v${v}-linux-amd64.tar.gz"
    fetch "${base}/k6-v${v}-checksums.txt" "${work}/checksums.txt"
    verify "${work}/checksums.txt" "${work}/k6-v${v}-linux-amd64.tar.gz"
    tar -xzf "${work}/k6-v${v}-linux-amd64.tar.gz" -C "${work}" --strip-components 1 "k6-v${v}-linux-amd64/k6"
    install -m 0755 "${work}/k6" "${bin_dir}/k6"
    ;;
  semgrep | schemathesis)
    # Every package, including transitive ones, must match a locked hash.
    python3 -m pip install --quiet --disable-pip-version-check --user --require-hashes --no-deps -r "${here}/requirements/$1.txt"
    ;;
  *)
    echo "usage: $0 <gitleaks|osv-scanner|trivy|oasdiff|actionlint|k6|semgrep|schemathesis>" >&2
    exit 2
    ;;
esac

if [[ -n "${GITHUB_PATH:-}" ]]; then
  echo "${bin_dir}" >> "${GITHUB_PATH}"
fi
echo "installed $1"

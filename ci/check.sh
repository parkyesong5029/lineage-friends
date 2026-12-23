#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --ignore-scripts --no-audit --no-fund
npm --prefix spark ci --ignore-scripts --no-audit --no-fund
npm test
npm --prefix spark run test:emulators
npm --prefix spark run package
git diff --exit-code -- spark/database.rules.json
sha256sum -c ci/backend.sha256
version=$(find spark/.work -maxdepth 1 -name 'lineage-*.tar.gz' -printf '%f\n' | sed -E 's/^lineage-([a-f0-9]{16})\.tar\.gz$/\1/')
[[ "$version" =~ ^[0-9a-f]{16}$ ]] || { echo "Use a clean CI checkout"; exit 1; }
if [[ -n ${GITHUB_OUTPUT:-} ]]; then echo "version=$version" >> "$GITHUB_OUTPUT"; fi
echo "Verified $version"

#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077

printf 'utc=%s\n' "$(date -u +%FT%TZ)"
printf 'base=%s\n' "$(git rev-parse HEAD)"
printf 'kernel=%s\n' "$(uname -sm)"
. /etc/os-release
printf 'distribution=%s\n' "$PRETTY_NAME"
printf 'node=%s npm=%s\n' "$(node --version)" "$(npm --version)"
openssl_version=$(openssl version)
printf 'openssl=%s\n' "$openssl_version"
if [[ $(uname -sm) != 'Linux x86_64' || $openssl_version != 'OpenSSL 3.'* ]] ||
   [[ $ID != debian && $ID != ubuntu ]]; then
  printf 'Este roteiro reproduz o alvo Linux x86_64 Debian/Ubuntu com OpenSSL 3.\n' >&2
  exit 2
fi

prisma_version=$(node -p 'require("./package-lock.json").packages["node_modules/prisma"].version')
engine_version=$(node -p 'require("./package-lock.json").packages["node_modules/@prisma/engines-version"].version')
engine_commit=${engine_version##*.}
[[ $engine_commit =~ ^[0-9a-f]{40}$ ]]
platform=debian-openssl-3.0.x
printf 'prisma_locked=%s engines_version_locked=%s platform=%s\n' "$prisma_version" "$engine_version" "$platform"

scratch=$(mktemp -d "$PWD/.v14-engine.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cd -- "$scratch"
origin="https://binaries.prisma.sh/all_commits/$engine_commit/$platform"

download() {
  local file=$1 result=0
  printf 'GET %s/%s\n' "$origin" "$file"
  curl --silent --show-error --fail --location --proto '=https' --proto-redir '=https' \
    --retry 0 --connect-timeout 15 --max-time 120 --output "$file" \
    --write-out 'http_code=%{http_code} http_connect=%{http_connect}\n' "$origin/$file" || result=$?
  printf 'curl_exit=%s\n' "$result"
  return "$result"
}

verify() {
  local file=$1 digest
  read -r digest _ < "$file.sha256" || [[ -n $digest ]]
  [[ $digest =~ ^[0-9a-fA-F]{64}$ ]]
  printf '%s  %s\n' "$digest" "$file" | sha256sum --check --strict
  sha256sum "$file"
}

download schema-engine.gz.sha256
download schema-engine.gz
verify schema-engine.gz
download schema-engine.sha256
gzip -dc schema-engine.gz > schema-engine
verify schema-engine

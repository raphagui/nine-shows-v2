#!/usr/bin/env bash
# Adaptação do roteiro V14, com seleção de plataforma pelo Prisma fixado.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077
engine_parent=$(node --input-type=module -e 'import {privateDir} from "./cli/config.mjs"; console.log(privateDir(process.env.V17_PRIVATE_DIR));')
commit=$(node -p 'require("./package-lock.json").packages["node_modules/@prisma/engines-version"].version.split(".").at(-1)')
platform=$(node -e 'require("@prisma/get-platform").getBinaryTargetForCurrentPlatform().then(console.log)')
[[ "$commit" =~ ^[a-f0-9]{40}$ && "$platform" =~ ^(debian|rhel|linux-arm64)-openssl-[0-9.]+x$ ]]
target="$engine_parent/prisma-$commit-$platform"
if [[ -e "$target" || -L "$target" ]]; then
  printf 'Diretório do motor já existe. Preserve e confira os arquivos.\n' >&2
  exit 2
fi
scratch=$(mktemp -d "$engine_parent/.engine.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cd -- "$scratch"
origin="https://binaries.prisma.sh/all_commits/$commit/$platform"
printf 'utc=%s platform=%s engine=%s node=%s\n' "$(date -u +%FT%TZ)" "$platform" "$commit" "$(node --version)"
download() {
  curl --silent --show-error --fail --location --proto '=https' --proto-redir '=https' \
    --retry 0 --connect-timeout 15 --max-time 120 --output "$1" \
    --write-out 'http_code=%{http_code} http_connect=%{http_connect}\n' "$origin/$1"
}
verify() {
  local digest
  read -r digest _ < "$1.sha256" || [[ -n "$digest" ]]
  [[ "$digest" =~ ^[a-fA-F0-9]{64}$ ]]
  printf '%s  %s\n' "$digest" "$1" | sha256sum --check --strict
}
download schema-engine.gz.sha256
download schema-engine.gz
verify schema-engine.gz
download schema-engine.sha256
gzip -dc schema-engine.gz > schema-engine
verify schema-engine
chmod 700 schema-engine
./schema-engine --version | grep -F -- "$commit"
mv -T --no-clobber -- "$scratch" "$target"
[[ ! -d "$scratch" ]]
printf 'Motor oficial verificado em diretório privado prisma-%s-%s.\n' "$commit" "$platform"

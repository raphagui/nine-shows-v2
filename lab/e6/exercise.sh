#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
out=../../discovery/evidence/e6-local
mkdir -p "$out" .run
export NEXT_TELEMETRY_DISABLED=1 TZ=UTC LAB_DB_PORT=33306 LAB_RUNTIME_DIR="$PWD/.run"
for item in .run/objects .run/restored-objects .run/backup .next .next-r2; do
  if [[ -e $item ]]; then
    if [[ -z ${previous_run:-} ]]; then previous_run=$(mktemp -d .run/previous-XXXXXX); fi
    mv "$item" "$previous_run/"
  fi
done
app_pid=
own_source=0 own_restore=0

stop_app() {
  if [[ -n $app_pid ]]; then
    kill "$app_pid" 2>/dev/null || true
    wait "$app_pid" 2>/dev/null || true
    app_pid=
  fi
}

cleanup() {
  stop_app
  if [[ $own_source = 1 ]]; then ./database.sh stop source >/dev/null || true; fi
  if [[ $own_restore = 1 ]]; then ./database.sh stop restore >/dev/null || true; fi
}
trap cleanup EXIT

start_app() {
  local release=$1 marker=$2 tag=$3 readiness_start
  readiness_start=$(date +%s%N)
  LAB_BUILD="$release" LAB_PRIVATE_MARKER="$marker" node node_modules/next/dist/bin/next \
    start --hostname 127.0.0.1 --port 33300 > "$out/server-$tag.log" 2>&1 &
  app_pid=$!
  export LAB_APP_PID=$app_pid
  for _ in {1..100}; do
    if curl --noproxy 127.0.0.1 -sS -o .run/ready.json http://127.0.0.1:33300/api/lab?view=health 2>/dev/null; then
      printf '%s readiness_ms=%s %s\n' "$tag" "$(( ($(date +%s%N) - readiness_start) / 1000000 ))" "$(cat .run/ready.json)" \
        | tee -a "$out/operations.log"
      return
    fi
    if ! kill -0 "$app_pid" 2>/dev/null; then break; fi
    sleep .15
  done
  cat "$out/server-$tag.log" >&2
  return 1
}

: > "$out/operations.log"
./database.sh start source 2>&1 | tee "$out/db-start.log"
own_source=1
./database.sh start restore 2>&1 | tee "$out/db-restore-start.log"
own_restore=1
{ ./database.sh migrate source initial; ./database.sh migrate restore initial; } 2>&1 | tee "$out/migrations-initial.log"

# An explicitly synthetic value can be rotated during the restart proof.
export LAB_PRIVATE_MARKER=e65-synthetic-only-server-marker-A
npm ci --ignore-scripts --no-fund --no-audit 2>&1 | tee "$out/npm-ci.log"
# The generator is bundled in the pinned CLI and runs without the native
# migration engine. /usr/bin/false deliberately fails if executed.
PRISMA_SCHEMA_ENGINE_BINARY=/usr/bin/false npm run generate 2>&1 | tee "$out/prisma-generate-client-only.log"
LAB_BUILD=r1 npm run build 2>&1 | tee "$out/build-r1.log"
LAB_BUILD=r2 npm run build 2>&1 | tee "$out/build-r2.log"
npm run check 2>&1 | tee "$out/types.log"
{
  node -v
  npm -v
  node -p 'process.release.lts'
  npm ls --depth=0
  npm ls mariadb effect
  chromium --version
  pdfinfo -v
  sha256sum "${LAB_PDF_FONT:-/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf}"
  nproc
  cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max
} > "$out/versions.log" 2>&1

start_app r1 "$LAB_PRIVATE_MARKER" r1
npm test 2>&1 | tee "$out/tests.log"
node tests/promotion.ts before | tee "$out/promotion-before.log"
stop_app
node tests/recovery.ts 2>&1 | tee "$out/backup-restore.log"

start_app r1 '' missing-marker
node tests/promotion.ts no-marker 2>&1 | tee "$out/restart-missing-marker.log"
stop_app
./database.sh migrate source expand 2>&1 | tee "$out/migration-expand.log"
start_app r2 e65-synthetic-only-server-marker-B r2
node tests/promotion.ts forward 2>&1 | tee "$out/promotion-forward.log"
stop_app
start_app r1 e65-synthetic-only-server-marker-B rollback
node tests/promotion.ts rollback 2>&1 | tee "$out/promotion-rollback.log"
if rg -q 'e65-synthetic-only-server-marker-[AB]|e65-local-root-fixture|e65-local-fixture' "$out"/server-*.log; then
  echo "Marcador privado encontrado nos logs" >&2
  exit 1
fi

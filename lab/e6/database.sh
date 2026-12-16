#!/usr/bin/env bash
set -euo pipefail
docker_args=(docker --host "unix://${LAB_DOCKER_SOCKET:-/var/run/docker.sock}")
image=mariadb:12.3.4@sha256:627879448e584e4483ca080e2278c504e222324a745185b4e313a4e9a5ae3bba
case "${1:-}" in
  start)
    case "${2:-}" in
      source) port=33306 ;;
      restore) port=33308 ;;
      *) exit 2 ;;
    esac
    "${docker_args[@]}" run --rm -d --name "nine-e65-$2" \
      --publish "127.0.0.1:$port:3306" --tmpfs /var/lib/mysql:rw,size=768m \
      --memory 1g --cpus 2 \
      -e MARIADB_ROOT_PASSWORD=e65-local-root-fixture \
      -e MARIADB_DATABASE=e65_lab -e MARIADB_USER=e65_synthetic \
      -e MARIADB_PASSWORD=e65-local-fixture "$image" \
      --max-connections=24 --default-time-zone=+00:00
    for _ in {1..60}; do
      if "${docker_args[@]}" exec "nine-e65-$2" mariadb \
        -h127.0.0.1 -ue65_synthetic -pe65-local-fixture e65_lab -N -e 'SELECT 1' >/dev/null 2>&1; then
        exit 0
      fi
      sleep 1
    done
    "${docker_args[@]}" logs "nine-e65-$2" >&2
    exit 1
    ;;
  migrate)
    case "${2:-}" in source|restore) ;; *) exit 2 ;; esac
    case "${3:-}" in
      initial) migration=202612160001_initial ;;
      expand) migration=202612160002_expand ;;
      *) exit 2 ;;
    esac
    sha256sum "prisma/migrations/$migration/migration.sql"
    "${docker_args[@]}" exec -i "nine-e65-$2" mariadb -ue65_synthetic -pe65-local-fixture e65_lab \
      < "prisma/migrations/$migration/migration.sql"
    printf 'Migration %s aplicada em %s\n' "$migration" "$2"
    ;;
  dump)
    "${docker_args[@]}" exec nine-e65-source mariadb-dump --single-transaction \
      --skip-lock-tables --no-tablespaces --skip-comments -ue65_synthetic -pe65-local-fixture e65_lab
    ;;
  restore)
    "${docker_args[@]}" exec -i nine-e65-restore mariadb -ue65_synthetic -pe65-local-fixture e65_lab
    ;;
  readonly)
    "${docker_args[@]}" exec nine-e65-restore mariadb -uroot -pe65-local-root-fixture \
      -e 'SET GLOBAL read_only=ON'
    ;;
  stop)
    case "${2:-}" in source|restore) ;; *) exit 2 ;; esac
    "${docker_args[@]}" stop "nine-e65-$2"
    for _ in {1..40}; do
      if ! "${docker_args[@]}" container inspect "nine-e65-$2" >/dev/null 2>&1; then
        exit 0
      fi
      sleep 0.25
    done
    echo "Remoção automática pendente em nine-e65-$2" >&2
    exit 1
    ;;
  *) exit 2 ;;
esac

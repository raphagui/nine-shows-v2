# Roteiro de evidências — Missão V69 (`E0` + `E7.5`)

- **Branch:** `feature/e7-integrated` (sem merge/PR/deploy)
- **Base funcional:** `4fc9550a984a728eab941e8e7603258cb9744ed1`
- **Referência documental (read-only):** `origin/docs/preproduction-foundation` @ `5615c125f8dd2fe62d00ae715b0dd444b5714f14`
- **Checkpoint `E0`:** `104a299d679eec692162905e8df1fc80355a5c33`
- **Código congelado `E7.5` testado:** `1bcd4c4745ec70444481cd9a50b247c6abefddc1`
- **Ambiente:** Node `24.22.3` LTS, MariaDB `12.3.4` descartável (`127.0.0.1:33307`), Playwright Chromium `1208` + Axe WCAG 2.1 AA, storage local sintético isolado.

## Arquivos incluídos
1. `e0-gate.log` — verificação HTTP direcionada do portão `E0` (`tests/e73-http.test.mjs` **7/7** + `tests/e74-http.test.mjs` **4/4**).
2. `e75-ddl-and-upgrade.log` — `db:verify-ddl` x2 (`0001..0009`), sentinela de upgrade `0001..0008 → 0009` (`CHECK attempts >= 0`), `db:migrate`, `db:status`, `db:diff` (`No difference detected.`) e `db:seed` x2.
3. `e75-regressao-final.log` — regressão consolidada final: `lint`, `typecheck`, `test:unit` (**46/46**), `build`, `test:web` (**38/38** HTTP + **11/11** Browser/Axe + Restart Smoke) e `npm audit --omit=dev` (`0 vulnerabilities`). Total: **95/95 verdes**.
4. `e75-d08-and-backup.log` — saída do `scripts/d08-prep.mjs` (dry-run sintético idempotente, 0 escritas, 0 segredos) e `scripts/backup-restore-check.mjs` (`49` tabelas, `1.496` linhas, `14` snapshots v1/v2, `30` anexos verificados por SHA-256 + provas negativas `missingDetected`/`truncatedDetected`).
5. `candidate-manifest.json` — manifesto do ZIP candidato local reprodutível (`262` arquivos, `1.774.264` bytes, `archiveSha256: 21acfbd0181587f2f6cee4ce1c5616223e6e67537197f60f37e2a8890dbb53b9`). O arquivo `.zip` permanece apenas no scratch local fora do Git.
6. `d08-dryrun-report.json` — relatório não mutante de preparação sintética `D08` (`d08-prep-v1`).
7. `E75-inicio-financeiro-1440.png` — `/inicio` do Financeiro com sino/badge e faixa `Ações pendentes`.
8. `E75-notificacoes-1440.png` — `/notificacoes` desktop Financeiro (`EMAIL_MOCK` + ações `Abrir registro` / `Marcar lida`).
9. `E75-notificacoes-390.png` — `/notificacoes` mobile `390px` (sem overflow, cabeçalho compacto).
10. `E75-notificacoes-admin-1440.png` — `/notificacoes` desktop ADMIN Nine.
11. `SHA256SUMS` — integridade SHA-256 de todos os arquivos desta pasta.

> **Limite:** evidências técnicas sintéticas **não equivalem** a homologação humana (`R2.1`, `HO06`), parecer jurídico ou certificação de segurança/carga para produção.

# Estado atual · Nine Shows 2.0

22/12/2026 BRT · V97.1 concluída (R01–R15) · E7.5 · branch exclusiva `feature/e7-v96-ux-consolidation` (ancestral documental `a331454`, funcional V96.1 `acbd43a`). Missão integrada V97 (R01–R08) + V97.1 (R09–R15) executada e verificada em ambiente local sintético. **Candidata madura pronta para revisão independente pelo ChatGPT** antes de qualquer publicação no laboratório habitual V93 ou homologação humana experimental. Laboratório Hostinger V93 (`ade45d97` / V88), `main` (`9b99f04`), versão 1.x e `docs/design/*.html` permanecem intocados; sem homologação humana, sem ativação de piloto e sem E8.

- **Próxima ação:** submeter esta entrega na branch `feature/e7-v96-ux-consolidation` à revisão independente do ChatGPT ([relatório consolidado](../reviews/E7_5_V97_1_EXECUTION_REPORT.md), [matriz de cobertura E5](../reviews/E7_5_V97_1_COVERAGE_MATRIX.md), [plano de piloto](../reviews/E7_5_V97_1_PILOT_PLAN.md) e 18 PNGs em `reviews/evidence/v97-1/`). Somente após gate favorável e autorização expressa publicar no laboratório habitual para avaliação humana experimental.
- **Correções bloqueantes e UX V97 (R01–R08):**
  - `R01`: ACL estrita em `picker?kind=person` (Pix exposto apenas com escrita autorizada em Produção/Financeiro no contexto).
  - `R02`: `DatePickerInput` bloqueia envio e `Enter` em datas inválidas sem persistir valor antigo silenciosamente.
  - `R03`: ajustes pós-entrega da Produção contemplam inclusões, edições e retiradas com autoria efetiva.
  - `R04`: limpeza intencional de riders (técnico e camarim) diferenciada de herança padrão.
  - `R05`: `EMAIL_MOCK` travado no servidor exclusivamente para `ADMIN Nine`.
  - `R06`: auto-CEP offline + confirmação de conflito + limpeza de dependentes UF/país + chaves canônicas de cidade em Relatórios.
  - `R07`: clareza de Recebido × Custódia no Financeiro, contagem real/paginação `pendingResponsibility > 50` e fallback de rota no `ContextSwitcher`.
  - `R08`: plano preparatório de piloto com grafia correta **Samir** + pesquisa de integrações custo zero + `scripts/seed-pilot.ts` isolado (não ativado).
- **Complementos pré-E8 V97.1 (R09–R15) e migração aditiva `0014`:**
  - Migração aditiva `202612210014_v97_1_pre_e8_foundations` (MariaDB 10.6–12.x Linux/Windows, `0001..0013` intocadas, upgrade real `0001..0013 → 0014` validado sem perda).
  - `R09–R10`: `organization.create`/`update` (S39), provisionamento por link descartável hasheado (`/definir-senha`), `/perfil` (senha própria, revogação de sessões, último acesso), `/pessoas` com filtros e prévia de capacidades, `/historico` com filtros e links de origem.
  - `R11–R12`: biblioteca `/documentos` reutilizando `authorizeDocumentDownload` (zero `storageKey`), duplicidade cega `409` + solicitação cega de carteira (`S66/S68`), overrides contextuais de contato/endereço no Show (`S71/S96`) e identidade emissora por `Organization` com snapshot imutável v1 em contratos/PDF (`LA07`).
  - `R13–R14`: relatos locais (`LA04`) e comunicados escopados separados das pendências (`LA06`) em `/relatos` e `/notificacoes`; fila 100% offline/simulada do Google Agenda (`LA09`/`S11`) e dry-run `d08-prep-v2`.
  - `R15`: 5 ajustes finos de acabamento visual corrigidos por inspeção direta das 18 telas + matriz unificada E5 completa (`PM`, `D01–D09`, `S01–S102`, `C01–C59` com C48 ausente, `ADV/RF/RP/G/H94/UX90/LA01–10/R01–15`).
- **Evidência técnica executada (local sintético · Node 24.22.3 / MariaDB 12.3.4):**
  - `verify-ddl.mjs` (14 migrações + DMMF + CHECKs `errno 4025` OK), upgrade `0001..0013 → 0014` OK, `db:migrate/status/diff` (`No difference detected.`), `db:seed` 2x idempotente, `lint` (0/0), `typecheck` (0), `build` OK.
  - **59 unit + 53 HTTP + 20 Playwright/Axe + Smoke pós-reinício = 132 / 132 PASS**.
  - `backup-restore-check.mjs` OK (55 tabelas, 2.455 linhas, 24 snapshots, 45 docs privados, falhas negativas detectadas); `d08-prep.mjs` (`d08-prep-v2`) OK (0 escritas DB, 0 segredos); `scripts/v97-visual-audit.mjs` **18/18 telas com 0 violações Axe graves e 0px overflow** (`1440/1024/390/320`).
  - `npm audit --omit=dev`: 2 alertas upstream `high` em `mysql2 <=3.24.6` (`GHSA-f763-mv98-7rv9`) via CLI `prisma@7.10.1` (runtime usa apenas `@prisma/adapter-mariadb` + `mariadb@3.5.4`, zero uso de `mysql2`, registrado transparentemente).
- **Limites e etapas separadas:** revisão independente ChatGPT, autorização específica de publicação no laboratório habitual V93, confirmação de papéis do piloto e homologação humana em lote, decisão sobre serviços reais (CEP/Google/SMTP/R2), jurídico, carga/segurança de produção, migração real e E8.
- **Referências:** [relatório V97.1](../reviews/E7_5_V97_1_EXECUTION_REPORT.md), [matriz E5](../reviews/E7_5_V97_1_COVERAGE_MATRIX.md), [plano de piloto](../reviews/E7_5_V97_1_PILOT_PLAN.md), [revisão V97](../reviews/E7_5_V97_UX_CONSOLIDATION_REVIEW.md), [varredura V97.1](../reviews/E7_5_V97_1_PRE_E8_COVERAGE.md), [RESUME](RESUME.md), [INDEX](INDEX.md).

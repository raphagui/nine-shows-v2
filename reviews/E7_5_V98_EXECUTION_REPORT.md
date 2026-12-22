# V98 · Relatório Consolidado de Execução — Missão Focal Pré-Piloto (`R01`–`R06`)

**Data:** 22/12/2026 BRT · **Repositório:** `raphagui/nine-shows-v2` · **Branch exclusiva:** `feature/e7-v96-ux-consolidation`
**Base funcional revisada (V97.1):** `619fbe5f1ea51d0b9d6b4b91939b2b8ba6be5336`
**Checkpoint documental de referência (parecer ChatGPT V98):** `b3e3618e2f8ccbda4608c6e1072e9eba84aff541` ([reviews/E7_5_V98_INDEPENDENT_REVIEW.md](E7_5_V98_INDEPENDENT_REVIEW.md))
**HEAD funcional verificado nesta entrega:** `dbc45e3822091c9ac8a72a7b03c5db4108e840d3` (`dbc45e3`)

> [!IMPORTANT]
> **Escopo e restrições rigorosamente observados:**
> Toda implementação e validação ocorreu exclusivamente em **ambiente local sintético** (`MariaDB 12.3.4-MariaDB` em `127.0.0.1:33307`, `Node v24.22.3`, `Next.js 16.5.3`, `Prisma 7.10.1`, Chromium local via Playwright/Axe).
> **Não** foram realizados deploy, PR, merge em `main`, alteração no laboratório `V93`/`V88`, alteração na versão `1.x`, criação de infraestrutura ou serviços externos, custos, importação de dados reais, ativação do piloto nominal, edição de `docs/design/*.html`, edição das migrações `0001..0014`, declaração de homologação humana ou avanço para `E8`.

---

## 1. Resumo Executivo e Commits Publicados na Branch

Todos os seis achados da missão focal V98 (`R01`–`R06`) foram corrigidos, cobertos por testes automatizados dedicados e validados integralmente sobre a bateria de regressão pré-existente, preservando os avanços visuais e operacionais da V97.1 (Financeiro `UX-01-A`, Produção `UX-02B-R2`, Artistas, Novo Show, calendário pt-BR, riders independentes Técnico/Camarim e autonomia administrativa).

| Ordem | Commit | Escopo objetivo |
|---|---|---|
| 0 | `b3e3618` | Parecer independente ChatGPT V98 (checkpoint documental de referência) |
| 1 | `c77232e` | Migração aditiva `0015` + **`R01`** identidade institucional Nine estável (`Organization.systemKey = 'NINE'`) |
| 2 | `f03bb53` | **`R02`** ciclo explícito de contas (`PENDING_INVITE`/`ACTIVE`/`DISABLED`), pré-validação antes de `scrypt`, revogação na troca de senha, teto global + por prefixo e guarda atômica |
| 3 | `5ad8065` | **`R03`** biblioteca `/documentos` completa, contextual e escalável sem `take: 500`, sem corte de pacote (`take: 3`/`shows[0]`), sem N+1 e com ACL idêntica ao download |
| 4 | `50f422d` | **`R04`** solicitações de carteira (`S66`/`S68`) com revalidação ao vivo na aprovação, invalidação automática em revogação, guarda concorrente atômica e paginação real `>50` |
| 5 | `91cbe6d` | **`R05`** fila offline simulada Google Agenda com `sourceRevision`/`supersededAt` (`A→B→A`, `CANCEL`/retry sem ressurreição) + correção verificada de `mysql2@3.25.0` (`0` vulnerabilidades) |
| 6 | `dbc45e3` | Ampliação dos CHECKs `INVALIDATED`/`SUPERSEDED` na `0015`, correção de bug real cross-team em `requestClientAccess` (`client-access.ts`), normalização de data/hora em `setShowPhase`, **`R06`** ensaio seguro de piloto (`scripts/seed-pilot.ts`), suíte `tests/v98-http.test.mjs`, unitário `V98 R01` e atualização das 18 evidências visuais |
| 7 | *(este commit documental)* | Relatório consolidado V98, atualização da matriz E5 (`reviews/E7_5_V97_1_COVERAGE_MATRIX.md`), `docs/CURRENT_STATE.md` e `docs/INDEX.md` |

---

## 2. Fechamento Técnico por Requisito (`R01`–`R06`)

### `V98 R01` · Identidade Institucional Nine Estável (`Organization.systemKey = 'NINE'`)
- **Problema corrigido:** A classificação institucional da Nine dependia do literal mutável `organization.name === 'Nine'`, quebrando origem comercial, `resolveNineTeamId`, Produção `INTERNAL`, finanças em dois livros e filtros caso a Nine fosse renomeada ou se uma organização externa adotasse o nome `"Nine"`.
- **Implementação (`c77232e`):**
  - Coluna `Organization.systemKey VARCHAR(32) NULL` com índice `UNIQUE` (`Organization_systemKey_key`) na migração `0015`. Backfill seguro promove apenas `participates = 1 AND name = 'Nine'`; qualquer ambiguidade (2+ organizações participantes chamadas `'Nine'`) aborta a migração com `ER_DUP_ENTRY` (`errno 1062`) sem reclassificação parcial.
  - Todos os pontos de decisão no servidor, domínio, UI e seeds (`src/server/finance.ts`, `src/server/commercial.ts`, `src/server/production.ts`, `src/server/responsibilities.ts`, `src/server/accounts.ts`, `src/server/access.ts`, `src/server/catalog.ts`, `src/server/contracts.ts`, `src/server/reports.ts`, `src/domain/production.ts`, `src/ui/organization-admin-panel.tsx`, `scripts/seed.ts`, `scripts/seed-pilot.ts`) passaram a verificar `systemKey === 'NINE'` / `isNineOrg`.
  - Unicidade de nome entre organizações participantes imposta em `createOrganization` e `updateOrganization` (`409`); `production.assign` impõe `INTERNAL ⇔ systemKey === 'NINE'` (`422`); UI exibe selo `Organização principal` imutável em `/equipes`.
- **Provas executadas:**
  - `tests/production.test.ts` (`V98 R01`): testa renomeação da Nine + organização externa chamada literalmente `"Nine"` nas regras puras de produção/classificação.
  - `tests/v98-http.test.mjs` (`V98 R01`): renomeia Nine via `organization.update`, cria organização externa chamada `"Nine"`, comprova `EXTERNAL_TEAM`, rejeição `422` em `production.assign(INTERNAL)`, concorrência `409` em `issuerRevision`, unicidade `409`, venda em pacote misto na Nine renomeada com conciliação em dois livros centavo a centavo (`12.000,00` Nine / `4.000,00` Brisa, Fee `1.000,00`, Comissão `1.000,00`, Custo `500,00`, Carreira `9.500,00`), fechamento `v1` independente e preservação exata do `companyName` original na versão contratual `v1` emitida antes do rename.
  - `v98-probes.mjs` (`PROBE 1A` e `PROBE 1B`): upgrade `0001..0014 → 0015` e aborto seguro por ambiguidade (`ER_DUP_ENTRY`).

### `V98 R02` · Integridade do Ciclo de Contas, Convites, Recuperação e Bloqueios
- **Problema corrigido:** A inferência implícita (`active = false && passwordSetAt = null`) confundia contas inativas legadas com convites pendentes; `changeOwnPassword` não revogava tokens abertos; `consumeAccountTokenPassword` executava `scrypt` antes de validar formato/existência/estado e contava apenas limite por prefixo.
- **Implementação (`f03bb53`):**
  - Enum explícito `AccountLifecycleStatus` (`PENDING_INVITE`, `ACTIVE`, `DISABLED`) na tabela `Account` com índice composto `(lifecycleStatus, active)` e backfill conservador na `0015`: contas ativas → `ACTIVE`; contas inativas legadas (`active=false, passwordSetAt=null`) e convites revogados → `DISABLED`; apenas contas provisionadas pós-0014 com `AccountToken(INVITE)` aberto → `PENDING_INVITE`.
  - `account.resetToken.create` bloqueia (`409`) qualquer conta `DISABLED` (inclusive legadas pré-0014 e desativadas depois).
  - `account.active(false)` faz transição explícita para `DISABLED`, revoga todas as sessões, revoga todos os `AccountToken` abertos e invalida solicitações `PENDING` de carteira do titular.
  - `changeOwnPassword` revoga todos os `AccountToken` abertos e demais sessões ativas.
  - `consumeAccountTokenPassword`: teto global (`60/15min`) + teto por prefixo (`8/15min`); pré-valida formato, existência, expiração e `lifecycleStatus` **antes** de `scrypt`, devolvendo resposta genérica uniforme `410` (sem oráculo de enumeração); executa atualização atômica condicionada (`updateMany` com `lifecycleStatus`, `active` e `revision`) dentro de `withAuthority`.
- **Provas executadas:** `tests/v98-http.test.mjs` (`V98 R02`) cobrindo conta inativa legada `401`/`409`, conta legada ativa desativada `DISABLED`, revogação de links em `account.password.change`, concorrência `account.active(false)` vs consumo do link (`[200, 410]`/`409` sem ativação espúria), link expirado `410` genérico, pré-validação sem oráculo e teto global `429`.

### `V98 R03` · Biblioteca Completa, Contextual e Escalável de Documentos (`/documentos`)
- **Problema corrigido:** `listAuthorizedDocuments` aplicava `take: 500` antes da filtragem ACL (ocultando documentos autorizados quando havia >500 registros recentes de outras equipes), truncava pacotes com `take: 3` / `shows[0]` e executava consultas N+1.
- **Implementação (`5ad8065`):**
  - Extraído núcleo canônico `evaluateDocumentAuthorization` em `src/server/commercial.ts`, reutilizado exatamente por `authorizeDocumentDownload` (download individual) e `listAuthorizedDocuments` (listagem).
  - `src/server/documents.ts` reescrito com pré-filtro SQL orientado a recursos autorizados + varredura em lotes por cursor ordenado (`(uploadedAt DESC, id DESC)` usando os novos índices da `0015`), sem teto `take: 500`, sem N+1 (`queryStats: { dbQueries, candidatesScanned }`), carregando **todos** os shows/artistas de pacotes multiartista (sem `take: 3`), filtrando por qualquer artista/show do pacote e nunca expondo `storageKey`.
  - `src/ui/documents-page.tsx` exibe selo `Pacote · N apresentações` e lista completa de artistas/títulos autorizados (comprovado visualmente em `reviews/evidence/v97-1/13-documentos-biblioteca-1440.png`).
- **Provas executadas:** `tests/v98-http.test.mjs` (`V98 R03`) inserindo **505 documentos externos mais recentes**, verificando que o documento antigo da Nine permanece acessível com paginação exata (`totalCount`), pacote de **4 apresentações** preservado integralmente na listagem e busca pelo 4º artista/show, arquivo ausente em disco retornando `404` limpo no download, equivalência exata listagem ↔ download, zero `storageKey` e orçamento controlado de queries SQL (`dbQueries <= 12`).

### `V98 R04` · Solicitações de Carteira com Revalidação Vigente e Paginação Real
- **Problema corrigido:** A aprovação de `ClientAccessRequest` podia conceder `WalletGrant` latente para solicitante revogado/desativado após abrir o pedido; além disso, a bateria V98 identificou dois defeitos reais adicionais que foram prontamente corrigidos:
  1. Em `src/server/client-access.ts` (`requestClientAccess`), o spread `{ id: cmd.teamId, ...(session.teamId ? { id: session.teamId } : {}) }` sobrescrevia `cmd.teamId` com `session.teamId` e devolvia `404` em vez de `403` quando um vendedor tentava solicitar acesso em equipe alheia — corrigido com guarda explícita `if (session.teamId && cmd.teamId !== session.teamId) throw forbidden();` antes da consulta.
  2. A constraint `ClientAccessRequest_status_check` da migration `0014` não contemplava `'INVALIDATED'` — ampliada aditivamente na migration `0015` (mantendo `0014` intocada e validada por `verify-ddl.mjs`).
- **Implementação (`50f422d` + `dbc45e3`):**
  - `checkClientAccessRequesterEligibility` revalida ao vivo na aprovação (equipe participante, cliente ainda na equipe, pessoa no ambiente, conta `ACTIVE`, vínculo `SELLER` ativo na equipe).
  - `invalidateStaleClientAccessRequests` wired em `account.active(false)` e `membership.set(SELLER, false)`.
  - Atualização atômica `updateMany({ where: { id, status: 'PENDING' } })` garantindo `[200, 409]` sob corrida concorrente.
  - Paginação real + contagem exata (`totalCount`, `totalPages`, `page`, `limit`) em `listPendingClientAccessRequests`, novo endpoint `GET /api/foundation/client-access-requests` (exclusivo ADMIN Nine), controles em `/clientes?reqPage=...` e indicador de excedente em `src/server/notifications.ts`.
- **Provas executadas:** `tests/v98-http.test.mjs` (`V98 R04`) validando erro `403` cego cross-team, invalidação automática na revogação do vínculo `SELLER`, revalidação ao vivo de registro `PENDING` pré-0015 órfão (`INVALIDATED`, zero `WalletGrant`), aprovação concorrente atômica `[200, 409]`, liberação legítima pós-restauração e escala `>50` (55 solicitações paginadas em 3 páginas com `totalCount` exato e bloqueio `403` para não-ADMIN).

### `V98 R05` · Fila Offline Simulada do Google Agenda e Remediação de `mysql2`
- **Problema corrigido:** `dedupKey` sem revisão causava regressão de estado em cenários `A → B → A` e permitia que `retry` de um `UPSERT` falhado ressuscitasse evento posteriormente cancelado (`CANCEL`). Além disso, `npm audit` reportava `mysql2 <=3.24.6` (`GHSA-f763-mv98-7rv9`) na árvore da CLI `prisma@7.10.1` e aparecia em `.next/required-server-files.json`. Durante a bateria, também detectamos que `CalendarSyncItem_status_check` (`0014`) não incluía `'SUPERSEDED'` e `setShowPhase` passava `cmd.commercialDate`/`cmd.clockTime` crus em vez da agenda normalizada `parseSchedule(cmd)`.
- **Implementação (`91cbe6d` + `dbc45e3`):**
  - `CalendarSyncItem.sourceRevision` e `supersededAt` + índices compostos + ampliação de `CalendarSyncItem_status_check` (`SUPERSEDED`) na migration `0015`.
  - `buildCalendarDedupKey` versionado com `r<sourceRevision>`; `enqueueCalendarSyncItem` marca projeções anteriores `PENDING`/`FAILED_SIMULATED` do mesmo compromisso como `SUPERSEDED`; `validateLiveCalendarItem` revalida revisão mais nova, vínculo participante do artista e estado vivo do Show/Indisponibilidade antes de sincronizar ou retentar.
  - Todos os 7 pontos `safeEnqueueCalendarSync` em `src/server/commercial.ts` passam `sourceRevision` real e agenda normalizada (`parseSchedule`). Zero warnings durante toda a suíte HTTP!
  - `package.json` + `package-lock.json`: override SemVer minor `"prisma": { "mysql2": "3.25.0" }` (versão oficial corrigida para `GHSA-f763-mv98-7rv9`), confirmado via `npm ls mysql2` (`prisma@7.10.1 -> mysql2@3.25.0 overridden`) e `npm audit --omit=dev` / `npm audit` = **0 vulnerabilidades**.
- **Provas executadas:** `tests/v98-http.test.mjs` (`V98 R05`) validando `A → B → A` com 1 único `PENDING` na data final `A` e revisões anteriores `SUPERSEDED`, falha simulada em `UPSERT` + `CANCEL` + `retry` preservando `SUPERSEDED` (zero ressurreição) e payload estritamente mínimo (sem valores comerciais, Pix ou contato de cliente).

### `V98 R06` · Preparação Segura do Piloto Nominal e Consolidação
- **Implementação (`dbc45e3`):**
  - `scripts/seed-pilot.ts` reescrito para segurança pré-piloto:
    - Exige `--confirm-synthetic-pilot` e `--credentials-out <caminho-fora-do-repo>` (recusa qualquer caminho dentro do repositório).
    - Reutiliza integralmente a organização canônica Nine (`systemKey = 'NINE'`, fallback `e7100000-0000-4000-8000-000000000001`) e a equipe Nine canônica (`e7100000-0000-4000-8000-000000000011`), sem criar segunda `"Nine"`.
    - **Zero senha compartilhada:** os 2 ADMINs recebem senhas individuais aleatórias de alta entropia; os 12 demais perfis (comercial, produção, financeiro, gestão externa e artistas) nascem em `PENDING_INVITE` com convites descartáveis individuais (`AccountToken` de 72h com hash SHA-256). Credenciais e links são gravados exclusivamente no arquivo externo `--credentials-out`, com zero vazamento em `stdout`.
    - **5 cenários representativos com datas móveis** ancoradas em `todaySaoPaulo()` (`-10d` fechado v1 + PDF, `+3d` produção entregue + ajuste tardio, `+7d/+8d` pacote multiartista com madrugada D+1, `+14d/+15d` externo em dois livros + taxa externa, `+24d` negociação aberta abaixo do mínimo).
    - Grafia correta **Samir** (com `i`) preservada em código, seed e plano.
  - `reviews/E7_5_V97_1_PILOT_PLAN.md` atualizado com as regras de credenciais individuais, datas relativas e tabela explícita de reconciliação nominal (`PRODUCT_MASTER-CONTEXTO` Macau/Aime/Joe/Kevin/WZ vs `HO05` DJ Aimi/DJ Alexia/Jhow/DJ Keevin — aguardando confirmação humana antes de qualquer ativação).
- **Prova executada:** `v98-probes.mjs` (`PROBE 2`) executou `scripts/seed-pilot.ts` **duas vezes consecutivas** em base MariaDB descartável (`nine_e7_pilot_probe`), validando idempotência exata (`createdAccounts: 0, preservedAccounts: 14, createdDeals: 0, preservedDeals: 5`), reutilização da Nine canônica, 2 senhas distintas + 12 convites únicos fora do repo, zero segredo em `stdout` e descarte limpo da base temporária.

---

## 3. Evidências Efetivamente Executadas (Ambiente Local Sintético)

Todas as verificações abaixo foram executadas **após o commit funcional `dbc45e3`** em `MariaDB 12.3.4-MariaDB` (`127.0.0.1:33307`), `Node v24.22.3`, `Next.js 16.5.3` e Chromium local:

| Verificação / Comando | Resultado real | Detalhe mensurável |
|---|---|---|
| `npm run lint` | **PASS** | 0 erros, 0 avisos |
| `npm run typecheck` | **PASS** | 0 erros TypeScript |
| `npm run test:unit` | **PASS** | **60 / 60** (59 anteriores + `V98 R01` em `tests/production.test.ts`) |
| `npm audit --omit=dev` & `npm audit` | **PASS** | **0 vulnerabilidades** (`prisma@7.10.1 -> mysql2@3.25.0 overridden`) |
| `npm run build` | **PASS** | Compilação Next.js 16.5.3 limpa |
| `npm run db:verify-ddl` *(base vazia)* | **PASS** | 15 migrações (`0001..0015`), paridade DMMF completa, rejeições CHECK `errno 4025` + aceitação V98 `INVALIDATED`/`SUPERSEDED`; checksum `0015`: `082d1b0e5e6fa0088c58fb2948f1ed87c27f4fb5176eadf81cf5ecb33f271dcd` |
| `v98-probes.mjs` (`PROBE 1A` / `1B` / `2`) | **PASS** | Upgrade real `0001..0014 → 0015` OK; ambiguidade Nine abortada com `ER_DUP_ENTRY` OK; `scripts/seed-pilot.ts` 2x idempotente em DB descartável OK |
| `db:migrate` / `db:status` / `db:diff` / `db:seed` 2x | **PASS** | 15 migrações aplicadas, `Database schema is up to date!`, `No difference detected.`, seed 2x idempotente |
| `npm run test:web` (HTTP + Playwright/Axe + Smoke) | **PASS** | **58 HTTP** (`16+10+11+4+3+9+5`, sendo 5 novos `tests/v98-http.test.mjs`) + **20 Playwright/Axe** (`10+2+3+1+1+3`) + **Smoke pós-reinício** = **138 / 138 + Smoke PASS**; 0 warnings de agenda |
| `scripts/backup-restore-check.mjs` | **PASS** | 55 tabelas, 2.628 linhas, 25 snapshots de fechamento, 47 docs privados verificados por SHA-256, dump `1.345.322 B` (`sha256: a64297dc...`), falhas negativas `missing`/`truncated`/`originUntouched = true` |
| `scripts/d08-prep.mjs` | **PASS** | Idempotente, 0 escritas DB, 0 segredos (`sha256: ce8064af...`); saída temporária removida do repo |
| `scripts/v97-visual-audit.mjs` | **PASS** | **18 / 18** capturas atualizadas em `reviews/evidence/v97-1/`, **0 violações Axe graves**, **0px overflow** (`1440/1024/390/320`); inspecionadas `13-documentos` (`Pacote · 2 apresentações`) e `16-equipes` (`Organização principal`) |
| Integridade de protótipos e migrações históricas | **PASS** | `git diff b3e3618 -- docs/design/` vazio; `prisma/migrations/` com apenas adição `0015` (`0001..0014` intocadas) |

---

## 4. O Que Permanece Pendente / NÃO Executado (Separação Honesta)

1. **Revisão independente pelo ChatGPT** sobre esta entrega V98 (`dbc45e3` + este relatório) antes de qualquer autorização de atualização do laboratório habitual `V93`.
2. **Publicação no laboratório habitual `V93` (Hostinger)** por upgrade aditivo com backup prévio e plano de rollback: **não executada** (aguarda parecer favorável + autorização expressa do operador).
3. **Confirmação humana de nomes/papéis e ativação do piloto nominal** (reconciliação `PRODUCT_MASTER-CONTEXTO` vs `HO05` em `reviews/E7_5_V97_1_PILOT_PLAN.md`) e **homologação humana em lote (`HO06`/S74/C59)**: **não iniciadas**.
4. **Integrações externas reais** (base postal nacional CEP, OAuth Google Agenda, SMTP institucional, storage S3/R2): mantidas 100% offline/simuladas e **pendentes de decisão**.
5. **Decisões de negócio e jurídico em aberto:** `M14`/`M30`, `RF-04` (política definitiva de negativo), `ADV17` (política definitiva de distrato/multa), delegação histórica fina (`S37`), revisão jurídica das cláusulas contratuais.
6. **Testes de carga/estresse de produção, auditoria de infraestrutura Hostinger, exportador `1.x`, migração real de dados e etapa `E8`**: **fora de escopo e não executados**.

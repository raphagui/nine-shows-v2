# Relatório Consolidado · V67 — Missão Corretiva C-fix (`CF01–CF05`)

- **Data:** 18/12/2026 BRT
- **Origem documental (somente leitura):** `origin/docs/preproduction-foundation` @ `acd90f14098ed6ab23627268b7321d52192ae494` (`V67`)
- **Base funcional de entrada:** `feature/e7-integrated` @ `ddf2e654d5576f46bb7f4f67dd88a54e9a348d2c`
- **Branch de entrega:** `feature/e7-integrated` (preservando `feature/e7-1-commercial-agenda` em `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Commit de código, migration `0008` e testes congelado/testado:** `863b96483b73696974844e8a8df217137d2257dd`
- **Evidências:** [reviews/evidence/e7-3-cfix/ROTEIRO.md](evidence/e7-3-cfix/ROTEIRO.md) · [SHA256SUMS](evidence/e7-3-cfix/SHA256SUMS)
- **Fronteira de encerramento:** antes do **Lote D (Relatórios)** — sem merge, PR, deploy, SSH, Hostinger, dados reais ou alterações na versão 1.0.

## 1. Resumo Executivo

Os cinco grupos corretivos **`CF01–CF05`** da missão V67 foram reproduzidos na base `ddf2e654`, corrigidos em um único lote coeso (com a migration aditiva `202612180008_e7_3_cfix`), cobertos por novos testes unitários e HTTP ponta a ponta e verificados em uma regressão consolidada final (`78/78` testes + Restart Smoke + `npm audit --omit=dev` com `0` vulnerabilidades).

> **Nota explícita de escopo:** esta é uma **validação técnica em ambiente sintético local**. Ela **não equivale à homologação humana** por papel/tarefa.

## 2. Resultado por Item (`CF01–CF05`)

### CF01 — Privacidade em pacote misto, autoridade estrita e proteção de irmão fechado

- **Antes (`ddf2e654`, `cfix-repro-before.log`):**
  - Financeiro de uma equipe no pacote misto recebia `leakedSiblingPrice: "500000"`, `leakedDealTotal: "1300000"` e `leakedDealReceived: "500000"`.
  - Anulação de recibo entre equipes diferentes retornava `crossTeamVoidStatus: 200`.
- **Correção (`863b964`):**
  - `src/server/finance.ts`: adicionados `canViewAllDealShowsFinance`, `canEditAllDealShowsFinance`, `assertShowFinanceEditScope`, `assertReceiptAuthority` e `dealTeamIdsOf`.
  - Filtragem server-side em `getShowFinanceDetail`: mascara `siblingShows`, `dealTotalCents`, `receiptsSummary.netReceivedCents` (`null`), `signals`, `installments`, `originShowId`, `transfer.showId` e `participatingTeams` quando `!canViewAllDealShowsFinance`.
  - Autoridade estrita de livro/origem/transferência/equipes do acordo e guarda de irmão fechado em `saveDealShowPrices`, `saveShowEconomicTerms`, `saveDealReceipt`, `voidDealReceipt`, `attributeDealReceipt`, `reviewSignalConference`, `saveDealTeamTransfer` e `voidDealTeamTransfer` (com concorrência `transferRevision` em `src/domain/input.ts`).
- **Depois (`cfix-regressao-final.log`):**
  - Em `tests/e73-http.test.mjs`, Financeiro da Nine no pacote misto vê `receiptsSummary.netReceivedCents === null`, `attributedToShowCents === '500000'` e `pendingInboundTransferCents === '0'`; `ADMIN Nine` continua vendo `1300000` (sem duplicar repasse). Anulação cruzada bloqueada e escopo de edição/atribuição/repasses validado em `V67 C-fix CF01..CF05`.

### CF02 — Devoluções/multas sem imputação duplicada, parcelas e reconfirmação de sinal

- **Antes (`ddf2e654`, `cfix-repro-before.log`):**
  - Reconfirmar sinal após anulação (`soft-void`) colidia em índice único retornando `signalReconfirmAfterVoidStatus: 409` (`"Já existe um cadastro com esses dados neste ambiente."`).
  - **Transparência sobre o baseline `cfix-repro-before.log`:** o script de reprodução disparou devolução antes de `signal.review`, obtendo `unallocRefundCreateStatus: 422` (saldo líquido ainda `0` no baseline). A imputação indevida de `!originShowId` 100% em cada irmão foi identificada na inspeção estática da base `ddf2e654` (linhas 473/479/485 de `src/domain/finance.ts`) e reproduzida/validada pós-correção criando sinal/recebimento antes da devolução.
- **Correção (`863b964`):**
  - `src/domain/finance.ts`: devoluções e multas sem `originShowId` não são imputadas 100% a cada irmão (`0` em cada irmão até atribuição explícita); cálculo de parcelas `REFUNDED`/canceladas sem dívida fantasma e `unlinkedRefundedCents` bloqueando `directQuote` indevido.
  - `src/server/finance.ts`: teto de devolução aplicado também no ramo de **edição** de `saveDealReceipt`; bloqueio de anulação de recibo exigido por devolução existente; `attributeDealReceipt` suporta `REFUND` e `FINE_*` com guarda por show alterado; `reviewSignalConference` gera `requestId` estável por tentativa (`signal-conf-${evidence.id}-v${priorLinkedCount+1}`) evitando colisão `409` após `soft-void` e preservando idempotência (`src/domain/input.ts`).
  - `src/ui/finance-detail.tsx`: selo de parcela devolvida e ação `Atribuir` em `REFUND`/`FINE_*`.
- **Depois (`cfix-regressao-final.log`):**
  - Testes unitários `V67 CF02 + CF03 + CF05` (`tests/finance.test.ts`) e cenário HTTP `V67 C-fix CF01..CF05` (`tests/e73-http.test.mjs`) confirmam imputação `0` antes de atribuir, teto em edição, vínculo com parcela devolvida e reconfirmação de sinal após `soft-void`.

### CF03 — `ADV17` (cancelamentos no Financeiro) e `RF-04` (resultado negativo legítimo)

- **Antes (`ddf2e654`, `cfix-repro-before.log`):**
  - Custo lançado pelo Financeiro em Show cancelado retornava `financeCostOnCanceledStatus: 403`.
  - Fechamento de Show cancelado retornava `canceledCloseStatus: 422` (`"Apresentação cancelada, adiada ou expirada não entra em fechamento regular. Recebimento individual ainda incompleto."`).
- **Correção (`863b964` + Migration `202612180008_e7_3_cfix`):**
  - `prisma/schema.prisma` + `migration.sql` (`CHECK`s `errno 4025`): enum `ObligationCoverageKind` (`NONE`, `COMPANY_ABSORPTION`, `THIRD_PARTY_ADVANCE`); colunas `canceledTermsConfirmed`, `canceledFeeCents`, `canceledCommissionCents` em `ShowEconomicTerms` (`ShowEconomicTerms_canceled_check`); colunas `coverageKind`, `coverageCents`, `coveragePayerPersonId`, `coveragePayerName` em `ShowObligationPayment` (`ShowObligationPayment_coverage_check`).
  - `src/domain/policy.ts`: `canEditShowFinanceHandoff` libera `CANCELED` somente para a mesa do Financeiro (Produção comum segue `403`, e `POSTPONED`/`EXPIRED` seguem bloqueados — testes `tests/policy.test.ts` e `tests/e72-http.test.mjs` atualizados conforme V67).
  - `src/domain/finance.ts`, `src/server/finance.ts`, `src/server/artist-pdf.ts`, `src/ui/finance-detail.tsx`: resolução de cancelamento com zero explícito vs desconhecido, sinalização `canceledNoMovement` (encerramento desnecessário quando sem movimento), custo econômico vs caixa titular (`OTHER_PAID` excluído do caixa titular), e fechamento `RF-04` negativo (`-R$ 400,00` no caso `10k/9k/700/700`) exigindo `coverageKind` explícito (`COMPANY_ABSORPTION` ou `THIRD_PARTY_ADVANCE`) para acertar Fee próprio e preservando o resultado econômico `-40000` e `coveredTotalCents: '40000'`; linhas de cancelamento/devolução/multa/cobertura no PDF 1.4 do Artista.
- **Depois (`cfix-regressao-final.log`):**
  - Aprovados `tests/policy.test.ts`, `tests/finance.test.ts`, `tests/e72-http.test.mjs` (`9/9`) e `tests/e73-http.test.mjs` (`6/6`, validando `resultCents === '-40000'` e `coveredTotalCents === '40000'`).

### CF04 — Fronteira unificada `COM-FIN-01`, preservação de parcelas e `UX-03B T03` (`D05.5`)

- **Antes (`ddf2e654`, `cfix-repro-before.log`):**
  - Vendedor trocando contratante de Show fechado obteve `sellerReplaceClientOnClosedStatus: 200` com `reviewOpenedBySeller: true`.
  - Atualização de parcelas recriou o ID (`installmentIdPreserved: false`: `da0824ab-...` → `c57ac260-...`).
- **Correção (`863b964`):**
  - `src/server/finance.ts`: `getLatestClosuresByKey` (nunca filtra `reviewOpen=false` antes de escolher a versão mais recente), `assertNoAffectedClosedShows` e `guardAndHandleClosureImpact` (substitui `flagCommercialImpactOnClosures`): bloqueia vendedor/produtor/gestor/artista com `409` **antes de qualquer escrita**; apenas `Financeiro` autorizado ou `ADMIN Nine` abre revisão contextual preservando `v1`/PDF.
  - `src/server/commercial.ts`: guarda aplicada antes de persistir em `updateDealPricing`, `updateDealPartial`, `updateDealPacts`, `updateDealInstallments`, `replaceDealClient`, `includeShowInDeal` (pacote global), `updateShowSchedule`, `setShowPhase` (`POSTPONED`/`CANCELED`/`ACTIVE`), `recordSignalEvidence` e `extendSignalEvidence`; adicionada `reconcileDealInstallments` preservando `DealInstallment.id` e recusando exclusão (`409`) de parcela com recibo ativo.
  - `src/server/production.ts`: `assertShowFinanceNotClosed` adicionado a `importProductionTeam`, `recordProductionResource` e `markProductionEntryPaid` (com `alreadyPaid?: boolean` em `src/domain/production.ts`).
  - `T03`/`D05.5`: `NOT_LOCATED` e confirmação exata em taxa externa não reabrem fechamento externo; exceção material de regra ou confirmação divergente abrem revisão apenas na equipe devedora (`teamFeeNotLocatedNotice` na UI).
- **Depois (`cfix-regressao-final.log`):**
  - `V67 C-fix CF01..CF05` confirma: ID da parcela preservado no replanejamento, `409` ao remover parcela com recibo, no-op neutro permitido ao vendedor em Show fechado, `409` sem mutação em `show.schedule.update`, `deal.pricing.update` (via `showQuotes`), `show.phase.set` e `production.resource.record`, e comportamento `T03`/`D05.5`.

### CF05 — Listagem de demonstrativos do Artista, `G08` e precisão monetária `BigInt`

- **Antes (`ddf2e654`, `cfix-repro-before.log`):**
  - Artista com acesso revogado ao Show ainda listava `revokedArtistListedCount: 8` itens com `firstDocDownloadStatus: 404`.
- **Correção (`863b964`):**
  - `src/server/finance.ts`: `listArtistStatements` alinhada com `canDownloadArtistStatement` (elimina links mortos `404`); `getOwnCommissionHistory` (`G08`) passa a inspecionar a equipe responsável real (`economicTerms`, `obligationPayments`, `resolveShowFinanceTeamId`) em vez de assumir a Nine.
  - `src/server/commercial.ts`, `src/server/finance.ts`, `src/server/production.ts`, `src/ui/finance-detail.tsx`: `Number(...)` em campos monetários/percentuais substituído por `formatCentsInput` / `formatPercentUnitsInput` com precisão exata `BigInt`.
- **Depois (`cfix-regressao-final.log`):**
  - Validado em `tests/finance.test.ts` e `tests/e73-http.test.mjs` (sem links mortos `404` após revogação, `G08` em equipe real e `BigInt` exato acima do limite seguro de `Number`).

## 3. Migrations e Integridade SQL

`0001..0007` permaneceram **100% intactas bit-a-bit**. Apenas a migration aditiva `202612180008_e7_3_cfix` foi criada:

| Migration | SHA-256 |
| --- | --- |
| `202612170001_initial` | `969a238d82141ae036e831653b382a3edb8678c814fd1b3f23e80e1734180e2d` |
| `202612170002_person_reference` | `dca80f0dcbda5526721c6552cb61a5a84f7def37a3adde897275de5d645394e6` |
| `202612170003_access_revision` | `770f89f9f7c1e9b29c7a9e50ec3b883558833757f7d9cd58753905a357466edc` |
| `202612170004_e7_1_commercial_agenda` | `fdac4879841fc46ea28f47ac28d9e60a91e19dcc221014164fcdced400180e76` |
| `202612180005_e7_2_production_contracts` | `b9300c2dc6f5aa50ccf52adb4c81ff6b6e30b482965ef5ac57160b16895563ac` |
| `202612180006_e7_2_bfix_document_owner_team` | `92de5facc0178b1de61cf8018df3ecf380b7029ed08db396011ba267a9b96df5` |
| `202612180007_e7_3_financeiro` | `e2787db29ff85c7c6eeee3f7f4410fd002d36fe9d4196a19d3eeb31ed3cf5bed` |
| `202612180008_e7_3_cfix` | `52adf16e056df81dafbb6d1159b0ef581de3432d84f340a6955b84b924bc1aba` |

Verificações (`cfix-ddl-and-upgrade.log`): `npm run generate` (Prisma `7.10.1`), `db:verify-ddl` x2 em banco limpo, upgrade sentinela `0001..0007 → 0008` (`2x CHECK errno 4025` verificados), `db:migrate`, `db:status` (`up to date`), `db:diff` (`No difference detected.`) e `db:seed` x2.

## 4. Resultado da Regressão Consolidada Final (`cfix-regressao-final.log`)

Commit validado: **`863b96483b73696974844e8a8df217137d2257dd`**

| Etapa | Resultado |
| --- | --- |
| `reset-db` → `db:migrate` → `db:seed` | OK (`8` migrations em MariaDB `12.3.4` sintético) |
| `npm run lint` | OK (`0` erros, `0` alertas) |
| `npm run typecheck` | OK (`0` erros) |
| `npm run test:unit` | **38/38** aprovados (`0` falhas) |
| `npm run build` | OK (`Next.js 16.5.3`) |
| `tests/http.test.mjs` (E7.0/E7.1) | **16/16** aprovados |
| `tests/e72-http.test.mjs` (E7.2/B-fix) | **9/9** aprovados |
| `tests/e73-http.test.mjs` (E7.3/C-fix) | **6/6** aprovados |
| `tests/browser.test.mjs` (E7.0/E7.1) | **6/6** aprovados |
| `tests/e72-browser.test.mjs` (E7.2) | **2/2** aprovados |
| `tests/e73-browser.test.mjs` (E7.3 + Axe WCAG 2.1 AA) | **1/1** aprovado (`0` violações; `0` overflow em 1440/1024/390/320) |
| Restart Smoke | OK (sessão opaca, cadastros, Produção, Financeiro, `PRODUCTION_PROOF`, `CONTRACT_DRAFT_PDF` e `ARTIST_STATEMENT_PDF` persistidos após reinício) |
| `npm audit --omit=dev` | **0** vulnerabilidades |

Total automatizado: **78/78 testes + Restart Smoke aprovados**.

## 5. Arquivos Alterados no Commit `863b964`

- Schema/DDL: `prisma/schema.prisma`, `prisma/migrations/202612180008_e7_3_cfix/migration.sql`, `scripts/verify-ddl.mjs`
- Domínio: `src/domain/finance.ts`, `src/domain/input.ts`, `src/domain/policy.ts`, `src/domain/production.ts`
- Servidor: `src/server/artist-pdf.ts`, `src/server/commercial.ts`, `src/server/finance.ts`, `src/server/production.ts`
- UI: `src/ui/finance-detail.tsx`
- Testes: `tests/e72-http.test.mjs`, `tests/e73-http.test.mjs`, `tests/finance.test.ts`, `tests/policy.test.ts`

## 6. Limites Honestos e Pendências

1. **Ajuste observado durante a validação final:** na primeira tentativa de `tests/e73-http.test.mjs`, o teste `E7.3 Pacote multiartista misto` ainda esperava `netReceivedCents: '1300000'` para o Financeiro da Nine (agora corretamente mascarado como `null` sob `CF01`), e o caso `deal.pricing.update` de 1 apresentação enviou `packageFee` em vez de `showQuotes` (no-op em acordo unitário). Ambos os testes foram ajustados para verificar o comportamento real (`netReceivedCents === null` para a equipe + `1300000` como `admin`; e `showQuotes` retornando `409` antes de mutação), seguidos pela regressão consolidada final verde.
2. **Homologação humana pendente:** os cenários de UX/operação por papel (Financeiro, Vendedor, Produção, Equipe externa, Artista e `ADMIN Nine`) seguem pendentes de homologação humana conforme o roteiro em `reviews/evidence/e7-3-cfix/ROTEIRO.md`.
3. **Sem Lote D:** o Lote D (Relatórios) não foi iniciado. Nenhuma alteração foi feita em `main`, `docs/preproduction-foundation`, `feature/e7-1-commercial-agenda`, migrations `0001..0007`, Hostinger ou versão 1.0.

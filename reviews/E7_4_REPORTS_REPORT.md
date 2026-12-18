# Relatório Consolidado · V68 — `D0` + Lote D (`E7.4 Relatórios`)

- **Data:** 18/12/2026 BRT
- **Origem documental (somente leitura):** `origin/docs/preproduction-foundation` @ `c82db6bbdacba71c1202c6eafa9448f629652ab5` (`V68`)
- **Base funcional de entrada:** `feature/e7-integrated` @ `aa99c16a57a09cd43052f05c0ece8f5c3313b78c`
- **Branch de entrega:** `feature/e7-integrated` (`feature/e7-1-commercial-agenda` preservada intacta em `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Commit Etapa 1 (`D0`):** `6b55261593f0c4b300219bbf8ae1a58f6924aa91`
- **Commit Etapa 2 (`E7.4 Relatórios` — código e testes congelado/testado):** `8bcf2758a11a463b3264fa1cffc00e74228cb985`
- **Evidências:** [reviews/evidence/e7-4/ROTEIRO.md](evidence/e7-4/ROTEIRO.md) · [SHA256SUMS](evidence/e7-4/SHA256SUMS)
- **Fronteira de encerramento:** antes da **E7.5** — sem merge, PR, deploy, SSH, Hostinger, dados reais, recursos/custos adicionais ou alterações na versão 1.0.

> **Nota explícita de escopo:** validação técnica executada em ambiente sintético local (`Node.js 24.22.3 LTS` + `MariaDB 12.3.4`). Ela **não equivale à homologação humana** (`R2.1`, `HO06`, jurídica e jornadas por papel continuam pendentes).

---

## 1. Portão Corretivo Focal `D0` (`6b55261`) — APROVADO

Todos os resíduos estáticos apontados na V68 foram corrigidos em [finance.ts](../src/server/finance.ts) e verificados em [e73-http.test.mjs](../tests/e73-http.test.mjs) (`d0-gate.log`: **7/7** aprovados):

1. **`assertShowFinanceEditScope`:** validação de pertencimento ao acordo (`404`) movida para **antes** do curto-circuito `ADMIN` institucional — integridade de IDs nunca é contornada.
2. **`saveDealShowPrices`:** preserva entradas omitidas e origens da versão vigente (nunca apaga irmão omitido); no-op parcial não gera revisão histórica redundante; validação de soma executada sobre o **mapa efetivo completo** (`422` sem remover irmãos); exclusão explícita de irmão alheio/fechado bloqueada (`403`/`409`).
3. **`attributeDealReceipt`:** adicionada `resolveEffectiveReceiptAttribution` considerando atribuições implícitas (`originShowId` / escopo único de sinal) ao comparar posição anterior → nova; entradas omitidas são preservadas (`422` se redistribuição sem ajustar irmão); movimentação de irmão alheio/fechado bloqueada (`403`/`409`).
4. **`reviewSignalConference`:** validação de pertencimento de `installmentId` ao acordo (inclusive `ADMIN`, `404`), verificação de `originShowId` e atribuições de `existingReceiptId` contra irmãos fechados (`409`) e existência da equipe recebedora `holderTeamId`.
5. **Repasse autorizado:** conferido que repasse `B → Nine` registrado por participante autorizado não concede poder sobre preço/caixa alheio (`403` em `finance.receipt.void` cruzado).

---

## 2. Arquitetura `E7.4 Relatórios` (`8bcf275`) — Fonte Única Canônica

- **Zero nova migration:** migrations `0001..0008` preservadas 100% bit-a-bit (`db:status` up to date, `db:diff` = `No difference detected.`).
- **Zero segundo motor financeiro:** [src/server/reports.ts](../src/server/reports.ts) faz leitura em lote único (`tx.deal.findMany`) e reutiliza diretamente `resolveDealTotal`, `resolveShowValue`, `resolveEffectiveShowPhase`, `computeDealReceiptAccount`, `computeShowFinancePosition`, `computeTeamFeeSummary`, `resolveActiveCareerRule` e `computeEntryBalance`.
- **Nenhuma chave Pix selecionada:** `paymentDestination` e `destinationSnapshot` não são consultados em `/relatorios`.
- **Projeção pura em `BigInt`:** [src/domain/reports.ts](../src/domain/reports.ts) implementa o catálogo **`M01–M32`**, estados **`ok`/`partial`/`unknown`/`na`** (`UX4-Q02`), fallback de métrica ativa **`UX4-Q01`**, arredondamento `roundDivHalfUp`/`percentTenthsHalfUp`, invariância de ordem e `escapeCsvCell` contra injeção de fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`, separador `;`, BOM UTF-8).
- **UI fiel a `UX-04 R3`:** [src/ui/reports-workspace.tsx](../src/ui/reports-workspace.tsx), [src/ui/reports-page.tsx](../src/ui/reports-page.tsx) e [app/styles.css](../app/styles.css), reaproveitando `Shell` e `ModalDialog` nativo `<dialog>`, com gráficos SVG inline acessíveis (`role="group"` após correção Axe `nested-interactive`) em `Linha`/`Barras` e `Barras`/`Rosca` (rosca desabilitada para indicadores não aditivos).
- **Autorização antes do cálculo (`D07.6` / `V55` / `G08`):**
  - `ADMIN Nine` (`view=admin`): escopos `full` (padrão institucional), `all`, `external_intermediated`, `external_accompanied`, `M32` (`Fee Full` + `Taxas externas`), comissões e drill-down completo.
  - `Financeiro` / `Gestão` (`view=team`): operações do próprio contexto; **sem** extrato geral de comissões (`commDue`/`commEstimated`/`commPaid` = `na` sob `V55`).
  - `Vendedor` (`view=seller`): próprias vendas, aba **`Minhas comissões`** (`UX4-COM-01`), **ranking agregado `V55`** (por cachê atribuído, sem `sellerPersonId`, sem clientes ou comissões alheias) e ranking de artistas com ticket médio contextual.
  - `Vendedor revogado / multifunção` (`G08`): conta ativa preserva acesso à visão `'seller'` (`Minhas comissões` e próprias vendas históricas) mesmo mantendo outro papel ativo como `PRODUCER`, **sem** restaurar ranking da equipe (`[]`) ou `/deals` (`403`).
  - `Artista` (`view=artist`): próprios Shows, cachê/bruto e resultado **fechado** (snapshot congelado + link para PDF privado próprio); sem clientes, vendedor, custos ou taxas.
  - `Produtor` (`view=producer`): apenas operacionais (`scheduled`, `count`, `expensesPaid`, `expensesDue`, `beneficiaries`); `sold`, `cache`, `bruto`, `fee`, `tax` e `clientReceipts` = `na`.

---

## 3. Matriz de Transferência `E5 → E7.4` (`M01–M32`)

Referência E5: `a0988a7476b79258f860e2dbfc9d9d91e385c158` (`reviews/UX04_METRIC_CATALOG.md`, `prototype/src/reports.mjs`).

| ID | Indicador | Unidade / Base | Fonte E7.4 | Status | Observação / Delta V55–V68 |
| --- | --- | --- | --- | --- | --- |
| M01 | `sold` (Vendido vigente) | BRL · fluxo (`saleDate`) | `Deal`/`Show`/`CommercialEvidence` | Transferido | Exclui cancelados; pacote global somado 1× (`S60/S62/S63`). |
| M02 | `soldOriginal` | BRL · fluxo (`saleDate`) | `Deal`/`Show`/`CommercialEvidence` | Transferido | Preserva coorte original com cancelados (`S62`). |
| M03 | `volume` (Acompanhado) | BRL · fluxo (`saleDate`) | `Deal`/`Show`/`CommercialEvidence` | Transferido | Apenas `ADMIN Nine` (`S60`: `300k`). |
| M04 | `external` | BRL · fluxo (`saleDate`) | `Deal`/`Show`/`CommercialEvidence` | Transferido | Segregado (`S60`: `30k`); `na` em `full`. |
| M05 | `count` | Qtde · fluxo (`saleDate`) | `Show`/`CommercialEvidence` | Transferido | Pacote 2 Shows conta `2` (`S63`). |
| M06 | `countOwn` | Qtde · fluxo (`saleDate`) | `Show`/`CommercialEvidence` | Transferido | Autoria Nine (`ADMIN`). |
| M07 | `artists` | Qtde distinta | `Show`/`Artist` | Transferido | Não aditivo (rosca desabilitada). |
| M08 | `scheduled` | Qtde · `commercialDate` | `Show` | Transferido | Distinto da data de venda (`S61`). |
| M09 | `closedShows` | Qtde · `closedAt` | `ShowFinancialClosure` | Transferido | Data real de conclusão. |
| M10 | `cache` (Ticket cachê) | BRL · média | `ShowEconomicTerms`/`Show` | Transferido | `S63`: sem rateio de pacote (`collapseGlobalPackages=false`). |
| M11 | `bruto` (Ticket bruto) | BRL · média | `DealShowPriceAttribution`/`Show` | Transferido | Corrigido em ensaio unitário para excluir pacote global sem preço individual (`R$ 15.000,00`, `2/4`). |
| M12 | `cancel` (Coorte) | BRL · `saleDate` | `Show` | Transferido | `S62`: `10k` cancelado da coorte de outubro. |
| M13 | `cancelEvents` | BRL · evento | `DealTermRevision(show.phase.changed)` | Transferido | Data efetiva do cancelamento (ex.: nov). |
| M14 | `conversion` | `%` · proposta D07.5 | `Show`/`CommercialEvidence` | Transferido `[Proposta]` | `S64`: `18/27 = 66,7%`; `0/0` → `Sem base`. |
| M15 | `openNegotiations` | Qtde · posição | `Show(ACTIVE,!confirmed)` | Transferido | Separada do denominador (`S64`: `3`). |
| M16 | `nineReceipts` | BRL · `receivedAt` | `DealReceipt(INTERNAL)` | Transferido | Caixa titular Nine sem duplicar repasse. |
| M17 | `extReceipts` | BRL · `receivedAt` | `DealReceipt(EXTERNAL)` | Transferido | Custódia externa identificada. |
| M18 | `clientReceipts` | BRL · `receivedAt` | `DealReceipt(RECEIPT)` | Transferido | Todos titulares no escopo autorizado. |
| M19 | `refunds` | BRL · `receivedAt` | `DealReceipt(REFUND)` | Evoluído (`ADV17/CF02`) | Agora suportado em escrita real (`E7.3/C-fix`) e sinalizado em `pendingUnattributed` 1× quando sem origem. |
| M20 | `plan` (Previsão) | BRL · `dueDate` | `DealInstallment` | Transferido | Horizonte futuro não cortado em `today` (`S61/UX4-Q04`). |
| M21 | `unknownPlan` | BRL · posição | `Deal`/`DealInstallment` | Transferido | Não inventa mês. |
| M22 | `rep` (Repasses) | BRL · `transferredAt` | `DealTeamTransfer` | Transferido | Não infla recebimento nem venda. |
| M23 | `transitPending` | BRL · posição | `DealReceipt`/`DealTeamTransfer` | Transferido | Saldo pendente de repasse entre equipes. |
| M24 | `feeDue`/`feePaid`/`feeOpen` | BRL | `ShowObligationPayment(FEE)` | Transferido | `S60`: `12k` separado do caixa; `na` fora de `full`/Nine. |
| M25 | `taxDue`/`taxDeclared`/`taxPaid`/`taxNotLocated`/`taxExcess`/`taxOpen` | BRL | `ShowTeamFeeRule`/`Entry` | Transferido | `T03/D05.5`; `na` no escopo `full`. |
| M26 | `commEstimated`/`commDue`/`commPaid` | BRL | `ShowObligationPayment(COMMISSION)` | Retificado (`V55/G08`) | Privado ao próprio vendedor (`Minhas comissões`) e `ADMIN Nine`; **não** exposto a `Financeiro` como extrato geral. |
| M27 | `expensesPaid`/`expensesDue` | BRL | `ProductionEntry`/`Payment` | Transferido | Ausência externa = `unknown`/`partial` (não `0`). |
| M28 | `sharesPaid`/`sharesClosed`/`sharesProvisional` | BRL | `ShowFinancialClosure`/`ObligationPayment` | Transferido | Fechado lê snapshot congelado (`v1`/`v2`). |
| M29 | `beneficiaries` | Qtde distinta + BRL | `ProductionPayment`/`ObligationPayment` | Transferido | Identidade canônica; pago vs aberto separados; homônimos sem `personId` não são mesclados. |
| M30 | `recurrence` / Top 3 | Qtde / `%` | `Deal`/`Client`/`Venue` | Transferido `[Proposta]` | Restrito à carteira autorizada. |
| M31 | `ranking` | BRL / Qtde | `Show`/`Deal.ownerPersonId` | Retificado (`V55`) | Ordenado por **cachê atribuído** (não bruto!), quantidade complementar, bruto opcional; ranking de artistas com ticket médio contextual disponível a vendedores autorizados, sem clientes/IDs/comissões. |
| M32 | `nineOwnSummary` | BRL | `M24 + M25` | Transferido | `Fee Nine (Full)` + `Taxas externas` lado a lado; não rotula lucro empresarial. |

---

## 4. Correções Reais Capturadas Durante a Validação

1. **D07.4 / S63 (`src/domain/reports.ts`):** `saleEntries` colapsava pacote global `30k` dentro da média de `bruto`, inflando `S63` para `R$ 20.000,00`. Corrigido com `collapseGlobalPackages = false` para `cache`/`bruto` (`R$ 15.000,00`, `2 de 4`).
2. **Serialização `BigInt` (`src/server/reports.ts`):** `distribution.sharePercentUnits` e `recurrence.top3ShareTenths` eram espalhados como `bigint` crus e quebravam `JSON.stringify` (`500`). Convertidos para `string`.
3. **G08 multifunção (`src/server/reports.ts`):** usuário multifunção (`Elisa`, `key(102)`) com `SELLER` revogado mantendo `PRODUCER` não recebia `'seller'` em `allowedViews`. Corrigido para incluir `'seller'` via `hasOwnHistoricalFacts` mantendo `rankingSellers = []` e `/deals` em `403`.
4. **Acessibilidade Axe (`src/ui/reports-workspace.tsx`):** `<svg role="img">` com pontos focáveis disparava `nested-interactive`. Alterado para `role="group"`, atingindo **0 violações WCAG 2.1 AA**.
5. **Polimento visual e de dado (`src/server/reports.ts` + `tests/e74-browser.test.mjs`):** `displayAmount` em métricas `BRL` sem valor (ex.: `Corrida S82`) corrigido de `1` para `Sem base`; `roleKind` de linhas sem comissão paga corrigido de `Destinatário efetivo` para `Credor`; espera explícita de `Atualizando…` removendo captura transitória nas abas `Financeiro` e `Custos`.

---

## 5. Resultado da Regressão Consolidada Final (`e74-regressao-final.log`)

Commit validado: **`8bcf2758a11a463b3264fa1cffc00e74228cb985`**

| Etapa | Resultado |
| --- | --- |
| `reset-db` → `db:migrate` → `db:status` → `db:diff` → `db:seed` x2 | OK (`8` migrations, `up to date`, `No difference detected.`) |
| `npm run lint` | OK (`0` erros, `0` alertas) |
| `npm run typecheck` | OK (`0` erros) |
| `npm run test:unit` (incl. `1.200` shows escala: **`84,6 ms`**) | **43/43** aprovados |
| `npm run build` | OK (`Next.js 16.5.3`) |
| `tests/http.test.mjs` (E7.0/E7.1) | **16/16** aprovados |
| `tests/e72-http.test.mjs` (E7.2/B-fix) | **9/9** aprovados |
| `tests/e73-http.test.mjs` (E7.3/C-fix/D0) | **7/7** aprovados |
| `tests/e74-http.test.mjs` (E7.4 Relatórios) | **2/2** aprovados |
| `tests/browser.test.mjs` (E7.0/E7.1) | **6/6** aprovados |
| `tests/e72-browser.test.mjs` (E7.2) | **2/2** aprovados |
| `tests/e73-browser.test.mjs` (E7.3 + Axe) | **1/1** aprovado |
| `tests/e74-browser.test.mjs` (E7.4 + Axe 1440/1024/390/320) | **1/1** aprovado (`0` violações; `0` overflow) |
| Restart Smoke | OK (`PRODUCTION_PROOF`, `CONTRACT_DRAFT_PDF` e `ARTIST_STATEMENT_PDF`) |
| `npm audit --omit=dev` | **0** vulnerabilidades |

Total automatizado: **87/87 testes + Restart Smoke aprovados**.

---

## 6. Limites Honestos e Questões Abertas para Homologação

1. **Pagamentos sem `recipientPersonId` na tabela de beneficiários (`M29`):** em `E74-05`, pagamentos legados/livres com o mesmo nome (`Elisa Nunes`) sem `recipientPersonId` ficam em linhas distintas por `pay:<id>`, preservando `ADV08` (não mesclar homônimos por texto). Unificação automática depende do vínculo por `personId` no registro operacional.
2. **Tabela larga em mobile (`390 px`):** em `E74-07`, a página tem `0` overflow horizontal e a tabela usa rolagem horizontal interna (`.rep-table-wrap`); avaliar na homologação humana se um layout de cartão compacto móvel ajuda no uso em campo.
3. **Escala sintética ≠ certificação de carga:** o ensaio de `1.200` apresentações (`84,6 ms`) mede apenas o motor puro em memória sobre `src/domain/reports.ts`, sem representar carga concorrente MariaDB/Hostinger.
4. **Propostas analíticas e pendências humanas:** fórmula final de conversão (`M14` / D07.5), limiar de recorrência/Top 3 (`M30`), `PDF` gerencial (fora de escopo; `CSV` seguro + PDF do Artista entregues), `R2.1`, `HO06`, revisão jurídica das minutas e homologação humana seguem pendentes.
5. **Encerrado antes da E7.5:** nenhuma integração externa, cron, backup/restore E7.5, merge, PR, deploy, Hostinger ou alteração em 1.0 foi executada.

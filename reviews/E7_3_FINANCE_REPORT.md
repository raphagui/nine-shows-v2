# Relatório Consolidado · V65 (Lote Executável B-fix + E7.3 Financeiro)

- **Data:** 18/12/2026 BRT · Checkpoint baseado em `V65` (`origin/docs/preproduction-foundation` @ `0f50e2058fc38b3d925b3def1e472e9f157ccd66`, somente leitura).
- **Ponto de partida:** `feature/e7-integrated` @ `3e6ac924aca5a744e6056b41b45c726dfec7972a` (`feature/e7-1-commercial-agenda` preservada intacta em `c1df002c788c71035c2aa8bffd99820c9ef286de`).
- **Commit Etapa 1 (Portão Corretivo B-fix `E72-R01` + `E72-R02`):** `7076c611e5dcf27b4e55dcf3f4fc1a7b3e2b6b36`.
- **Commit Etapa 2 (Lote C · E7.3 Financeiro — código, migration `0007` e testes):** `6c982c2c01acbb2d5f31333e26cd3a10868e6e70`.
- **Evidências e integridade:** [ROTEIRO.md](evidence/e7-3/ROTEIRO.md) · [SHA256SUMS](evidence/e7-3/SHA256SUMS).

---

## 1. Etapa 1 · Portão Corretivo B-fix (`E72-R01` + `E72-R02`) — APROVADO

Checkpoint publicado e validado integralmente em `7076c611e5dcf27b4e55dcf3f4fc1a7b3e2b6b36` antes do início da E7.3 ([bfix-gate.log](evidence/e7-3/bfix-gate.log)):

### 1.1 `E72-R01` — Isolamento de comprovantes de Produção por equipe proprietária (`PrivateDocument.ownerTeamId`)
- **Migration aditiva `202612180006_e7_2_bfix_document_owner_team`** (`SHA-256: 92de5facc0178b1de61cf8018df3ecf380b7029ed08db396011ba267a9b96df5`; `0001..0005` intocadas bit-a-bit): adiciona `PrivateDocument.ownerTeamId` (FK `ON DELETE RESTRICT ON UPDATE RESTRICT` + índice) e executa backfill estritamente conservador (documentos comerciais herdam `Deal.teamId`; `PRODUCTION_PROOF` herda `ProductionEntry.ownerTeamId` somente quando `COUNT(DISTINCT ownerTeamId) = 1`, mantendo órfãos e ambíguos em `NULL`).
- **Autorização fechada de ponta a ponta:** upload (`app/api/foundation/documents/route.ts`), emissão de contrato (`src/server/contracts.ts`), vínculo e leitura de metadados (`src/server/production.ts`) e download (`authorizeDocumentDownload` em `src/server/commercial.ts`) impõem `ownerTeamId` estrito; `ownerTeamId = NULL` é negado (`404`) a todos os não-ADMIN e reservado à reconciliação por `ADMIN Nine` transversal (`context = null`); troca de responsabilidade do Show preserva continuidade histórica (`D03`/`G08`) da equipe proprietária sem vazar para a nova equipe.
- **Correção complementar capturada no ensaio de duas equipes:** corrigida a condição de `needsNineAck` em `src/server/production.ts` para não exigir aceite Nine quando a própria equipe externa opera seu Show externo (`financeMode === 'EXTERNAL' && financeTeamId === operatingTeamId`).

### 1.2 `E72-R02` — Autoridade server-side sobre `funding` e `costCategory`
- Em `src/server/production.ts`, chamadas com `area: 'producao'` rejeitam explicitamente com `403` qualquer tentativa de gravar ou alterar `funding` (`NINE_PAID`, `OTHER_PAID`, `REFUND`) ou `costCategory` (`OWN`, `LOGISTICS`) na criação ou edição, preservando a classificação histórica em edições neutras.
- Chamadas com `area: 'financeiro'` bloqueiam `NINE_PAID`/`OTHER_PAID` com `409` quando já existem pagamentos ativos, exigem justificativa (`note`, `422`) na transição e registram trilha `before`/`after` em auditoria.
- Custos pagos à própria Nine (`payeeIsNineOrg`) nascem com `funding = 'DUE'` (nunca pré-quitados artificialmente pela Produção).

### 1.3 Portão de Validação B-fix (`bfix-gate.log`)
- `db:verify-ddl` x2 + upgrade `0001..0005` + sentinelas → `0006` (contrato → Equipe A, comprovante unívoco → Equipe A, órfão → `NULL`, ambíguo 2 equipes → `NULL`): **PASS**.
- `db:migrate`, `db:status`, `db:diff` (`No difference detected.`), `db:seed` x2, `lint`, `typecheck`, `30/30` unitários, `build`, `33/33` web/browser (`16` E7.0/E7.1 + `9` E7.2/B-fix + `6` Browser E7.0/E7.1 + `2` Browser E7.2 + Restart Smoke) e `npm audit --omit=dev` (0 vulnerabilidades): **63/63 + Restart Smoke PASS**.

---

## 2. Etapa 2 · Lote C (`E7.3 Financeiro`) — Arquitetura e Entregas (`6c982c2c`)

### 2.1 Schema Aditivo e Migration `202612180007_e7_3_financeiro`
- **Migrations `0001..0006` preservadas bit-a-bit** (`git diff 7076c61..6c982c2` vazio em `0001..0006`).
- **Migration `0007`** (`SHA-256: e2787db29ff85c7c6eeee3f7f4410fd002d36fe9d4196a19d3eeb31ed3cf5bed`, DDL em PascalCase compatível com MariaDB Linux case-sensitive):
  - Estende `DocumentKind` com `ARTIST_STATEMENT_PDF` (+ `CHECK` exigindo `showId IS NOT NULL`).
  - Adiciona 11 tabelas estritamente aditivas: `ArtistCareerRule`, `DealShowPriceAttribution`, `DealReceipt`, `DealReceiptAttribution`, `DealTeamTransfer`, `SignalConferenceEvent`, `ShowEconomicTerms`, `ShowObligationPayment`, `ShowTeamFeeRule`, `ShowTeamFeeEntry`, `ShowFinancialClosure`.
  - Adiciona 9 restrições `CHECK` SQL validadas com `errno 4025` no MariaDB 12.3.4 (`e73-ddl-and-upgrade.log`).

### 2.2 Domínio Puro em Centavos e Política (`src/domain/finance.ts`, `src/domain/policy.ts`, `src/domain/input.ts`)
- **Aritmética exata `BigInt`:** valores monetários em centavos e percentuais em escala `RATE_SCALE = 1_000_000n` (`1% = 10_000n`), sem ponto flutuante.
- **Divisão da carreira (`S50`):** `exactShares` pelo método do maior resto com desempate determinístico por `personId` (estável a qualquer permutação de entrada) e proteção `RF-04` (nunca gera repasse negativo).
- **Regra de carreira versionada (`S45`):** `resolveActiveCareerRule` seleciona a regra vigente na data da venda sem efeito retroativo sobre Shows anteriores; sem inventar percentuais universais de Fee ou Comissão no seed.
- **Composição de preço e proteção da logística (`D04`, `S41–S44`):** cachê base e verba logística separados; déficit logístico deduzido uma única vez da carreira preservando a base de Fee/Comissão; sobra logística fica integralmente na carreira; `GLOBAL` sem definição explícita nunca presume cachê.
- **Recebimentos, sinais e parcelas (`PF-C07`, `D05.2`, `ADV17`):** conferência de sinal (`CONFIRMED`/`MISSING`) cria fato de caixa canônico sem duplicação, abate parcelas elegíveis e absorve excedentes sem perder cotação exata da parcela seguinte; devoluções (`REFUND`) e multas (`FINE_RECEIVED`/`FINE_PAID`) em cancelamentos ajustam base e zeram comissão em devolução integral.
- **Custos ordinários sem classificação obrigatória (`PF-H12`):** custos da Produção (`UNCLASSIFIED` ou `OWN`) entram diretamente no resultado sem travar por classificação manual; fonte única (`ProductionEntry`) sem duplicação.
- **Acerto de Fee próprio (`PF-C05`):** quando titular do caixa e credor do Fee coincidem (Nine Shows), quitação ocorre como `OWN_FEE_SETTLEMENT` (acertado sem inventar transferência bancária para si mesma).
- **Taxa Nine Shows (`UX-03B T03`, `D05.5`):** isenta (`EXEMPT`) por padrão em Shows externos sem dívida artificial `R$ 0`; modalidade `FIXED` ou `PERCENT` sempre sobre o cachê original (nunca logística); equipe externa nunca pode se auto-isentar (`403`); autonomia externa preservada mesmo com taxa em conferência.
- **Resultado negativo legítimo (`RF-04`, `V55`):** fechamento permitido sem criar conta-corrente nem lembrete de déficit de shows anteriores.

### 2.3 Serviços Transacionais, PDF Privado do Artista e Achado `ADV10` Resolvido
- **`src/server/finance.ts` + `src/server/commands.ts` + `app/api/foundation/[[...path]]/route.ts`:** 19 comandos transacionais (`withAuthority`, idempotência via `requestId`, concorrência otimista `409`), leitura canônica de lista/detalhe/Taxas de equipes/demonstrativos do Artista/comissões próprias (`G08`) e histórico de regras de carreira.
- **Bloqueio pós-fechamento e `COM-FIN-01`:** Show fechado rejeita mutações financeiras e de produção com `409` até revisão explícita; alterações comerciais materiais (`deal.pricing.update`, `deal.pacts.update`, `deal.client.replace`, `show.phase.set`) abrem automaticamente revisão contextual (`reviewOpen = true`) preservando `v1` e seu PDF imutáveis até novo fechamento (`v2`).
- **PDF Privado do Artista (`src/server/artist-pdf.ts`):** gerador PDF 1.4 determinístico sem dependências externas (padrão WinAnsi pt-BR da E5), emitido apenas no fechamento individual do Show, contendo estritamente os dados do próprio Show do Artista e **zero chaves Pix de terceiros**; autorização restrita em `authorizeDocumentDownload` (Artista baixa apenas o seu; outro artista, vendedor e produtor recebem `404`).
- **Correção de isolamento multi-equipe capturada no ensaio `ADV10` (`src/server/production.ts`):** `resolveOperatingTeamId` foi fortalecido para que `ADMIN Nine` em contexto institucional (`session.teamId === null`) opere sempre no livro da Nine (`organization.name === 'Nine'`), nunca gravando despesas pontuais (`nineCost: true`), comprovantes ou fechamentos no `ownerTeamId` de uma equipe externa.

### 2.4 Interface Web (`UX-01-A`, `UX-03B R1` e Acesso Privado)
- **Mesa `/financeiro` (`src/ui/finance-list.tsx`):** faixa de 4 métricas (`Valor contratado`, `Recebido`, `Falta receber`, `Falta pagar` com realce suave verde), abas acessíveis (`Shows` | `Taxas de equipes` com indicador inferior de contraste), busca/filtro por situação, linhas clicáveis e tabela responsiva com container query (`@container`) na aba `Taxas de equipes`.
- **Ficha `/financeiro/[showId]` (`src/ui/finance-detail.tsx`):** conferência de sinais, parcelas com baixa direta (`PF-C07`), recebimentos/estornos/atribuições de pacote, repasses reais entre equipes, custos canônicos da Produção com Pix copiável e alerta de divergência (`PF-C01`), condições econômicas, acerto de Fee próprio (`PF-C05`), baixas de obrigações, painel de pendências de fechamento e versões fechadas (`v1`/`v2`) com download do PDF privado do Artista. Modais construídos com `<dialog>` nativo (`closedby="none"` e contenção de rolagem).
- **Home & Pessoas (`src/ui/home.tsx`, `src/ui/people-page.tsx`, `src/ui/career-rule-panel.tsx`):** atalho e resumo Financeiro, seção `Meus demonstrativos fechados` na Home do Artista, histórico `Suas comissões preservadas (G08)` para vendedor revogado com conta ativa e gestão versionada de regras de carreira em `/artistas` para `ADMIN Nine` / `Financeiro Nine`.

---

## 3. Matriz de Transferência E5 (`a0988a7476b79258f860e2dbfc9d9d91e385c158`) → E7.3

| Origem E5 / Referência | Regra / Cenário | Estado na E7.3 | Implementação e Cobertura de Teste |
| --- | --- | --- | --- |
| `D04` · `S41–S44` (`finance.mjs`, `commercial-finance.test.mjs`) | `10k = 7k cachê + 3k logística`, déficit logístico `3,5k (-500)` deduzido 1x protegendo base `7k`; sobra fica na carreira; `GLOBAL` sem presumir cachê | **Transferido** | `computeShowFinancePosition` (`src/domain/finance.ts`), `saveShowEconomicTerms` (`src/server/finance.ts`); `tests/finance.test.ts`, `tests/e73-http.test.mjs` |
| `PF-H12` (`pf-finance-flow.test.mjs`) | `1.500` cachê, custos `603,26` sem classificação obrigatória, Fee `75` + Com `75` → carreira `746,74` (`373,37 × 2`) | **Transferido** | `computeShowFinancePosition`, `src/server/finance.ts`; `tests/finance.test.ts`, `tests/e73-http.test.mjs` |
| `S50` (`finance.mjs`) | `exactShares` maior resto em centavos, estabilidade por permutação (`1 centavo`), `RF-04` sem repasse negativo | **Transferido** | `exactShares` (`src/domain/finance.ts`); `tests/finance.test.ts` |
| `S45` (`finance.mjs`) | Regra de carreira versionada por data de vigência sem retroatividade e sem inventar % universal | **Transferido** | `resolveActiveCareerRule`, `saveArtistCareerRule`, `scripts/seed.ts`; `tests/e73-http.test.mjs` |
| `PF-C07` / `D05.2` (`receipts.mjs`, `signals.mjs`, `pf-finance-flow.test.mjs`) | Sinal conferido vira caixa sem duplicar, abate parcela elegível e absorve excedente preservando cotação exata da parcela seguinte | **Transferido** | `computeDealReceiptAccount`, `reviewSignalConference`, `markInstallmentReceived`; `tests/finance.test.ts`, `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` |
| `PF-C05` (`pf-finance-flow.test.mjs`) | Fee próprio (Nine para Nine) quitado via `OWN_FEE_SETTLEMENT` (`Acertado`) sem transferência bancária fictícia | **Transferido** | `recordObligationPayment`, `markObligationPaid`; `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` (`E73-04`) |
| `PF-C04a` (`pf-finance-flow.test.mjs`) | Origem desconhecida (`UNKNOWN`) bloqueia fechamento com pendência explícita até correção para caixa real | **Transferido** | `computeShowFinancePosition`, `saveDealReceipt`; `tests/e73-http.test.mjs` |
| `PF-C01` / `G07` (`pf-team-settlement.test.mjs`) | Pix copiável, snapshot de pagamento, bloqueio em divergência até escolha explícita | **Preservado e integrado** | `src/server/production.ts`, `src/ui/finance-detail.tsx`; `tests/e72-http.test.mjs`, `tests/e73-browser.test.mjs` |
| `D05.3` / `ADV01` / `ADV10` (`adversarial-finance.test.mjs`) | Pacote multiartista misto, atribuição explícita de preços/recebimentos, repasse real entre equipes sem duplicar caixa, fechamento individual sem fechar irmão, isolamento de despesas Nine (`ADV10`) e recebimentos (`ADV01`) | **Transferido e fortalecido** | `saveDealPriceAttribution`, `saveReceiptAttribution`, `saveDealTeamTransfer`, `resolveOperatingTeamId`; `tests/e73-http.test.mjs` |
| `UX-03B T03` / `D05.5` (`team-fee.test.mjs`) | Taxa Nine Shows isenta por padrão sem dívida `R$ 0`, `%` sobre cachê original (nunca logística), bloqueio auto-isenção externa `403`, aba `Taxas de equipes`, `NOT_LOCATED` e autonomia do fechamento externo | **Transferido** | `computeTeamFeeSummary`, `saveTeamFeeRule`, `saveTeamFeeEntry`, `reviewTeamFeeEntry`, `src/ui/finance-list.tsx`; `tests/finance.test.ts`, `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` (`E73-02`) |
| `COM-FIN-01` (`commercial-finance.test.mjs`) | Bloqueio `409` pós-fechamento; alteração comercial material abre revisão contextual preservando `v1` e PDF `v1` imutáveis até `v2` | **Transferido** | `flagCommercialImpactOnClosures`, `assertShowFinanceNotClosed`, `closeShowFinance`, `openClosureReview`; `tests/e73-http.test.mjs` |
| `ADV17` (`adversarial-finance.test.mjs`) | Cancelamento com devolução integral zera comissão; multa recebida/paga contabilizada sem distorcer base | **Transferido** | `computeDealReceiptAccount`, `computeShowFinancePosition`; `tests/finance.test.ts`, `tests/e73-http.test.mjs` |
| `RF-04` / `V55` (`finance.mjs`) | Resultado negativo legítimo fecha com repasses zerados e **sem** conta-corrente automática nem lembrete de shows anteriores | **Transferido** | `computeShowFinancePosition`, `closeShowFinance`; `tests/finance.test.ts`, `tests/e73-http.test.mjs` |
| `G08` (`policy.mjs`, `finance.mjs`) | Vendedor com vínculo revogado e conta ativa preserva consulta às próprias comissões e pagamentos sem acessar Financeiro da equipe | **Transferido** | `getOwnCommissionHistory` (`src/server/finance.ts`), `src/ui/home.tsx`; `tests/e73-http.test.mjs` |
| `D05.5` (`artist-pdf.mjs`) | PDF 1.4 determinístico WinAnsi pt-BR do demonstrativo privado do Artista, apenas em Show fechado, zero Pix de terceiros, persistente após reinício | **Transferido** | `src/server/artist-pdf.ts`, `authorizeDocumentDownload`, `src/ui/home.tsx`; `tests/finance.test.ts`, `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` (`E73-05`), `scripts/test-web.mjs` |
| `UX-01-A` (`ux-01-a-finance.html`) | Mesa Financeiro com 4 métricas (destaque verde suave no 4º bloco, grade 2×2 em 390px), lista limpa clicável, visão limpa do Artista | **Transferido e auditado visualmente** | `src/ui/finance-list.tsx`, `src/ui/finance-detail.tsx`, `app/styles.css`; capturas `E73-01..07` vs `ref-ux01a-1440/390` |
| Relatórios gerenciais e exportações consolidadas | Consolidação multi-período e visão de Relatórios | **Fora deste lote (Lote D)** | Intencionalmente não iniciado conforme `V65` |

---

## 4. Resultado Consolidado da Regressão Final (`e73-regressao.log` + `e73-ddl-and-upgrade.log`)

| Verificação | Resultado |
| --- | --- |
| `db:verify-ddl` (x2 em banco limpo, `0001..0007`, checksums `0001..0006` intocados) | **PASS** (`EXIT=0`) |
| Upgrade `0001..0006` + sentinelas → `0007` + 4× rejeição `CHECK errno 4025` | **PASS** (`EXIT=0`) |
| `db:migrate` (`0001..0007`), `db:status` (`up to date`), `db:diff` (`No difference detected.`), `db:seed` (x2) | **PASS** |
| `npm run lint` (`eslint .`) & `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 erros, 0 alertas) |
| `npm run test:unit` (`policy`, `commercial`, `production`, `contracts`, `finance`) | **37/37 PASS** |
| `npm run build` (`prisma generate` + `next build`) | **PASS** |
| `tests/foundation.test.mjs` (E7.0 + E7.1 + R01b HTTP) | **16/16 PASS** |
| `tests/e72-http.test.mjs` (E7.2 Produção + Contratos R4 + B-fix `E72-R01`/`E72-R02` HTTP) | **9/9 PASS** |
| `tests/e73-http.test.mjs` (E7.3 Financeiro, D04, PF, ADV01/10/17, UX-03B T03, COM-FIN-01, RF-04, G08, PDF Artista) | **5/5 PASS** |
| `tests/browser.test.mjs` (E7.0 + H01 + E7.1 Playwright + Axe WCAG 2.1 AA) | **6/6 PASS** |
| `tests/e72-browser.test.mjs` (E7.2 Produção + Contratos R4 Playwright + Axe WCAG 2.1 AA) | **2/2 PASS** |
| `tests/e73-browser.test.mjs` (E7.3 Financeiro + Taxas + Fechamento v1 + PDF Artista + Axe 0 + 1440/1024/390/320) | **1/1 PASS** |
| Restart Smoke (sessão opaca + cadastros + Produção + Financeiro + `PRODUCTION_PROOF` + `CONTRACT_DRAFT_PDF` + `ARTIST_STATEMENT_PDF` após reinício real) | **PASS** |
| `npm audit --omit=dev` | **0 vulnerabilidades** |

**Total geral automatizado:** **76/76 testes aprovados + Restart Smoke aprovado (0 falhas, 0 violações Axe, 0 overflow horizontal em 1440/1024/390/320px).**

---

## 5. Auditoria Visual (`E73-01..07` vs `UX-01-A`)

Todas as 7 capturas foram inspecionadas diretamente contra `ref-ux01a-1440.png` e `ref-ux01a-390.png`:
- **Polimentos aplicados durante a auditoria visual (`app/styles.css`):** quebra vertical limpa entre título e metadados nos cards de sinal, parcela, movimento e demonstrativos do Artista; ajuste de largura do seletor de categoria ao lado do botão `Pagar`; e faixa de 4 métricas em grade 2×2 no mobile `390px` (empilhando em 1 coluna apenas em `≤ 350px`), alinhando `E73-06` ao ritmo visual de `ref-ux01a-390.png`.
- **Resultado pós-polimento:** hierarquia tipográfica, destaque verde suave no 4º indicador (`Falta pagar`), legibilidade em mobile 390px/320px e isolamento visual do perfil Artista conferidos sem recortes ou sobreposições.

---

## 6. Dúvidas Materiais Agrupadas para Produto (Não Bloqueantes para E7.3)

1. **Cobertura formal de déficit (`RF-04` / V55):** mantendo a regra vigente (fechamento negativo legítimo com carreira `R$ 0,00`, sem conta-corrente nem lembrete de shows anteriores), confirmar se em etapas futuras (ex.: Lote D Relatórios) bastará listar o prejuízo no consolidado ou se o Financeiro precisará de um registro avulso de aporte/cobertura fora do fechamento individual.
2. **Aplicação de regra padrão de Taxa Nine Shows (`UX-03B T03`):** quando uma regra de carreira (`ArtistCareerRule`) tiver `defaultExternalFeeMode` configurado diferente de `EXEMPT`, confirmar se novos Shows externos devem herdar essa taxa automaticamente (comportamento atual) ou iniciar isentos exibindo apenas sugestão para aceite explícito do Financeiro Nine.
3. **Granularidade de `COM-FIN-01`:** atualmente alterações em preço, parcelas, pactos, contratante e fase/cancelamento abrem revisão contextual em Shows já fechados. Confirmar se edições puramente descritivas (como contato/endereço de local ou título) devem continuar sem abrir revisão financeira.

---

## 7. Limites e Fronteiras Respeitadas

1. **Validação técnica ≠ homologação humana:** os 76 testes, o Restart Smoke e a inspeção das 7 capturas comprovam qualidade técnica, segurança de escopo e acessibilidade automatizada em ambiente sintético; **homologação humana por papel/tarefa continua pendente**.
2. **Lote D (Relatórios) não iniciado:** missão encerrada exatamente ao fim da E7.3 Financeiro, conforme autorização `V65`.
3. **Fronteiras preservadas integralmente:** nenhum commit em `main`, `docs/preproduction-foundation` ou `feature/e7-1-commercial-agenda` (`c1df002`); migrations `0001..0006` intocadas; sem PR, merge, deploy, SSH, Hostinger, banco V38/produção, integrações externas ou alterações na versão 1.0 (`raphagui/nine-music-shows`).

# Relatório Consolidado · Lote Autorizado A+B (Gate A R01b + E7.2 Produção e Contratos R4)

- **Data:** 18/12/2026 BRT · Checkpoint baseado em `V64` (`origin/docs/preproduction-foundation` @ `0c2a053`, somente leitura).
- **Gate A (R01b):** validado e **APROVADO** em `feature/e7-1-commercial-agenda` @ `c1df002c788c71035c2aa8bffd99820c9ef286de` (branch mantida intacta como checkpoint).
- **Lote B (E7.2 Produção + Contratos R4):** implementado na branch cumulativa `feature/e7-integrated` (ramificada diretamente de `c1df002c788c71035c2aa8bffd99820c9ef286de`), preservando `0001..0004`, E7.0, `H01` e E7.1 sem alterações destrutivas.
- **Evidências e hashes:** [ROTEIRO.md](evidence/e7-2/ROTEIRO.md) · [SHA256SUMS](evidence/e7-2/SHA256SUMS).

---

## 1. Resumo Executivo · Gate A (`feature/e7-1-commercial-agenda` @ `c1df002`)

Executado em Node.js `v24.22.3` LTS + MariaDB `12.3.4` descartável sintético em banco limpo (`gate-a-c1df002.log`):
- `db:migrate` (`0001..0004` intactas), `db:status` (`up to date`), `db:diff` (`No difference detected`), `db:seed` x2 idempotente: **PASS**.
- `lint` (`eslint .`), `typecheck` (`tsc --noEmit`), `build` (`next build`): **PASS**.
- `test:unit`: **19/19 PASS** (incluindo `E71-R01b` classificação mista e volume confirmado ativo).
- `test:web`: **16/16 HTTP PASS** + **6/6 Playwright/Axe PASS** + **Restart Smoke PASS** (total **41/41** testes, 0 falhas).
- `npm audit`: **0 vulnerabilidades**.

---

## 2. Arquitetura e Entregas do Lote B (`feature/e7-integrated`)

### 2.1 Schema Aditivo e Migration `202612180005_e7_2_production_contracts`
- Migrations `0001..0004` preservadas bit-a-bit (`git diff c1df002..HEAD -- prisma/migrations/202612170001_* ... 202612170004_*` vazio).
- Adições em `Person` (`ownerTeamId`, `paymentDestination`, `paymentDestinationType`, `paymentRevision`, `paymentUpdatedAt`, `paymentUpdatedByAccountId`), `Show` (`productionMode`, `productionTeamId`, `productionResponsiblePersonId`, `financeMode`, `financeTeamId`), `PrivateDocument` (`showId`, novos `DocumentKind` `PRODUCTION_PROOF` e `CONTRACT_DRAFT_PDF`).
- Novos modelos: `ProductionEntry`, `ProductionEntryRevision`, `ProductionDelivery`, `ProductionResource`, `ProductionPayment`, `ProductionHistoryEvent`, `ContractTemplate`, `ContractTemplateVersion`, `DealContractDraft`, `ContractDocumentVersion`.
- 6 novas restrições `CHECK` SQL validadas com `errno 4025` em `scripts/verify-ddl.mjs` (`db:verify-ddl` x2 idempotente + upgrade `0001..0004` + sentinelas → `0005` + `db:diff` = `No difference detected`, comprovado em `e72-ddl-and-upgrade.log`).
- DDL em PascalCase (`ALTER TABLE \`Person\``, `\`PrivateDocument\``, `\`Show\``), UTF-8 sem BOM e LF, compatível com Linux/MariaDB 12.3.4 case-sensitive.

### 2.2 E7.2 Produção (`UX-02B R2`, `UX-02B R2.1`, `UX-03B R1`, `D06.1–5`, `PF/TPF01–04`)
- **Domínio puro e política:** `src/domain/policy.ts` (`production.read`, `production.assign`, `production.operate`, `finance.handoff`, visão restrita `isArtistOnlyProductionView`) e `src/domain/production.ts` (busca `R2 B-H06`, total único sem dupla contagem, snapshot de destino `PF-C01`/`G07`, baixa direta bloqueada em divergência, conferência pré-entrega `R2.1 B-H09`).
- **Serviço servidor transacional (`withAuthority`):** `src/server/production.ts` + rotas `/api/foundation/production`, `/api/foundation/production/[showId]`, upload privado `PRODUCTION_PROOF` em `/api/foundation/documents` e autorização de download em `authorizeDocumentDownload` (bloqueia Artista, vendedor sem Produção e equipe alheia com `404`).
- **Telas reais (`src/ui/production-*.tsx`):**
  - Lista `/producao` fiel à `UX-02B R2`: 3 métricas (`Shows no seu escopo`, `Em produção`, `Entregues`), filtros horizontais (busca, artista, situação), linhas clicáveis com data/`D+1`, responsável, custo conhecido e situação.
  - Ficha `/producao/[showId]` fiel à `UX-02B R2`: 3 métricas (`Equipe`, `Despesas`, `Custo conhecido`), coluna principal (Equipe, Despesas, Prestação de Produção) e lateral fixa (Dados da apresentação herdados do Comercial, Responsabilidade com modal para Gestão/ADMIN, Histórico ordenado por timestamp real).
  - Modais nativos `<dialog>` (`ModalDialog`) com proteção de alterações: profissional com busca atômica sem órfãos e homônimos (`R2 B-H06`), despesa com comprovante privado visível (`R2 B-H04`, sem dropdowns financeiros na Produção), reaproveitamento parcial de equipe anterior (`S58` + `R2.1 B-H08`), entrega idempotente com conferência informativa não bloqueante (`R2.1 B-H09`) e visualização do retrato original entregue.
  - **Passagem ao Financeiro (preparação Lote C):** alternância `Produção` / `Passagem ao Financeiro` para `FINANCE`/`ADMIN Nine`, Pix copiável com feedback honesto, exibição simultânea de divergência (`Dados informados no lançamento` vs `Cadastro atual`, `PF-C01`), complementos pós-entrega sem reabrir a entrega original, pagamentos contextuais/parciais/correção/desfazimento e recursos disponibilizados (`S59`) separados do custo efetivo. Sem fechamento financeiro completo, Fee ou apuração de carreira neste lote.
  - **Visão restrita do Artista:** exibe apenas equipe confirmada e dados do evento (zero despesas, zero valores, zero Pix, zero comprovantes, zero histórico).
  - **Atalhos contextuais:** entrada em `/producao/[showId]` a partir de shows confirmados na Agenda (`S67`) e na Ficha Comercial quando autorizado.

> **Sinalização explícita (`UX-02B R2.1`):** os micro-refinamentos de `R2.1` incorporados (`B-H07` ordenação real de histórico por timestamp, `B-H08` mensagem amigável quando toda a equipe anterior já está presente e `B-H09` conferência informativa pré-entrega sem bloqueio) seguem **não homologados por humano** e permanecem reversíveis conforme `E7_INTEGRATED_MISSION.md`.

### 2.3 E7.2 Contratos R4 (`D01-CON-01` V54–V59)
- **Domínio e PDF 1.4 determinístico sem dependências externas:** `src/domain/contracts.ts` (6 modelos contextuais, 9 tópicos semânticos `OBJECT..RIDER`, biblioteca de 21 cláusulas, ordenação semântica, Anexo A Rider após assinaturas) e `src/server/contract-pdf.ts` (padrão WinAnsi pt-BR da E5 `artist-pdf.mjs`, `npm audit` = 0 vulnerabilidades, marca d'água obrigatória `MINUTA SINTÉTICA DE ENSAIO · SEM VALIDADE CONTRATUAL · REVISÃO JURÍDICA PENDENTE`, determinístico bit-a-bit).
- **Serviço servidor transacional (`src/server/contracts.ts`):**
  - Rascunho editável por acordo (`/comercial/[dealId]/contrato`) integrado à Ficha Comercial (`Gerar contrato` / `Continuar contrato`).
  - Fingerprint comercial (`SHA-256`) detectando alterações comerciais (`draft.stale` bloqueia emissão com `409` até sincronizar; versões anteriores marcadas com `Dados anteriores`).
  - Versões emitidas imutáveis (`v1`, `v2`, ...) deduplicadas por `contentHash` / `requestId`, gravadas como `PrivateDocument` (`CONTRACT_DRAFT_PDF`) fora de `public/`, com envio manual opcional.
  - **Invariante inviolável:** gerar rascunho, emitir PDF ou registrar envio manual **NUNCA** confirma um Show nem cria `CommercialEvidence`.
  - **Biblioteca de modelos exclusiva de `ADMIN Nine` (`/modelos-contrato`):** criar, editar (gera nova versão imutável `vN+1` sem afetar rascunhos/PDFs antigos), duplicar, arquivar/reativar e diálogo curto R4 `Salvar como novo modelo` (copiando apenas cláusulas, nunca dados estruturados do cliente/show/valores). Perfis não-ADMIN recebem `403` na API e não veem os controles na UI.
  - **Proteção R03 em pacote misto:** acesso ao editor, comandos e download do PDF de minuta exige escopo integral do acordo (ou `ADMIN Nine`), bloqueando escopo parcial com `404`/`403`.

---

## 3. Matriz de Transferência E5 (`a0988a7476b79258f860e2dbfc9d9d91e385c158`)

| Origem E5 / Referência | Escopo / Regra | Estado na E7.2 | Onde está implementado e testado |
| --- | --- | --- | --- |
| `S67/S96` (`production.test.mjs`) | Sinal e contrato liberam mesmo Show ID para Produção; edições comerciais refletem sem apagar lançamentos | **Transferido** | `src/server/production.ts`, `src/ui/agenda-workspace.tsx`, `src/ui/deal-detail.tsx`; `tests/e72-http.test.mjs` |
| `S56/S57` (`production.test.mjs`) | Equipe 1.050 + despesas 150 = 1.200, comprovante opcional, entrega idempotente e bloqueio pós-entrega | **Transferido** | `src/domain/production.ts`, `src/server/production.ts`, `app/api/foundation/documents/route.ts`; `tests/production.test.ts`, `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs` |
| `S58` (`production.test.mjs`) | Reaproveitamento parcial de equipe anterior, valores nulos por padrão, `copyAmounts` preserva `0`, origem intacta | **Transferido** | `importProductionTeam` (`src/server/production.ts`), modal R2.1 (`src/ui/production-detail.tsx`); `tests/e72-http.test.mjs` |
| `S59` (`production.test.mjs`) | Custo 2.380 / saldo 380, Nine não paga a si mesma (`alreadyPaid`), recurso disponibilizado (100) fora do custo efetivo | **Transferido** | `computeProductionTotals`, `recordProductionResource`, `recordProductionPayment`; `tests/production.test.ts`, `tests/e72-http.test.mjs` |
| `S35/S53/S46/B3/B8` (`production.test.mjs`) | Entrega imutável (2.000/2.380), complemento pós-entrega no Financeiro, pagamento parcial, desfazimento de erro, preservação de divergência, bloqueio de edição/exclusão após pagamento | **Transferido** | `src/server/production.ts`; `tests/e72-http.test.mjs` |
| `PF-C01 / G07` (`pf-team-settlement.test.mjs`) | Alteração de Pix no cadastro de Pessoa preserva histórico/snapshot, detecta divergência, bloqueia baixa direta e exige escolha explícita + `destinationVersion` | **Transferido** | `resolveEntryPaymentDetails`, `directPaymentQuoteForEntry`, `savePersonDestination`, `recordProductionPayment`; `tests/production.test.ts`, `tests/e72-http.test.mjs` |
| `A2/A4` (`production.test.mjs`) | Cadastro contextual atômico (erro de validação gera 0 registros órfãos), homônimos sem mescla, isolamento multi-equipe (`ownerTeamId`) | **Transferido e fortalecido** | `saveProductionEntry`, `loadAuthorizedPeopleCatalog`; `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs` |
| `S32/S33/S70/B10` (`production.test.mjs`) | Política papel+artista+ação, produtor atribuído, gestor local/externo sem transferência cross-org, modo externo/none sem entrega artificial + aceite `nineCost`, show cancelado bloqueia custos, visão restrita do Artista | **Transferido** | `src/domain/policy.ts`, `src/server/production.ts`; `tests/policy.test.ts`, `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs` |
| `S47/D06.5` (custo comum legado) | Sem criação de novas alocações/divisões comuns no fluxo de Produção | **Adaptado** | Fluxo bloqueia novas alocações comuns; preservação de dados legados será conectada à etapa de importação/fechamento no Lote C |
| `UX-02B R2 / R2.1` (`b09f8603` / `20ce1ee8`) | Lista/Ficha 2 colunas, busca `B-H06`, comprovante visível `B-H04`, histórico `B-H07`, importação `B-H08`, revisão pré-entrega `B-H09` | **Transferido (`R2.1` sinalizado não homologado)** | `src/ui/production-*.tsx`; `tests/e72-browser.test.mjs` + capturas `E72-01..06` |
| `Contratos R4` (`59b247b0` · `D01-CON-01` V54–59) | 6 modelos, 9 tópicos colapsáveis, 21 cláusulas, Anexo A Rider, PDF privado determinístico com marca d'água, stale `409`, ADMIN-only biblioteca/salvar-modelo, R03, sem confirmação automática | **Transferido (novo no 2.0)** | `src/domain/contracts.ts`, `src/server/contracts.ts`, `src/server/contract-pdf.ts`, `src/ui/contract-*.tsx`; `tests/contracts.test.ts`, `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs` + capturas `E72-07..11` |
| `artist-pdf.mjs` (padrão PDF 1.4 WinAnsi) | Geração PDF 1.4 determinística zero-dependência com acentuação pt-BR | **Adaptado para Contratos R4** | `src/server/contract-pdf.ts`; `tests/contracts.test.ts` (PDF do demonstrativo financeiro do artista fica para o Lote C) |
| Recebimentos, conciliação de sinal, Fee Nine, comissão, apuração de carreira, fechamento v1/v2, demonstrativo do artista, caixa (`receipts.mjs`, `signals.mjs`, `finance.mjs`) | Escopo completo do Financeiro | **Pendente para Lote C (Financeiro)** | Preparação de handoff/Pix/divergência/recursos concluída na E7.2; fechamento completo intencionalmente adiado conforme `E7_INTEGRATED_MISSION.md` |

---

## 4. Resultado Consolidado da Regressão Final (`e72-regressao.log`)

| Verificação | Resultado |
| --- | --- |
| `db:verify-ddl` (x2 idempotente, `0001..0005` + 6 novos `CHECK`s) | **PASS** (`EXIT=0`) |
| Upgrade `0001..0004` + sentinelas → `0005` (`e72-ddl-and-upgrade.log`) | **PASS** (`EXIT=0`, sentinelas preservadas) |
| `db:migrate` (`0001..0005`), `db:status`, `db:diff`, `db:seed` (x2) | **PASS** (`No difference detected`) |
| `npm run lint` (`eslint .`) & `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 erros, 0 alertas) |
| `npm run test:unit` | **30/30 PASS** (`policy`, `commercial`, `production`, `contracts` + PDF 1.4) |
| `npm run build` (`generate` + `next build`) | **PASS** |
| `tests/http.test.mjs` (E7.0 + E7.1 + R01b) | **16/16 PASS** |
| `tests/e72-http.test.mjs` (Produção + Financeiro Handoff + Contratos R4 + R03) | **7/7 PASS** |
| `tests/browser.test.mjs` (E7.0 + H01 + E7.1 Playwright + Axe WCAG 2.1 AA) | **6/6 PASS** |
| `tests/e72-browser.test.mjs` (Produção + Handoff + Artista + Contratos R4 + Biblioteca ADMIN; 1440/1024/390/320; 0 overflow; 0 violações Axe) | **2/2 PASS** |
| Restart Smoke (sessão opaca + cadastros + Produção + download privado `PRODUCTION_PROOF` + download privado `CONTRACT_DRAFT_PDF` após reinício real do Next.js) | **PASS** |
| `npm audit` | **0 vulnerabilidades** |

**Total geral automatizado:** **61/61 testes aprovados + Restart Smoke aprovado (0 falhas).**

---

## 5. Limites, Pendências e Escopo Não Tocado

1. **Validação técnica ≠ homologação humana:** esta execução comprova integridade técnica, segurança de escopo, persistência MariaDB/armazenamento privado e acessibilidade automatizada em ambiente sintético local; **homologação humana por papel/tarefa e revisão visual do usuário continuam pendentes**.
2. **Revisão jurídica dos textos contratuais:** todos os textos dos 6 modelos e 21 cláusulas de Contratos R4 são **minutas sintéticas de ensaio** marcadas com tarja explícita (`MINUTA SINTÉTICA DE ENSAIO · SEM VALIDADE CONTRATUAL · REVISÃO JURÍDICA PENDENTE`) e exigem validação jurídica brasileira antes de qualquer uso real.
3. **Micro-refinamentos `UX-02B R2.1`:** marcados como **não homologados** (revisão pré-entrega informativa, histórico por timestamp, estado vazio de reaproveitamento).
4. **Lote C (Financeiro completo) fora deste lote:** recebimentos de contratante, conferência de sinal, Fee Nine, comissões, apuração de carreira, fechamento v1/v2 e demonstrativo PDF do artista ficam para o próximo lote autorizado.
5. **Fronteiras respeitadas integralmente:** nenhum merge em `main`, nenhuma alteração em `docs/preproduction-foundation` nem em `feature/e7-1-commercial-agenda` (`c1df002`), nenhum PR/deploy/SSH/alteração na Hostinger, banco V38/produção ou versão 1.0 (`raphagui/nine-music-shows`).

# E5 · Relatório Consolidado da Missão Corretiva Pós-Auditoria Adversarial (Nine Shows 2.0)

**Data:** 15/12/2026 (BRT)  
**Repositório:** `raphagui/nine-shows-v2`  
**Branch de execução:** `prototype/e5-consolidation-integrity`  
**Base funcional exclusiva:** `6e1c04c268901919ec4568b4cf0abde3efc71c95` (`prototype/e5-consolidation-reports`)  
**Fundação documental de referência (somente leitura):** `docs/preproduction-foundation` @ `9f5a0d9783f85bfb1e73828e0d033371e54e7282`  
**Branch `main`:** `9b99f04eb30b12ae07ab43750d5ba652643a6a49` (preservada intacta; sem PR, merge, deploy ou release)  
**Missão governante:** `reviews/PROTOTYPE_E5_CONSOLIDATION_INTEGRITY_MISSION.md`  
**Pareceres auditados:** `reviews/PROTOTYPE_E5_CODEX_ADVERSARIAL_REPORT.md` (`ADV01`–`ADV17`) e `reviews/PROTOTYPE_E5_CONSOLIDATION_REVIEW.md` (`RP01`–`RP06`)

> **Declaração explícita de escopo e não homologação:**  
> Este relatório documenta exclusivamente o **fechamento técnico dos Checkpoints A–D no laboratório offline** da missão corretiva pós-auditoria. **NÃO declara homologação humana, segurança real de servidor/produção, promoção automática de baseline nem conclusão definitiva da E5.** O recorte `ADV17` / `S62` / `M19` permanece explicitamente classificado como **cobertura parcial** enquanto a política operacional de devolução, retenção e multa pós-cancelamento seguir aberta em `D05`.

---

## 1. Linha do tempo de commits, ancestralidade e integridade de fronteiras

| Checkpoint | Commit | Escopo entregue |
|---|---|---|
| **Base exclusiva** | `6e1c04c268901919ec4568b4cf0abde3efc71c95` | Consolidação E5 anterior (`prototype/e5-consolidation-reports`, preservada intacta) |
| **Checkpoint A** | `3bc5fcc878734afc616b7a0e6bdce8421cb00bc9` | Autorização por fato, escopo explícito/vazio (`[]`), granularidade de pacotes/depósitos em 5 níveis, identidade canônica de credor/recebedor e segregação de `nineCost` (`ADV01`, `ADV02`, `ADV03`, `ADV04`, `ADV05`, `ADV10`, `RP01`, `RP02`, `RP06`) + log pré-fix `log-repro-adv-before-fix.txt` |
| **Checkpoint B** | `e7d2ad66dd4d06b0581b2e487dab6bb74ed44cb7` | Fatos históricos financeiros imutáveis pós-cancelamento/transferência, snapshot congelado de fechamento v1 vs revisão aberta, consolidação de beneficiários por ID canônico e cobertura populacional (`ADV06`, `ADV07`, `ADV08`, `ADV09`, `RP03`, `RP04`) |
| **Checkpoint C** | `858fa8421096319de6c2d3358a6663223be55bc8` | Origem comercial canônica acompanhada em `addDeal`/`#novo` (ADMIN Nine), notificações de parcelas por ID em `accountReceipts`, ranking/M32 sincronizados aos filtros, séries temporais/previsão fiéis ao intervalo, motor único half-up `recomputeSpecFromEntries`, expiração determinística no boot, acabamento focal UX e fronteira parcial `ADV17` (`ADV11`–`ADV17`, `RP05`) |
| **Checkpoint D** | *(commit atual desta entrega; ver resumo final de publicação)* | Correção de regressões encontradas na regressão integral (`createClient` em `domain.mjs`, homônimos em `groupMetricSpec(..., 'beneficiary')` em `reports.mjs`, atualização justificada de asserção legada S27 em `pf-guards.browser.test.mjs`), validação de PDF v1 imutável em revisão, revisão transversal dos 32 grupos de métricas, upgrade real `6e1c04c → atual` (+ cadeia `0cb8ccd1 → e5e88de → aec6c16 → 6e1c04c → atual`), regressão integral `214/214` unitários e `164/164` browser, a11y `108/108`, evidência P03 isolada `92/92`, PDFs `3/3`, escala `1.200` apresentações, builds offline determinísticos 2×, matriz/catálogo consolidados e este relatório |

**Fronteiras verificadas:**
- `git merge-base --is-ancestor 6e1c04c268901919ec4568b4cf0abde3efc71c95 HEAD` = `True`.
- `main`, `docs/preproduction-foundation`, `prototype/e5-consolidation-reports`, branches anteriores, versão `1.x` e todos os diretórios históricos de evidência (`reviews/evidence/p03-r1/`, `ux03b/`, `ux03b-refinement/`, `ux03b-integrity/`, `e5-consolidation-reports/`) permaneceram **intactos**.
- Todas as novas evidências foram gravadas exclusivamente em `reviews/evidence/e5-consolidation-integrity/`.

---

## 2. Causas comuns arquiteturais corrigidas (sem 17 remendos isolados)

1. **C1 — Autorização por fato, contexto e escopo explícito de artistas (`ADV01`, `ADV02`, `ADV10`):** unificação de `isExternalScope = Boolean(ctx.isExternalCtx || viewMode === 'team')` e `actorArtistAuthorized(state, actor, artistName)` em `teams.mjs`, `domain.mjs`, `team-fees.mjs`, `production.mjs`, `production-views.mjs` e `reports.mjs`. Lista vazia `[]` concede acesso a **zero** artistas; revogação é imediata; multipapel não amplia permissão ao alternar contexto; despesas `nineCost` em Shows de gestão externa ficam ocultas de usuários externos tanto nas fichas operacionais quanto nos Relatórios/CSV.
2. **C2 — Granularidade canônica em 5 níveis (`ADV04`, `ADV05`, `RP01`, `RP02`):** separação estrutural entre acordo (`packageGroups` para vigente, original, cancelamento parcial e total sem eleger `shows[0]` nem inventar rateio), apresentação, depósito por titular, atribuição econômica por apresentação (`receiptAssignments`, invariante à permutação de `deal.shows`) e trânsito/repasse por equipe (`dealTeamPosition`).
3. **C3 — Identidade canônica única separando autor comercial, credor vigente e destinatário efetivo (`ADV03`, `ADV08`, `RP06`):** `buildIdentityIndex(state)` resolve identidades por IDs e aliases comprovados (nunca por nome textual) tanto em `beneficiaryRows` quanto em `groupMetricSpec(..., 'beneficiary')`, impedindo exposição de comissão alheia ao autor da venda, consolidando multipapel sem fundir homônimos e mantendo `pago` e `devido` estritamente separados no modal e CSV.
4. **C4 — Fatos financeiros históricos imutáveis e snapshot estrito de fechamento (`ADV06`, `ADV07`, `RP03`):** projeção direta do ledger histórico (`show.economicPayments`, `teamEconomicPayments`, `teamFee`) sem depender de `phase === 'active'` nem de gestão atual (ignorando apenas `voidedAt` por erro), e leitura de `sharesClosed` (`M28`) exclusivamente de `latestClosure.rows`, preservando o snapshot e o PDF v1 imutáveis byte a byte enquanto revisão aberta permanece segregada em `sharesProvisional`.
5. **C5 — Cobertura populacional, coerência dimensional e motor único de agregação/arredondamento (`ADV09`, `ADV13`, `ADV14`, `ADV15`, `RP04`, `RP05`):** estados `ok` / `partial` / `unknown` / `na` calculados pela população elegível (diferenciando `H13` zero comprovado interno de ausência externa `unknown`), categoria explícita `unknownHolderReceipts` para titular indefinido, sincronização de ranking/`M32` ADMIN aos filtros dimensionais ativos (sem microfiltros no ranking compartilhado), séries temporais e `planFuture` fiéis ao intervalo sem plotar saldos pontuais vivos como curva histórica, e função única `recomputeSpecFromEntries` com arredondamento half-up `BigInt` em card, série, grupo, tabela, modal local e CSV.
6. **C6 — Integração operacional canônica, notificações por ID, expiração no boot e fronteira honesta de política (`ADV11`, `ADV12`, `ADV16`, `ADV17`):** origem comercial `commercialOrigin: 'external_team'` + `originTeamId` validada em `addDeal` e `#novo` exclusivamente para ADMIN Nine, avisos de parcelas derivados por ID de `accountReceipts(...).installments`, execução determinística e idempotente de `expirePastNegotiations(state, DEMO_DAY)` no carregamento de `app.mjs`, e preservação honesta de `ADV17`/`S62`/`M19` como **cobertura parcial** sob política aberta `D05`.

---

## 3. Matriz completa de rastreabilidade (`ADV01`–`ADV17` e `RP01`–`RP06`)

> **Reprodução pré-correção em `6e1c04c`:** `reviews/evidence/e5-consolidation-integrity/log-repro-adv-before-fix.txt` (`15/15` falhas reproduzidas antes de qualquer edição).

| ID (Origem / Pri.) | Reprodução pré-fix (`6e1c04c`) | Causa comum & correção | Testes antes → depois + controles (+/-) + evidências | Status & risco/limite |
|---|---|---|---|---|
| **ADV01** (Codex · Crítico) | Financeiro externo de Alexia via pacote de R$ 30k, previsão 30k e repasse Nine→Equipe C de R$ 15k (inclusive no CSV) | **C1**: `isExternalScope` + filtro de custódia/repasses pela equipe ativa em `reports.mjs` | Pré-fix falhou (`log-repro`); pós-fix `Test 1` + Browser A1 + CSV (`a01-external-finance-isolation-1440.png`). Controle +: ADMIN Nine vê 30k e repasse 15k; controle −: Financeiro externo sem papel `manager` não vê caixa/repasse alheio | **Resolvido no lab (A)** · Segurança server-side é E6–E7 |
| **ADV02** (Codex · Crítico) | Financeiro Nine restrito a `['Jhow']` ou vazio `[]` continuava vendo Aimi e Jhow em UI/CSV; gestor externo restrito via depósito de 20k de 2 artistas | **C1**: `actorArtistAuthorized` aplicado em `teams.mjs`, `domain.mjs`, `team-fees.mjs`, `production.mjs`, `reports.mjs` | Pré-fix falhou; pós-fix `Test 2` + Browser A2 + guarda URL/CSV (`a02-nine-finance-empty-scope-1440.png`). Controle +: ADMIN Nine transversal preservado; controle −: escopo `[]` vê 0 Shows e não cria cliente (`e5-integrity-d.test.mjs`) | **Resolvido no lab (A/D)** · Segurança server-side é E6–E7 |
| **ADV03 / RP06** (Codex + ChatGPT · Crítico) | Em `p03-palco`, Ana (`owner`) via comissão de R$ 700 paga à credora Bia Passo como `Minhas comissões pagas — Ana Torres` | **C3**: `buildIdentityIndex` separa `deal.owner`, credor (`commCreditorId`) e destinatário efetivo (`pay.recipient`) | Pré-fix falhou; pós-fix `Test 3` + Browser A3 + CSV sem Bia (`a03-seller-ana-no-third-party-comm-1440.png`). Controle +: Bia autorizada consulta seus R$ 700 sem expor cliente de Ana; controle −: Bia sem login bloqueada e Ana não vê R$ 700 | **Resolvido no lab (A)** |
| **ADV04 / RP01** (Codex + ChatGPT · Crítico) | Pacote global 30k (Aimi + Jhow) atribuído integralmente a cada artista, vazado no login/CSV 390px de Aimi e duplicado/zerado em cancelamentos | **C2**: `packageGroups` no nível acordo; filtro por artista sem base individual = `unknown`; cancelamento parcial/total preservado | Pré-fix falhou; pós-fix `Test 4` + Browser A4 mobile 390px + CSV (`a04-artist-global-package-390.png`). Controle +: ADMIN vê 30k uma vez e contagem `2`; controle −: login Aimi não recebe 30k no card nem no CSV | **Resolvido no lab (A)** |
| **ADV05 / RP02** (Codex + ChatGPT · Alto) | Depósito único 15k (Aimi 5k + Alexia 10k) mudava de recorte ao inverter ordem dos Shows; atribuição manual a Alexia caía em Aimi; saldo sem previsão repetia 15k | **C2**: leitura canônica de `receiptAssignments` / `accountReceipts` / `dealTeamPosition` invariante à ordem de `deal.shows` | Pré-fix falhou; pós-fix `Test 5` (permutação `[Aimi, Alexia]` vs `[Alexia, Aimi]` idêntica + atribuição manual 4k exclusiva de Alexia). Controle +: soma reconcilia 15k centavo a centavo | **Resolvido no lab (A)** |
| **ADV06 / RP03** (Codex + ChatGPT · Alto/Crítico) | Cancelar Show ou mudar gestão zerava `feePaid` (1k/500), `commPaid` (700/1k), excedente de taxa (200) e taxa não localizada (50) | **C4**: projeção direta do ledger histórico (`show.economicPayments`, `teamEconomicPayments`, `teamFee`) independente de fase/gestão atual | Pré-fix falhou; pós-fix `Test 7` + Browser B3. **Controle positivo de estabilidade confirmado:** isenção posterior de taxa já confirmada (1k) continuou preservando `taxPaid = R$ 1.000` sem reabrir gate D05.5 | **Resolvido no lab (B)** |
| **ADV07** (Codex · Crítico) | Com fechamento v1 = R$ 5.300 e revisão aberta com novos direitos = R$ 4.600, `sharesClosed` (`M28`) exibia R$ 4.600 como fechado v1 | **C4**: `sharesClosed` lê exclusivamente `latestClosure.rows`; Shows em revisão aberta alimentam `sharesProvisional` sem alterar v1 nem PDF v1 | Pré-fix falhou; pós-fix `Test 8` + Browser B1 (`b07-closure-v1-vs-open-review-1440.png`) + `e5-integrity-d.test.mjs` (PDF v1 idêntico byte a byte durante revisão aberta; bloqueio de v2 com divergência; v2 só após regularização e novo fechamento) | **Resolvido no lab (B/D)** |
| **ADV08** (Codex · Alto) | Samyr (250 produção + 500 comissão) aparecia duplicado; pagamento redirecionado (200 a substituto) imputado a Bruno; modal somava pago + devido; homônimos podiam colidir no agrupamento | **C3**: agregação por ID canônico em `beneficiaryRows` **e** `groupMetricSpec(..., 'beneficiary')`; `paidEntries` e `dueEntries` jamais somados | Pré-fix falhou; pós-fix `Test 9` + Browser B2 + CSV (`b08-beneficiaries-canonical-identity-1440.png`) + `e5-integrity-d.test.mjs` (dois homônimos `Carlos Silva` separados na tabela e no gráfico) | **Resolvido no lab (B/D)** |
| **ADV09 / RP04** (Codex + ChatGPT · Alto) | Show externo sem custos exibia `R$ 0,00 (ok)`; venda sem preço = `R$ 0 (ok)`; bruto sem cachê = Fee `R$ 0`; depósito externo 1.800 sem titular sumia das quebras | **C5**: cobertura calculada sobre a população esperada (`unknown` vs `partial` vs `ok` `H13`) + `unknownHolderReceipts` explícito | Pré-fix falhou; pós-fix `Test 10` + Browser B3 (`b09-external-coverage-unknown-vs-zero-1440.png`) + `e5-integrity-d.test.mjs` (variação contra base 0/unknown sem `%` falso). Controle +: `H13` interno = `R$ 0,00 (ok)` | **Resolvido no lab (B/D)** |
| **ADV10** (Codex · Crítico) | Despesa pontual Nine (`nineCost = true`, R$ 300) em Show externo aparecia para Financeiro e Produtor externos na ficha e em Relatórios | **C1**: guarda `!entry.nineCost` para contexto externo em `production-views.mjs` (`activeEntries`) e `reports.mjs` (`projectShowFacts`) | Pré-fix falhou; pós-fix `Test 6` + Browser A1. Controle +: ADMIN/Financeiro Nine vê e concilia sua despesa de R$ 300; controle −: Produtor/Financeiro externos veem R$ 0 | **Resolvido no lab (A)** |
| **ADV11** (Codex · Alto) | `S60` dependia de mutação direta `deal.externalSale = true`; não havia jornada operacional canônica para operação externa acompanhada | **C6**: `addDeal` aceita `commercialOrigin: 'external_team'` + `originTeamId` (exclusivo ADMIN Nine), exposto em `#novo` apenas ao ADMIN Nine | Pré-fix falhou; pós-fix `Test 11` + `Test 16` + `e5-reports.test.mjs` (`S60` sem mutação) + Browser C1 (`c11-admin-accompanied-external-sale-1440.png`). Controle −: vendedor comum bloqueado no domínio e sem campo extra em `#novo` | **Resolvido no lab (C)** |
| **ADV12** (Codex · Alto) | Pagamento de R$ 2.500 vinculado à 2ª parcela futura (10/02/2027) ocultava o aviso urgente da 1ª parcela vencida (30/11/2026) | **C6**: `deriveNotifications` consulta `accountReceipts(...).installments` por ID (`inst.remaining` menos sinal pendente sugerido para aquele `inst.id`) | Pré-fix falhou; pós-fix `Test 12` + Browser C2 (`c12-out-of-order-installment-notice-1440.png`). Controle +: quitar 1ª parcela suspende aviso; lida ≠ resolvida preservado | **Resolvido no lab (C)** |
| **ADV13 / RP05** (Codex + ChatGPT · Médio/Alto) | Ranking ADMIN e `M32` ignoravam filtro `Cidade = Santos` (incluindo São Paulo) e pacote global perdia coerência no drill-down | **C5**: `rankingByValue`/`rankingByCount` e `nineOwnSummary` (`M32`) ADMIN seguem `dimFiltered` preservando pacotes globais; ranking compartilhado permanece privado por padrão e agregado | Pré-fix falhou; pós-fix `Test 13` + Browser C3 (`c13-filtered-ranking-clean-ux-1440.png`). Controle −: vendedor não consulta carteira nem sonda colegas por microfiltro | **Resolvido no lab (C)** |
| **ADV14** (Codex · Alto) | Parcela fev/2027 repetida em 30 pontos de set/2026; cancelamento dez/2026 fora de `Todo o histórico`; saldos vivos em curvas históricas | **C5**: `planFuture` intersecta buckets com `[cutoff, '2999-12-31']`; `'all'` usa todas as datas reais dos eventos da métrica; saldos vivos excluídos de `tabMetricKeys` | Pré-fix falhou; pós-fix `Test 14`. Controle +: `S61` previsão futura 30/90/365 dias e fev/2027 preservados | **Resolvido no lab (C)** |
| **ADV15** (Codex · Médio) | `18.000,02 / 3` dava `6.000,01` no card e `6.000,00` no modal; CSV filtrado para Jhow carregava `3 de 3`; modal de linha única herdava total do KPI | **C5**: `recomputeSpecFromEntries` unifica divisão half-up `BigInt` e cobertura dinâmica em KPI, agrupamento, linha de tabela, filtro local e CSV | Pré-fix falhou; pós-fix `Test 15` + Browser C3 (modal + download CSV real `1 de 1` + half-up `6.000,01`) + `e5-integrity-d.test.mjs` (CSV OWASP) | **Resolvido no lab (C/D)** |
| **ADV16** (Codex · Médio/Alto) | `expirePastNegotiations` não rodava no carregamento/recarga do app nem constava como utilizada no bundle | **C6**: `app.mjs` executa `expirePastNegotiations(state, DEMO_DAY)` de forma determinística e idempotente no boot/recarga; confirmada presente em ambos os HTMLs | Pré-fix falhou; pós-fix `Test 16` + Browser C4 (`c16-auto-expired-negotiation-reload-1440.png`) + Browser D1 (upgrade `6e1c04c → novo` expirando negociação de `15/11/2026` e preservando futura de `27/12/2026`) | **Resolvido no lab (C/D)** · Cron real é E6–E7 |
| **ADV17** (Codex · Alto / **Política**) | `S62` injetava `show.canceledAt` e `show.refunds` diretamente no estado sem existir jornada operacional de devolução real (`undoReceipt` é apenas erro de anotação) | **C6 (Fronteira honesta)**: `S62` usa `changePhase` canônico sem injetar `canceledAt`; política de devolução/retenção/multa permanece **aberta em D05**; nenhuma jornada não autorizada foi fabricada | `Test 16` + `e5-reports.test.mjs` (`S62` separa jornada canônica de cancelamento da fixture analítica de leitura `M19`); matriz e catálogo reclassificados como **`parcial`** | **Lacuna de política aberta (`parcial` — D05)** |
| **RP06 (subcasos)** (ChatGPT · Triagem) | (a) Ana/Bia comissão (`ADV03`); (b) `finance` externo sem guarda `team` (`ADV01`); (c) produtor/financeiro misto (`ADV10`); (d) titular indefinido (`ADV09`); (e) snapshot fechado vs revisão (`ADV07`); (f) horizonte futuro (`ADV14`); (g) isenção posterior preservando taxa confirmada (`ADV06`) | Todos os subcasos auditados pelas Causas Comuns **C1–C6** e cobertos por testes dedicados | `e5-integrity-adversarial.test.mjs` (`16/16`) + `e5-integrity-d.test.mjs` (`2/2`) + `e5-integrity-{a,b,c,d}.browser.test.mjs` (`13/13`) | **Resolvidos no lab** (exceto escrita de devolução D05 = `ADV17` parcial) |

---

## 4. Regressões descobertas e tratadas no Checkpoint D

Durante a regressão integral de navegador do Checkpoint D (`162` testes antes da inclusão de `e5-integrity-d.browser.test.mjs`), surgiram `13` falhas que revelaram **1 regressão real de código** e **1 asserção legada obsoleta**:

1. **Regressão real corrigida — `createClient` para vendedores não-ADMIN (`11` falhas em `browser.test.mjs`, `pf-integrated.browser.test.mjs`, `production.browser.test.mjs`):**  
   - **Causa:** `createClient` (`prototype/src/domain.mjs:651`) chamava `canRead(role, { owner: ownerKey }, state)` sem propriedade `shows`. Com a trava de artista adicionada em `canRead` no Checkpoint A (`(deal.shows ?? []).some(...)`), vendedores comuns da Nine recebiam `false` ao cadastrar um novo cliente na própria carteira.  
   - **Correção (`prototype/src/domain.mjs:187-209`):** para todo acordo real (`Array.isArray(deal.shows)`), `canRead` mantém integralmente a validação show-a-show por artista autorizado; quando chamado sem `shows` (verificação de carteira), exige papel autorizado + mesmo dono + escopo de artistas não vazio (`artists: []` permanece bloqueado). Validado por controle positivo e negativo em `e5-integrity-d.test.mjs` e pela jornada UI de vendedor em `e5-integrity-d.browser.test.mjs`.
2. **Aprimoramento complementar de identidade (`ADV08`) — `groupMetricSpec(..., 'beneficiary')` (`prototype/src/reports.mjs:3207-3240`):**  
   - **Achado da revisão D:** embora `beneficiaryRows` já agregasse por `beneficiaryId`, o agrupamento de distribuição `groupMetricSpec(..., 'beneficiary')` ainda agrupava por `beneficiaryName`, podendo fundir homônimos com IDs distintos no gráfico.  
   - **Correção:** agrupamento migrado para chave canônica `beneficiaryId` com desambiguação de rótulo apenas em caso de colisão nominal, provado em `e5-integrity-d.test.mjs` (`Carlos Silva` × 2 IDs distintos).
3. **Asserção legada justificadamente atualizada — `PF-I04 E2E` (`2` falhas em `prototype/tests/pf-guards.browser.test.mjs:206`):**  
   - **Justificativa:** o teste antigo (criado antes do `ADV16/S27`) cadastrava uma negociação **não confirmada** em `14/11/2026` (`18` dias antes de `DEMO_DAY = 02/12/2026`) nos bundles históricos `0d30cef` e `a9e96c5` e verificava sua presença na aba ativa "Em negociação" após o upgrade. Com `ADV16` corretamente ativo no boot, essa negociação não confirmada vencida é preservada no armazenamento e legitimamente movida para o grupo `history` (`Expiradas`), conforme `S27`/`C27`. A asserção foi atualizada para abrir `button[data-action="commercial-group"][data-group="history"]`, confirmando simultaneamente preservação sem reset (`PF-I04`) e expiração determinística (`ADV16/S27`).

---

## 5. Resultados reais das suítes, ambiente, PDFs, upgrade e escala

**Ambiente real de execução (Checkpoint D):**
- **SO / Shell:** Windows (`PowerShell 5.1`)
- **Node.js / npm:** `v22.23.5` / `10.9.9`
- **Playwright / Chromium:** `1.58.2` / `Chromium 145.0.7632.6`
- **axe-core:** `4.11.1`
- **esbuild:** `0.28.2`
- **Poppler (`pdfinfo` / `pdftotext` / `pdftoppm`):** **indisponível neste host Windows** (declarado como limite explícito abaixo)

| Verificação | Comando executado | Resultado real | Tempo | Observações / `incomplete` / limites |
|---|---|---|---|---|
| **Suíte unitária completa** | `npm test` (`30` arquivos, incl. `e5-integrity-adversarial.test.mjs` e `e5-integrity-d.test.mjs`) | **`214/214` PASS** (`0` fail, `0` skip, `0` cancelled) | `8,05s` | Inclui `16/16` adversariais, `2/2` Checkpoint D (PDF v1 imutável + 32 grupos de métricas + homônimos + `createClient`) e escala `1.200` |
| **Regressão completa de navegador** | `npm run test:browser` (`26` arquivos, `--test-concurrency=1`) | **`164/164` PASS** (`0` fail, `0` skip, `0` cancelled) | `449,12s` (`7m29s`) | Todos os casos diretos por `file://` (`browser.test.mjs`, `production.browser.test.mjs`, `settlement.browser.test.mjs`) **passaram diretamente via `file://` neste host Windows** sem bloqueio nem necessidade de transporte alternativo. Testes de upgrade histórico e isolamento A–D usam `context.route` offline (`offline: true`) para alternar HTMLs na mesma origem |
| **Acessibilidade global** | `npm run test:a11y` | **`108` estados avaliados · `0` violações** | `78,16s` | `24` estados com itens `incomplete` (`color-contrast`: 16; `aria-valid-attr-value`: 8); contrastes complementares medidos `6.31:1` e `5.54:1` (`≥ 4.5:1`) |
| **Evidência P03 isolada** | `P03_EVIDENCE=<scratch>/p03-isolated npm run evidence` | **`92` avaliações · `0` violações** | `70,64s` | `33` estados com itens `incomplete` (`color-contrast`: 17; `aria-valid-attr-value`: 16); `reviews/evidence/p03-r1/` não foi modificado |
| **Validação de PDFs (isolada)** | `P03_EVIDENCE=<scratch>/p03-isolated npm run test:pdf` | **`3/3` PDFs aprovados** (`demonstrativo-artista` 1 pág / 4.060 B / 111 palavras; `demonstrativo-longo` 5 págs / 24.007 B / 883 palavras; `veredas-r1` 1 pág / 4.560 B / 122 palavras) | `0,69s` | Validado pelo **parser estrutural PDF 1.4 nativo** (cabeçalho, `xref`, offsets, margens, acentos, valores e privacidade); **limite:** rasterização visual via Poppler (`pdftoppm`/`pdfinfo`) não pôde ser executada neste host Windows por ausência dos binários |
| **PDF v1 congelado em revisão + privacidade** | `tests/e5-integrity-d.test.mjs` | **PASS** | `<0,1s` | Comprova `PDF v1` idêntico byte a byte antes, durante revisão aberta e após emissão de `v2`; bloqueia artista alheio (`Jhow`); bloqueia `v2` com pendência; zero vazamento de PIX/fornecedores internos |
| **Upgrade real `6e1c04c → atual` + cadeia completa** | `tests/e5-integrity-d.browser.test.mjs` (Browser 1) | **PASS** (`0` erros console/pageerror, `0` violações axe, `0px` overflow) | `7,5s` | Carrega HTML publicado em `6e1c04c` via `git show`, cria negociação futura (`27/12/2026`) e passada (`15/11/2026`), migra sem reset para o HTML atual (preserva futura, expira passada por `ADV16`, mantém v4 e reload 100% idempotente) e valida cadeia `0cb8ccd1 → e5e88de → aec6c16 → 6e1c04c → atual` |
| **Ensaio isolado de escala (`1.200` apresentações)** | `node --test tests/e5-reports-scale.test.mjs` | **PASS** (`1/1`) | `0,88s` | Fixture 100% isolada do HO05 (`projeção=310.7ms`, `eval+série+comparação+grupos+CSV=201.2ms`, reconciliação exata no centavo). Medição exclusivamente laboratorial (não equivale a benchmark de produção) |

---

## 6. Builds offline determinísticos 2×, hashes SHA-256 e isolamento HO05

Foram executados dois ciclos independentes completos (`npm run build:offline` e `npm run build:offline:demo`) sobre o estado final dos fontes:

| Artefato | Tamanho (bytes) | SHA-256 Build #1 | SHA-256 Build #2 | Determinismo 2× |
|---|---|---|---|---|
| `prototype/offline/nine-shows-p03-r1.html` (técnico) | `1.543.366` | `35c2e454f010797740e40251dba03f367f1baad295c3c995b6b550a5418752c7` | `35c2e454f010797740e40251dba03f367f1baad295c3c995b6b550a5418752c7` | **Idêntico (`True`)** |
| `prototype/offline/nine-shows-demo-ho05.html` (HO05) | `1.579.649` | `9b1690c8f701632b90c64bbd60b613f434e166b4fe1bdfb2f407c69b38a16483` | `9b1690c8f701632b90c64bbd60b613f434e166b4fe1bdfb2f407c69b38a16483` | **Idêntico (`True`)** |

**Verificações adicionais nos artefatos finais:**
- **Zero vazamento HO05 no HTML técnico:** `0` ocorrências de nomes nominais/eventos/chaves HO05 (`DJ Aimi`, `DJ Alexia`, `DJ Keevin`, `Guilherme Duarte`, `Bruno Cardoso`, `Matheus Alves`, `GP da ZL`, `Baile Horizonte`, `Sessão Paulista`, `Virada da Barra`, `Noite da Lapa`, `nine-shows-ho05`, `nine-shows-demo-ho05`), confirmado também por `PF-L01` (`pf-fix.test.mjs:788`).
- **Autonomia offline pura:** `0` tags externas `<link rel="stylesheet">` ou `<script type="module">` em ambos os HTMLs.
- **Presença de `expirePastNegotiations` no bundle (`ADV16`):** `true` no técnico e `true` no HO05.

---

## 7. Evidências visuais inspecionadas (`reviews/evidence/e5-consolidation-integrity/`)

Todas as capturas abaixo foram efetivamente abertas e inspecionadas visualmente durante os Checkpoints A–D:

- **Pré-correção:** `log-repro-adv-before-fix.txt` (`15/15` falhas reproduzidas sobre `6e1c04c`).
- **Checkpoint A:** `a01-external-finance-isolation-1440.png` (isolamento financeiro externo), `a02-nine-finance-empty-scope-1440.png` (escopo vazio `[]`), `a03-seller-ana-no-third-party-comm-1440.png` (Ana sem comissão de Bia), `a04-artist-global-package-390.png` (mobile 390px Artista em pacote global sem expor 30k).
- **Checkpoint B:** `b07-closure-v1-vs-open-review-1440.png` (v1 congelado separado da revisão provisória), `b08-beneficiaries-canonical-identity-1440.png` (Samyr consolidado e destinatário substituto separado de Bruno), `b09-external-coverage-unknown-vs-zero-1440.png` (cobertura externa `Sem base` vs `H13` zero comprovado).
- **Checkpoint C:** `c11-admin-accompanied-external-sale-1440.png` (acompanhamento externo via `#novo` ADMIN), `c12-out-of-order-installment-notice-1440.png` (aviso da 1ª parcela vencida preservado após pagamento da 2ª), `c13-filtered-ranking-clean-ux-1440.png` (ranking filtrado por Santos, espaçamento polido e zero códigos `D07`/`UX4`), `c16-auto-expired-negotiation-reload-1440.png` (expiração automática no boot/recarga).
- **Checkpoint D:** `d01-upgrade-6e1c04c-reports-1440.png` (`1440×900` pós-upgrade real `6e1c04c → atual`), `d02-reports-desktop-1024.png` (`1024×900` após criação real pela UI), `d03-reports-mobile-390.png` (`390×844` sem overflow), `d04-reports-mobile-320.png` (`320×740` filtros em coluna única, zero overflow).

---

## 8. Questões materiais em aberto, limites e avaliação de bloqueios

### 8.1 Questões de negócio em aberto (não decididas por suposição em E5)
1. **`ADV17` / `D05` (`S62` / `M19`) — Política operacional de devolução, retenção e multa pós-cancelamento:** permanece aberta em `D05`. O laboratório demonstra por jornada canônica a separação coorte vs evento de cancelamento e a preservação de pagamentos reais (`ADV06`), enquanto a leitura de `M19` (`show.refunds`) é verificada por fixture analítica, sem criar comando financeiro não autorizado nem confundir `undoReceipt` com devolução bancária real.
2. **`RF-04` — Resultado líquido negativo da carreira:** mantida exibição explícita de negativo/zero sem abatimento automático entre Shows.
3. **Delegação histórica fina pós-transferência (`R15`):** nova equipe não recebe acesso histórico automático por vínculo artístico.
4. **Compartilhamento definitivo do ranking comercial (`D07.6` / `M31`):** permanece privado ao ADMIN por padrão, com toggle experimental estritamente agregado.
5. **Bordas D+1 e cadastro em indisponibilidade (`D01-DISPONIBILIDADE`):** bloqueio na confirmação inequívoca preservado; política de borda aberta.
6. **Catálogo fino e canais externos de notificações (`NT01–05`):** central/sino locais implementados; e-mail, push e WhatsApp pertencem a E6–E7.
7. **`R1-C5`, `E4`, `A01`/`M03`, `LA01–10` e `D08` (stack, auth/RBAC server-side, storage/R2, migração 1.x→2.0):** fora do escopo de E5; não simulados como entregues.

### 8.2 Limitações declaradas desta entrega
- **Segurança offline ≠ segurança de produção:** controles de permissão rodam no protótipo client-side offline; RBAC real, autenticação, banco e proteção de anexos pertencem a E6–E7.
- **Poppler indisponível no host Windows:** os `3/3` PDFs e o teste de imutabilidade `v1`/`v2` foram validados estruturalmente (cabeçalho PDF 1.4, tabela `xref`, offsets, coordenadas de texto/margens, acentos, valores e privacidade), sem rasterização visual via `pdftoppm` neste host.
- **Acessibilidade automatizada:** `0` violações detectadas em `108` (`a11y.mjs`) + `92` (`evidence`) + checks `axe` das suítes browser A–D, porém com itens `incomplete` (`color-contrast` e `aria-valid-attr-value`) que exigem auditoria manual/leitor de tela antes de produção.
- **Cobertura amostral:** os `214` testes unitários e `164` testes browser cobrem as invariantes transversais dos 32 grupos de métricas e os achados `ADV01–17`/`RP01–06`, mas não constituem exaustão combinatória de todas as variantes dos 102 cenários nem substituem uso humano real.

### 8.3 Avaliação explícita de bloqueios de promoção
- **Bloqueios técnicos críticos/altos de segregação, destinatário ou integridade histórica no laboratório:** **nenhum conhecido remanescente** (`ADV01`–`ADV16` e `RP01`–`RP06` reproduzidos antes, corrigidos por causa comum e verificados com controles positivos/negativos e regressão integral verde `214/214` + `164/164`).
- **Pendências/bloqueios formais antes de qualquer promoção de baseline ou fechamento do portão E5:**
  1. **Revisão independente** (conferência focal pelo revisor sobre o HEAD final desta branch).
  2. **Homologação humana operacional** pelo operador/usuários reais (ainda pendente).
  3. **Decisão de negócio sobre `ADV17`/`D05`** (definir se `S62`/`M19` exige ação mínima de devolução real ainda em E5 ou permanece como pendência formal para E6).

---

## 9. Roteiro curto de homologação humana por papel (HO05 offline)

Abrir `prototype/offline/nine-shows-demo-ho05.html` localmente (sem rede):

1. **ADMIN Nine (Guilherme Duarte):**
   - Em `#novo`, expandir contexto comercial, registrar 1 operação externa acompanhada (`DJ Alexia` / `Equipe DJ Alexia`) e confirmar; conferir em `#relatorios` que `Vendido pela Nine` não infla e `Vendas externas acompanhadas` registra o valor.
   - Em `#relatorios` → `Comercial`, filtrar por cidade (`Santos`) e conferir que Ranking comercial e Síntese própria (`M32`) refletem apenas o recorte; abrir modal de `Ticket médio de cachê`, filtrar por artista e baixar CSV conferindo cobertura dinâmica.
   - Em `#financeiro`, fechar um Show (v1), abrir revisão pós-fechamento, lançar custo e conferir em `#relatorios` que `Resultado carreira fechado` preserva v1 e a nova posição aparece separadamente em `Carreira provisória`.
2. **Financeiro Nine (Gertrudes):**
   - Em `#pessoas`, restringir Gertrudes a um artista ou a nenhum (`[]`) e verificar bloqueio imediato em `#financeiro` e `#relatorios`.
   - Em acordo com 2 parcelas, registrar recebimento vinculado à 2ª parcela futura e confirmar em `#notificacoes` que o aviso urgente da 1ª parcela vencida permanece ativo.
3. **Vendedor (Samyr / Ana):**
   - Confirmar em `#novo` que nenhum campo de origem externa ou configuração financeira aparece e que criar cliente na própria carteira funciona naturalmente.
   - Em `#relatorios`, conferir que `Minhas comissões` exibe somente direitos/pagamentos em que o vendedor é credor/destinatário real (nunca de terceiro como Bia em `p03-palco`) e que o ranking permanece privado por padrão.
4. **Gestor / Financeiro Externo (Matheus Alves · Equipe DJ Alexia):**
   - Em pacote misto com 3 equipes e despesa `nineCost` da Nine, confirmar em `#financeiro`, `#relatorios` e CSV que aparecem somente os valores/custos da própria equipe (zero depósito Nine de terceiros, zero repasse alheio, zero `nineCost`).
5. **Produtor (Pizza / Produtor externo):**
   - Confirmar em `#producao` e `#relatorios` visão focada em Shows e custos do próprio escopo sem acesso a carteira comercial nem `nineCost` alheio.
6. **Artista (DJ Aimi):**
   - Em `#meus-shows` e `#relatorios` (inclusive em 390px), baixar PDF v1 fechado (sem vazamento de PIX/custos internos) e confirmar que em pacote global sem valor individual o valor de colegas não é atribuído à artista.

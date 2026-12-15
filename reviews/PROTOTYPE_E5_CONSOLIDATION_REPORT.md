# Nine Shows 2.0 · Relatório Consolidado da Missão E5 (Integridade, Relatórios UX-04 R3 e Cobertura Global)

**Data de conclusão técnica no laboratório:** 14/12/2026 (BRT)  
**Repositório:** `raphagui/nine-shows-v2`  
**Branch de execução:** `prototype/e5-consolidation-reports`  
**Base funcional exclusiva (ancestral direto):** `aec6c16f2f643d6442a28bfcb9507698921dffd3` (`prototype/e5-ux03b-integrity`)  
**Fundação documental de referência (somente leitura, inalterada):** `docs/preproduction-foundation` @ `6effd5aa049fb47fef5138fc6d394d2032f71237`  
**Especificação da missão:** `reviews/PROTOTYPE_E5_CONSOLIDATION_REPORTS_MISSION.md` (em `6effd5aa`)

> **DECLARAÇÃO OBRIGATÓRIA DE ESCOPO E NÃO-HOMOLOGAÇÃO:**  
> Este relatório registra exclusivamente **execução experimental e auditoria técnica em laboratório offline**. **A Etapa E5 NÃO está declarada concluída**, **NENHUM item aqui entregue está declarado homologado pelo operador humano** e o protótipo **NÃO está pronto para produção**. Nenhum PR, merge, deploy, release, alteração em `main`, alteração na fundação documental, alteração na 1.x, integração real (auth/DB/R2/e-mail/Google Agenda) ou escolha definitiva de stack foi realizado.

---

## 1. Linhagem Git, Checkpoints Publicados e Isolamento

| Checkpoint | Commit SHA-1 | Escopo principal | Evidências / entregáveis |
|---|---|---|---|
| **Base exclusiva** | `aec6c16f2f643d6442a28bfcb9507698921dffd3` | `prototype/e5-ux03b-integrity` (ancestral direto) | Inalterada |
| **Checkpoint A** | `efe64d1c791f8261df34be2ba6338aeee2e2aaaf` | Varredura global **A0** pré-edição + correções **A1 (R14)**, **A2 (R15)** e **A3 (H14)** | `reviews/E5_COVERAGE_MATRIX.md`, `log-repro-a-before-fix.txt`, `e5-consolidation-a.*`, `a2-r15-*.png`, `a3-h14-*.png` |
| **Checkpoint B** | `bead86ef9fb48747d79be72e4fe0984e077ec59a` | Catálogo de métricas + motor canônico de Relatórios **UX-04 R3**, **UX4-Q01–05**, **D07.1–D07.6** e escala 1.200 apresentações | `reviews/UX04_METRIC_CATALOG.md`, `reports.mjs`, `reports-views.mjs`, `ux04.css`, `e5-reports*.test.mjs`, `b1–b5*.png` |
| **Checkpoint C** | `3e783ab52067150124e2a72956a4f6418a2755a7` | Correções inequívocas **HARM-C02-G1**, **D01-DISPONIBILIDADE/S82**, **S27**, não-imputação de `R$ 0,00` em `Meus Shows` e revisão local **NT01–05** | `e5-consolidation-c.*`, `c1-notifications-nt01-05-1440.png`, `c2-artist-unavailability-1440.png` |
| **Checkpoint D** | *HEAD deste commit* (publicado e verificado no remoto) | Jornada integrada E2E, upgrade encadeado real `0cb8ccd1→e5e88de→aec6c16→novo`, harmonização de regressão 100% verde, builds offline determinísticos 2×, logs completos e este relatório | `e5-consolidation-d.browser.test.mjs`, `d1-integrated-journey-reports-1440.png`, `hashes-sha256.txt`, `log-*.txt`, `prototype/offline/*.html`, `reviews/PROTOTYPE_E5_CONSOLIDATION_REPORT.md` |

### Verificação de isolamento e imutabilidade
- `main`, `docs/preproduction-foundation` (`6effd5aa`), branches anteriores (`prototype/e5-ux03b-integrity` etc.), PR #1 e o repositório `1.x` permaneceram **100% intocados**.
- Diretórios de evidências históricas (`reviews/evidence/p03-r1/`, `ux03b/`, `ux03b-refinement/`, `ux03b-integrity/`) permaneceram **100% intocados** no git (`git diff aec6c16..HEAD -- reviews/evidence/p03-r1 reviews/evidence/ux03b reviews/evidence/ux03b-refinement reviews/evidence/ux03b-integrity` vazio). Todas as novas evidências vivem exclusivamente em `reviews/evidence/e5-consolidation-reports/`.
- Nenhuma dependência externa, serviço de servidor, autenticação real, banco de dados ou envio real de e-mail/push/WhatsApp foi instalado ou simulado como entrega definitiva.

---

## 2. Resumo Técnico dos Diffs por Eixo

### 2.1 Checkpoint A — Varredura Global A0 e Correções R14, R15 e H14
- **A0 (Matriz Global):** [reviews/E5_COVERAGE_MATRIX.md](E5_COVERAGE_MATRIX.md) criada **antes** de qualquer edição de código, cobrindo individualmente `PRODUCT_MASTER §0–§9 + Agenda`, `DECISIONS D01–D09 + 5 complementos`, `SCENARIOS S01–S102` (todos os 102 cenários), `CONFLICT_MATRIX C01–C59` (registrando a ausência documental de `C48`), `ADV-01–12`, `RF-01–04`, `E4`, `PF-*`, `HARM-*`, `R4/R5.2`, `U3-H01–11`, `U3B-R01–15/H01–14`, `UX4-Q01–05`, `HO01–05` e `ROADMAP/LEGACY/MIGRATION`.
- **Reprodução pré-correção:** R14, R15 e H14 reproduzidos sobre o baseline intacto `aec6c16` (`4/4 FAIL`), arquivados em [log-repro-a-before-fix.txt](evidence/e5-consolidation-reports/log-repro-a-before-fix.txt).
- **A1 · R14 (Vínculo profissional e escopo):**
  - `prototype/src/teams.mjs` (`canSeePerson`, `linkablePeopleForTeam`, `registerOrLinkPerson`, `updatePersonArtists`): gestor restrito nunca remove, modifica ou apropria vínculos de artistas fora da sua autorização; lista vazia `[]` afeta somente o subconjunto autorizado e jamais expande escopo; colaboração legítima preserva vínculos alheios.
  - `prototype/src/ux03b-views.mjs` (`teamDetailView`, `peopleIndexView`, `personDetailView`): minimiza nomes de artistas e entradas de auditoria fora do escopo autorizado; `link-person` filtra dinamicamente pessoas elegíveis; `edit-links` informa preservação dos vínculos alheios.
- **A2 · R15 (Transferência real de gestão de artista):**
  - `prototype/src/r1-artists.mjs` e `prototype/src/ux03b-views.mjs`: conectada ação única contextual `Transferir gestão` nas fichas de Artistas (`#artistas/<idx>`) e Equipes (`#equipes/<id>`) com destino, motivo obrigatório, prévia do efeito futuro vs histórico preservado e trilha em `Histórico de configurações`.
  - `prototype/src/teams.mjs`, `prototype/src/artist-profile.mjs` e `prototype/src/domain.mjs`: travas anti-contorno impedem que `updateTeam` ou `saveProfile` movam pertencimento de artista in-place fora de `transferArtistTeam`; `transferArtistTeam` ancora Shows pré-existentes (abertos, fechados ou futuros já contratados) na equipe histórica antes de versionar o perfil futuro; novo gestor não ganha acesso ao histórico apenas pelo vínculo artístico.
- **A3 · H14 (Taxa Nine informada ≠ nova dívida):**
  - `prototype/src/r1-finance.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/ux01.css`: na visão externa, `balances()` separa `remainingToInform` (`Falta pagar: R$ 0,00` quando a taxa de R$ 50,00 já foi informada integralmente) de `declaredPending` (`A conferir Nine: R$ 50,00`), sem alterar qualquer invariante de domínio `D05.5` / `R05–R09` (declaração continua com `confirmedPaid = 0n` para a Nine); na mesa de pagamentos externa (desktop e mobile), a linha `Taxa Nine Shows` distingue `Valor`, `Pago` (`Informado` / `Conferido`) e `Saldo` (`R$ 0,00` + `A conferir Nine`) com ação primária `Complementar`.
  - Na central Nine (`#financeiro/taxas`) e na ficha do Show, `Conferir recebimento` permanece ação primária destacada e `Registrar outro recebimento` move-se para o menu contextual `...` quando há declaração integral pendente (mantendo-se acessível para recebimentos adicionais ou parciais legítimos).

### 2.2 Checkpoint B — Relatórios UX-04 R3 Integrados ao Motor Canônico
- **B0 (Catálogo de Métricas):** [reviews/UX04_METRIC_CATALOG.md](UX04_METRIC_CATALOG.md) (`v1.0-lab`), especificando todos os **32 indicadores (`M01`–`M32`)**, estados explícitos (`ok`, `partial`, `unknown`, `na`), fórmulas em `BigInt`/centavos, marcações `[Proposta lab]` e questões abertas.
- **B1 (Motor puro de leitura):** `prototype/src/reports.mjs` lê exclusivamente o estado canônico (`domain.mjs`, `economics.mjs`, `production.mjs`, `receipts.mjs`, `settlement.mjs`, `team-fees.mjs`, `teams.mjs`), **sem alterar nenhum estado nem duplicar fonte de verdade**:
  - `D07.1 / UX4-Q03`: escopo institucional inicia em `Artistas full · Nine`, com alternância para `Intermediação externa Nine`, `Acompanhamento externo`, `Todas as externas` e `Todas as operações`, além da síntese `Remuneração própria Nine (separada de caixa)` (`Fee Nine acertado (Full)` + `Taxas de equipes confirmadas (Externas)`).
  - `D07.2 / UX4-Q04`: venda pela data de confirmação comercial (`D01`), previsão negociada com horizontes futuros (`Próximos 30/90 dias`, `Próximos 12 meses`, ano inteiro) sem corte na data de observação, saldo sem data explícito e caixa real por titular.
  - `D07.3`: volume vigente desconta cancelamentos efetivos, mantendo `Volume originalmente vendido`, `Cancelamentos da coorte`, `Cancelamentos ocorridos` e `Devoluções reais` separados.
  - `D07.4 / ADV-05 / UX4-Q02`: tickets médios de cachê original e bruto separados, denominador por apresentação com base conhecida, pacote global contado 1× sem rateio fictício e cobertura explícita (`X de Y apresentações com base conhecida`) em KPI, gráfico, modal e CSV.
  - `D07.5 / UX4-Q05`: conversão de negociações cadastradas com desfecho (`confirmadas / (confirmadas + perdidas)`, abertas à parte, denominador zero = `Sem base`), comissões previstas/devidas/pagas, recorrência de clientes/locais no recorte autorizado, beneficiários por identidade única (sem duplicar multipapel) e separação `Resultado carreira fechado` vs `Carreira provisória (em andamento)`.
  - `UX4-Q01`: `resolveActiveMetricKey` impede que métrica `Não se aplica` permaneça ativa nos gráficos ao alternar escopo ou visão.
- **B2 (Interface fiel ao UX-04 R3):** `prototype/src/reports-views.mjs`, `prototype/src/ux04.css`, `prototype/src/views.mjs`, `prototype/src/ux03b-views.mjs`, `prototype/src/app.mjs`, `prototype/index.html`, `prototype/scripts/build-offline.mjs`:
  - Rota `#relatorios` integrada ao shell comum (9º link autorizado + atalho no `#inicio`), com as 5 abas R3 filtradas por função (`Visão geral`, `Comercial`, `Artistas`, `Financeiro`, `Custos e distribuição`), clique no KPI selecionando o gráfico (sem abrir modal), `Ver registros ›` abrindo o modal de composição com busca/agrupamento/ordenação/paginação/CSV e drill-down até a ficha canônica `#show/<id>` preservando filtros no retorno.
  - Gráfico SVG interativo (`Linhas | Barras`) e distribuição (`Barras | Rosca`, com `Rosca` desabilitada em médias/percentuais/contagens distintas), exportação CSV com BOM UTF-8 e neutralização de fórmula (`=`, `+`, `-`, `@`, tab/CR).
- **B3 (Visões pessoais `D07.6`):** recorte de autorização aplicado **antes** do cálculo/agregação/filtros/CSV para `ADMIN Nine`, `Gestor externo`, `Vendedor` (autoria real, carteira isolada), `Artista` (próprios Shows, provisório vs fechado), `Produtor`, `Financeiro` e pessoa multipapel (alternador de visão). Ranking comercial **privado por padrão ao ADMIN**, com controle experimental opt-in de compartilhamento estritamente agregado (sem drill-down, clientes, comissões ou fichas de colegas). Acesso revogado ou sem login recebe negação imediata.
- **B4 (Escala sintética isolada):** `prototype/tests/e5-reports-scale.test.mjs` testa **1.200 apresentações sintéticas** completamente isoladas de HO05, verificando exatidão centavo a centavo contra ground truth independente, comparação, agrupamentos, filtros cruzados e CSV. Tempo observado no ambiente de laboratório (`Node v22.23.5`, Windows): **projeção `~256–299 ms`**, **avaliação + série + comparação + agrupamentos + CSV `~174–180 ms`** (medição exclusiva de laboratório, **não** benchmark da aplicação final).

### 2.3 Checkpoint C — Lacunas Inequívocas Aceitas e Notificações NT01–05
- **C1 · `HARM-C02-G1`** (`prototype/src/domain.mjs:1073`): `projectAgreementEdit` e `editAgreement` agora rejeitam também o payload contraditório `{ priceMode: 'individual', total: '<valor>' }` sem mutar o acordo.
- **C2 · `D01-DISPONIBILIDADE / S82`** (`prototype/src/domain.mjs`, `prototype/src/views.mjs`, `prototype/src/ux03b-views.mjs`): implementados `canManageUnavailability`, `addUnavailability` e `removeUnavailability` (autorizados exclusivamente para o próprio Artista e ADMIN Nine), exigindo motivo, recusando bloqueio quando já existe Show confirmado na data sem cancelar/adiar automaticamente, preservando trilha imutável em `state.unavailabilityHistory`, ocultando o motivo pessoal na Agenda pública para vendedores (`"Indisponível · Dia inteiro · restrição de disponibilidade"`) e oferecendo UI contextual em `#agenda` e `#meus-shows` (`Minha disponibilidade (D01)`).
- **C3 · `S27`** (`prototype/src/domain.mjs`): implementada `expirePastNegotiations(state, asOfDate)` determinística, idempotente e não destrutiva para negociações ativas não confirmadas cuja data já passou, preservando Shows confirmados, negociações sem data, valores e irmãs de pacote, com recuperação explícita preservada.
- **Correção adicional achada em inspeção visual (`Meus Shows`):** em `prototype/src/ux03b-views.mjs`, `myShowsView` imputava `Valor autorizado: R$ 0,00` quando `s.artistValue === ''` (string vazia de `blankShow()`). Corrigido para usar `deal.showPrices` → `s.artistValue` (quando não vazio) → `s.composition?.fee` → omitir quando realmente sem atribuição (ex.: pacote global).
- **C4 · `NT01–NT05` (revisão local em `prototype/src/ux03b-views.mjs` e `prototype/src/app.mjs`):**
  - Novos eventos locais derivados exclusivamente de fatos canônicos: sinal **não localizado (`missing`)** para vendedor responsável e Financeiro/ADMIN (isolado de colegas), **parcelas próximas (≤7d) ou vencidas** com data conhecida suspensas automaticamente ao receber pagamento ou cancelar Show (sem duplicar tarefa quando já há sinal pendente em conferência), **revisão pós-fechamento em aberto** (`showReviewForTeam`), **cachê abaixo do mínimo de referência** sem ciência ADMIN (`minimumComparison`), **cancelamento de Show confirmado** e **alteração operacional relevante** (`Horário e data ajustados`, `Local e contato`, `Reagendada`, `Adiada`, `Condições`).
  - **Deduplicação rigorosa** por `dedupeKey` para pessoas multipapel (`admin + seller + finance`, `seller + producer`), filtros adicionais por **Setor** (`Comercial`, `Produção`, `Financeiro`, `Artistas`) e **Tipo** (`Urgentes`, `Pendências acionáveis`, `Informativos / resolvidos`) em `#notificacoes`, preservando `lida ≠ resolvida` (`B5 H12`) e corte imediato em revogação. Zero envio real ou simulado como entregue de e-mail/push/WhatsApp.

### 2.4 Checkpoint D — Regressão Integral, Upgrade Encadeado e Ajustes de Harmonização
- **Atributo `data-unav-date`:** o botão `Indisponibilidade` em `#agenda` (`views.mjs`) originalmente usava `data-date`, colidindo com `[data-date="2026-12-16"]` do teste `S93` (`browser.test.mjs:1138`). Renomeado para `data-unav-date`, resolvendo a regressão na origem sem alterar `browser.test.mjs`.
- **Rótulo `Recebido:` na central Taxas de equipes (`r1-finance.mjs:256`):** harmonizado para exibir `Devido · Informado (a conferir) · Recebido · Saldo`, preservando integralmente a separação `H14` entre valor informado e valor efetivamente confirmado pela Nine e mantendo `ux03b-integration.browser.test.mjs:253` intacto sem tocar sua asserção.
- **Justificativa explícita dos 3 ajustes em testes legados (nenhuma asserção de integridade afrouxada):**
  1. `prototype/tests/r52.browser.test.mjs:402`: contagem de links da `.top-nav` para ADMIN atualizada de `8` para `9` em razão da inclusão autorizada do 9º item `Relatórios` (`#relatorios`) no Checkpoint B — mantida integralmente a verificação geométrica de que **todos os 9 links** cabem sem recorte ou overflow em `320px`.
  2. `prototype/tests/harmonia.browser.test.mjs:28,60`: mesma atualização `8 → 9` links visíveis para ADMIN em `1440px` e `320px`, mantendo intactas as verificações de alinhamento `≤ 2px` e zero overflow.
  3. `prototype/tests/ux03b-integration.browser.test.mjs:401-410`: no **setup legado** do cenário `T02` (venda conjunta entre 3 equipes), o passo 2 alterava `select[name="teamId"]` dentro de `Responsabilidades` para mover `DJ Keevin` à `Equipe Litoral C` — contorno in-place deliberadamente bloqueado pela correção **R15 (A2)**. O setup foi atualizado para executar o fluxo canônico `Transferir gestão` (`[data-section="transfer-team"]`), preservando 100% das asserções originais de `T02`.

---

## 3. Resultados Reais dos Testes e Ambiente de Execução

**Ambiente observado:** Windows (PowerShell `5.1.22621.6133`), `Node v22.23.5`, `npm 10.9.9`, `esbuild 0.28.2`, `Playwright 1.58.2` (Chromium headless), `axe-core 4.11.1`.

| Suíte / Verificação | Comando executado | Resultado real | Duração | Log arquivado | Observações / Limitações honestas |
|---|---|---|---|---|---|
| **Reprodução pré-fix (baseline `aec6c16`)** | `node --test tests/e5-consolidation-a.test.mjs` (pré-fix) | **4/4 FAIL** (confirmado) | — | [log-repro-a-before-fix.txt](evidence/e5-consolidation-reports/log-repro-a-before-fix.txt) | Comprova R14, R15 e H14 reais antes das correções A1–A3 |
| **Testes unitários e de domínio (28 arquivos)** | `npm test` | **196/196 PASS** (`0 fail`, `0 skipped`) | `6,95 s` | [log-unit-full.txt](evidence/e5-consolidation-reports/log-unit-full.txt) | Inclui `e5-consolidation-a`, `e5-reports` (`S60–S65` + `R05–R15/H14`), `e5-reports-scale` (`1.200` apresentações) e `e5-consolidation-c` |
| **Testes de navegador E2E (22 arquivos)** | `npm run test:browser` | **151/151 PASS** (`0 fail`, `0 skipped`) | `405,38 s` | [log-browser-full.txt](evidence/e5-consolidation-reports/log-browser-full.txt) | Inclui `e5-consolidation-a`, `e5-reports`, `e5-consolidation-c` e `e5-consolidation-d` (upgrade 4 versões + jornada integrada) |
| **Acessibilidade WCAG 2.1 AA (suíte global)** | `npm run test:a11y` | **108/108 estados · 0 violações** (`exit 0`) | `~55 s` | [log-a11y-full.txt](evidence/e5-consolidation-reports/log-a11y-full.txt) | Itens `incomplete` do axe (`color-contrast` em fundos sobrepostos e `aria-valid-attr-value` em IDs dinâmicos) preservados integralmente no log; rotas novas auditadas com 0 violações nas suítes `e5-*.browser.test.mjs` |
| **Evidência P03 isolada (`P03_EVIDENCE` em scratch)** | `P03_EVIDENCE=<scratch>\p03-ev-e5 npm run evidence` | **92/92 avaliações · 0 violações** (`exit 0`) | `~65 s` | [log-evidence-isolated.txt](evidence/e5-consolidation-reports/log-evidence-isolated.txt) | Saída direcionada a diretório temporário fora do repo para preservar `reviews/evidence/p03-r1/` intacto |
| **Validação de PDF de fechamento** | `npm run test:pdf` | **3/3 PDFs PASS** (`exit 0`) | `<2 s` | [log-pdf.txt](evidence/e5-consolidation-reports/log-pdf.txt) | **Limitação de ambiente:** utilitários Poppler (`pdfinfo`/`pdftoppm`) indisponíveis neste host Windows; verificação executada via parser estrutural PDF 1.4 nativo (páginas, margens, texto, valores, acentos e privacidade para `demonstrativo-artista` 1p, `demonstrativo-longo` 5p e `veredas-r1` 1p), sem rasterização PNG |

### Upgrade encadeado real do HTML HO05 publicado (`e5-consolidation-d.browser.test.mjs`)
- Testado em Chromium real extraindo os bundles históricos via `git show`: **`0cb8ccd1` (v3)** → **`e5e88de` (v4 contaminado)** → **`aec6c16` (v4 integridade)** → **novo `nine-shows-demo-ho05.html`**.
- Comprovado: reprodução da contaminação real `team-nine` em `e5e88de`, reparo em `aec6c16`, preservação integral do estado `ho05SchemaVersion = 4` e de edições pré-existentes sem reset no novo HTML, **idempotência byte a byte em `reload`**, e abertura limpa com 0 erros e 0 violações WCAG em `#inicio`, `#relatorios`, `#notificacoes`, `#equipes`, `#pessoas` e `#agenda`.

---

## 4. Builds Offline Determinísticos (2×) e Isolamento HO05

Log arquivado em [hashes-sha256.txt](evidence/e5-consolidation-reports/hashes-sha256.txt):

| Artefato offline | Tamanho (bytes) | SHA-256 (Build 1 = Build 2) | Determinismo 2× | Vazamento HO05 |
|---|---:|---|---|---|
| [prototype/offline/nine-shows-p03-r1.html](../prototype/offline/nine-shows-p03-r1.html) (técnico) | `1.504.387` | `7B738D299B51C5451BCE7A104A8ED128ED1819CADD30A078E896F64A20558F7D` | **Confirmado (idêntico)** | **0 ocorrências** |
| [prototype/offline/nine-shows-demo-ho05.html](../prototype/offline/nine-shows-demo-ho05.html) (HO05) | `1.540.670` | `EE7DCFFA1BE264E7B92BD66FC586C07D1A399DAA61012DC3321BE03C3D82521D` | **Confirmado (idêntico)** | N/A (edição HO05) |

---

## 5. Evidências Visuais Inspecionadas e Comparativo com UX-04 R3

Todas as **12 capturas** abaixo foram geradas em Chromium real sobre o HTML offline HO05 e **inspecionadas visualmente** durante os Checkpoints A–D:

| Arquivo em `reviews/evidence/e5-consolidation-reports/` | Checkpoint / Cenário | Verificação visual efetiva |
|---|---|---|
| [a2-r15-transfer-modal.png](evidence/e5-consolidation-reports/a2-r15-transfer-modal.png) | A2 · R15 Modal `Transferir gestão` | Destino, motivo obrigatório, escopos futuros e prévia explícita de preservação histórica legíveis sem overflow |
| [a3-h14-external-desktop.png](evidence/e5-consolidation-reports/a3-h14-external-desktop.png) | A3 · H14 Visão externa 1440px | `Falta pagar: R$ 0,00` (`A conferir Nine: R$ 50,00`), tabela com `Informado`/`Conferido` e `Saldo R$ 0,00`, CTA `Complementar` |
| [a3-h14-external-mobile.png](evidence/e5-consolidation-reports/a3-h14-external-mobile.png) | A3 · H14 Visão externa 390px | Sem overflow horizontal, mesma clareza contábil e botão `Complementar` legível |
| [a3-h14-nine-central.png](evidence/e5-consolidation-reports/a3-h14-nine-central.png) | A3/D · H14 Central Taxas Nine 1440px | `Devido: R$ 50,00 · Informado (a conferir): R$ 50,00 · Saldo: R$ 50,00`, `Conferir recebimento` primário e `Registrar outro recebimento` no menu `...` |
| [b1-reports-admin-1440.png](evidence/e5-consolidation-reports/b1-reports-admin-1440.png) | B · Relatórios ADMIN Visão geral 1440px | Fidelidade ao `UX-04 R3`, escopo padrão `Artistas full · Nine`, `Todo o histórico e futuro`, `Taxas de equipes recebidas` em `Não se aplica`, síntese `Remuneração própria Nine` separada |
| [b2-reports-modal-1440.png](evidence/e5-consolidation-reports/b2-reports-modal-1440.png) | B · Modal `ORIGEM DO INDICADOR` 1440px | Fiel ao `ux04-r3-modal`: total original, regra, filtros locais, subtotal local, exportação CSV e linhas clicáveis para ficha canônica |
| [b3-reports-mobile-390.png](evidence/e5-consolidation-reports/b3-reports-mobile-390.png) | B · Relatórios Mobile 390px | Sem overflow horizontal, gráfico em barras e distribuição em rosca limpos, cartões 2-col legíveis |
| [b4-reports-external-manager-1440.png](evidence/e5-consolidation-reports/b4-reports-external-manager-1440.png) | B · Relatórios Gestor Externo (Matheus) | Escopo isolado `Visão da equipe` (`Equipe DJ Alexia`, `R$ 8.500,00`), zero vazamento de artistas Nine |
| [b5-reports-seller-personal-1440.png](evidence/e5-consolidation-reports/b5-reports-seller-personal-1440.png) | B · Relatórios Vendedor (Samyr · Comercial) | `Minha visão · Vendedor`, conversão `100,0%` (`5 confirmadas / 1 em aberto`), recorrência autorizada, ranking oculto por padrão, pacote global `Sem base` sem rateio fictício |
| [c1-notifications-nt01-05-1440.png](evidence/e5-consolidation-reports/c1-notifications-nt01-05-1440.png) | C · Central de Notificações NT01–05 1440px | 4 filtros (`Busca`, `Estado`, `Setor`, `Tipo`), pílulas `Urgente`/`Pendente`/`Resolvida` + setor + organização, `Sinal não localizado` e parcelas vencidas/próximas |
| [c2-artist-unavailability-1440.png](evidence/e5-consolidation-reports/c2-artist-unavailability-1440.png) | C · Meus Shows + Disponibilidade Artista 1440px | Valores autorizados reais (`R$ 2.500,00`, `R$ 3.000,00`, sem `R$ 0,00` em pacote global) e painel `Minha disponibilidade (D01)` com histórico |
| [d1-integrated-journey-reports-1440.png](evidence/e5-consolidation-reports/d1-integrated-journey-reports-1440.png) | D · Jornada Integrada nos Relatórios 1440px | `Vendido pela Nine R$ 52.000,01` (10 apres.), `Fee Nine acertado R$ 600,00`, `Taxas recebidas R$ 500,00`, `Remuneração própria Nine R$ 1.100,00` separada de `Recebido R$ 7.000,00` |

### Comparativo explícito com `NINE_UX_STUDY_04_REPORTS_R3.html` (divergências justificadas)
1. **Motor real sobre estado canônico vs base sintética do estudo:** em vez das 1.229 apresentações sintéticas hardcoded do R3, `#relatorios` lê o estado operacional real de HO05 ou da edição técnica (e os 1.200 registros de escala vivem em suíte sintética isolada `e5-reports-scale.test.mjs`).
2. **Escopo inicial institucional (`UX4-Q03`):** o estudo R3 abria em `Todas as operações`; conforme `D07.1`/`UX4-Q03`, a integração funcional inicia em `Artistas full · Nine` (com seletor para `Intermediação externa`, `Acompanhamento externo`, `Todas as externas` e `Todas as operações`) e destaca `Remuneração própria Nine (separada de caixa)`.
3. **Correções de layout sobre o R3:** eliminada a quebra numérica dos KPIs de 6 colunas no desktop (no R3 `R$ 6.012.443,00` quebrava o último `0` para a linha seguinte) e corrigida a navegação em `390px` (no R3 `Artistas` era cortado na borda direita; no shell comum os 9 links quebram em pílulas limpas sem corte).
4. **Visões pessoais e multipapel (`D07.6`):** adicionado alternador de visão no cabeçalho (`Visão institucional Nine` / `Minha visão · Vendedor` etc.) somente para pessoas com papéis acumulados, e controle experimental de compartilhamento agregado do ranking visível exclusivamente ao ADMIN.

---

## 6. Separação Estrita de Natureza (Aceites vs Propostas vs Código vs Testes vs Homologação)

| Camada | O que pertence a esta camada | Situação atual |
|---|---|---|
| **Aceites existentes na fundação (`6effd5aa`)** | `D01`–`D09` aceitos, `D01-DISPONIBILIDADE` (base), `D01-VALOR-MINIMO-ARTISTA`, `D05.5`, `D06.5`, `D07.1`–`D07.6` (direção e privacidade), `S01`–`S102` (observadas retificações), `U3B-R01–R15`, `U3B-H01–H14`, `HARM-C01/C02`, `PF-*` | Respeitados integralmente; nenhuma regra aceita foi revertida |
| **Propostas de UX / `[Proposta lab]`** | Fórmulas detalhadas de `M01`–`M32` em `UX04_METRIC_CATALOG.md`, layout/gráficos `UX-04 R3`, toggle experimental de ranking agregado, rótulos/filtros finos da central `NT01–05`, período inicial `Todo o histórico e futuro` no lab HO05 | Implementados como proposta testável de laboratório — **aguardam validação humana** |
| **Decisões operacionais delegadas neste experimento** | Execução autônoma dos Checkpoints A–D em branch isolada `prototype/e5-consolidation-reports`, manutenção de `ranking` privado por padrão, não-ampliação de acesso histórico em R15 | Executadas estritamente dentro da autorização da missão |
| **Implementado em código** | `teams.mjs`, `artist-profile.mjs`, `r1-artists.mjs`, `r1-finance.mjs`, `settlement-views.mjs`, `domain.mjs`, `views.mjs`, `ux03b-views.mjs`, `reports.mjs`, `reports-views.mjs`, `ux04.css`, `app.mjs`, `build-offline.mjs` e ambos os HTMLs offline | Comitado e publicado em 4 commits atômicos (A, B, C, D) |
| **Verificado por testes automatizados** | `196/196` unitários, `151/151` browser E2E, `108/108` a11y (`0` violações), `92/92` evidência isolada, `3/3` PDF estrutural, determinismo `2×`, upgrade encadeado 4 versões, 12 capturas inspecionadas | **Auditoria técnica concluída no laboratório** |
| **Homologação humana / Portão E5** | Avaliação presencial do operador nas jornadas reais, aprovação de fórmulas/UX de Relatórios, decisão das questões materiais abertas e revisão independente | **PENDENTE — NÃO DECLARADA** |

---

## 7. Questões Materiais em Aberto e Escopo Futuro (E6 / E7 / E8)

Nenhuma política de negócio em aberto foi inventada em código:
1. **`RF-04` (Resultado líquido negativo da carreira):** mantido informativo/explícito sem abatimento automático entre Shows; decisão humana pendente para E6.
2. **Delegação histórica fina após transferência de artista (`R15`):** novo gestor não recebe acesso ao histórico anterior apenas pelo vínculo artístico; eventual exceção explícita por Show/período fica pendente para E6.
3. **Compartilhamento de ranking comercial (`D07.6`):** mantido **privado por padrão ao ADMIN**; toggle experimental agregado depende de aceite humano.
4. **Política de borda D+1 e cadastro em indisponibilidade (`D01-DISPONIBILIDADE`):** mantido bloqueio na confirmação inequívoca com motivo privado oculto na Agenda pública; regras de cadastro de mera consulta, janelas parciais e borda exata de madrugada D+1 aguardam validação humana.
5. **Catálogo fino, destinatários exatos, frequência e canais externos de notificações (`NT01–05`):** e-mail, push, WhatsApp, resumos periódicos e filas pertencem a E6/E7.
6. **`R1-C5`, `E4`, `A01/M03`, segurança real e migração `1.x → 2.0`:** autenticação real, RBAC/projeções server-side, banco transacional, armazenamento de anexos/contratos, integração Google Agenda real e cutover `1.x → 2.0` permanecem integralmente planejados para **E6, E7 e E8**.

---

## 8. Roteiro Curto de Validação Humana por Papel (sobre `nine-shows-demo-ho05.html`)

1. **ADMIN Nine (`Guilherme Duarte`):**
   - Abrir `#equipes` / `#artistas/3` (`DJ Keevin`) → clicar `Transferir gestão` → conferir prévia, destino/motivo e que Shows pré-existentes permanecem na equipe histórica (**R15**).
   - Abrir `#financeiro/taxas` → conferir separação entre `Conferir recebimento` (primário) e `Registrar outro recebimento` (no menu `...`) quando há declaração integral (**H14**).
   - Abrir `#relatorios` → conferir padrão `Artistas full · Nine`, alternar para `Todas as externas` (verificar `Fee Nine` virar `Não se aplica` sem quebrar gráfico — **UX4-Q01**), clicar KPI vs `Ver registros ›` (modal + drill-down `#show/...` preservando filtros), testar horizonte futuro `Próximos 12 meses` (**UX4-Q04**), exportar CSV e alternar o seletor multipapel `Minha visão · Vendedor`.
   - Abrir `#notificacoes` → testar filtros `Setor`, `Tipo` e `Estado`, confirmar que `Marcar todas como lidas` não baixa pendências operacionais (**H12 / NT01–05**).
2. **Gestor Externo (`Matheus Alves` — ativar acesso em `#pessoas` → `Equipe DJ Alexia`):**
   - Em `#pessoas` / `#equipes` com equipe multiartista, confirmar que gestor restrito só edita artistas do seu escopo sem remover vínculos alheios (**R14**).
   - No Financeiro do Show com Taxa Nine declarada integralmente (e mesmo marcada `Não localizado`), confirmar `Falta pagar: R$ 0,00`, `A conferir Nine` separado e CTA `Complementar` (**H14**).
   - Em `#relatorios`, confirmar isolamento estrito à `Equipe DJ Alexia` (sem artistas ou dados Nine).
3. **Vendedor (`Samyr` vs `Peterson`):**
   - Em `#relatorios`, confirmar apenas carteira e comissões próprias, conversão `D07.5` e ranking oculto por padrão (e, se ADMIN ligar o toggle experimental, somente agregado sem drill-down em colegas).
   - Na `#agenda`, confirmar que indisponibilidade declarada por artista aparece apenas como `Indisponível`, sem exibir o motivo pessoal.
4. **Artista (`DJ Aimi` — ativar acesso em `#pessoas`):**
   - Em `#meus-shows`, declarar e remover uma indisponibilidade em data livre (**D01-DISPONIBILIDADE / S82**), tentar bloquear data com Show já confirmado (confirmar recusa sem cancelar o Show) e conferir `Valor autorizado` sem `R$ 0,00` artificial.
   - Em `#relatorios`, confirmar distinção clara entre carreira fechada (definitivo) e provisória (em andamento), sem visão de Fee Nine ou outros artistas.
5. **Produtor (`Pizza`) e Financeiro (`Gertrudes`):**
   - Em `#relatorios` e `#notificacoes`, confirmar escopo restrito às suas atribuições, desaparecimento imediato de pendências após ação factual e corte imediato ao revogar o acesso em `#pessoas`.
6. **Celular (`390px`):**
   - Validar `#relatorios`, `#notificacoes`, `#financeiro/<show>` externo (**H14**) e `#agenda` sem overflow horizontal nem perda de ações.

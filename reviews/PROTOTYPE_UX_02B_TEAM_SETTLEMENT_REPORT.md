# Nine Shows 2.0 · Relatório Consolidado da Missão PF-I08–13 (`prototype/e5-ux02b-team-settlement`)

- **Repositório:** `raphagui/nine-shows-v2`
- **Fundação documental:** `docs/preproduction-foundation` (checkpoint `22a122664a744e624d8c04c3344b12b45ac5290e`)
- **Base funcional exclusiva:** `011dc43d3b01642cfd872d8fa64e8a593728b2d0` (`prototype/e5-ux02b-integrated-guards`)
- **Branch alvo:** `prototype/e5-ux02b-team-settlement`
- **Direção de produto preservada:** *Nine Shows é uma ferramenta de organização operacional e financeira, não um sistema bancário. A complexidade permanece na engenharia.*
- **Status de homologação:** **Não homologado** (aguarda revisão independente do ChatGPT e nova avaliação operacional humana).

---

## 1. Resumo Executivo

A missão PF-I08–13 preservou integralmente o primeiro aceite humano completo no fluxo unitário (`PF-H14`), resolveu o bloqueio dos pacotes mistos com custódia cruzada por meio de repasses declaratórios entre equipes (`PF-I11`), trouxe o cadastro contextual de Pix para a própria mesa de pagamentos (`PF-I12`), fechou as pendências técnicas de integridade histórica, cobertura de atualização e conflito escopo/snapshot (`PF-I08`, `PF-I09`, `PF-I10`), entregou os acabamentos focais observados na avaliação humana (`PF-I13`) e restaurou o funcionamento completo dos scripts `npm run evidence` (`92/92` avaliações, `0` violações) e `npm run test:pdf` (`3/3` PDFs verificados estruturalmente via parser nativo PDF 1.4).

Todo o visual aprovado (**UX-01-A**, **Harmonia Comercial**, **Produção R2/R2.1** e **Novo Show**) foi mantido intacto, sem criação de módulo bancário, novas abas globais, login, página inicial, equipes, gestores ou antecipação funcional de UX-03B.

---

## 2. Matriz de Cobertura (PF-I08–13, `evidence` e PDF)

| Item | Causa / objetivo atendido | Principais arquivos | Provas automatizadas |
|---|---|---|---|
| **PF-I08** | Impedir uso retroativo de versões futuras de perfil em Shows antigos confirmados: `HO05_SCHEMA_VERSION = 3`; `upgradeHo05State()` filtra `artistProfiles` estritamente a versões contemporâneas (`v.at <= evAt`), nunca usa `.at(-1)` posterior e nunca infere `payer` a partir de `evHolder`, preservando `legacyGap: true` para lacunas reais. | `prototype/src/ho05-demo.mjs` | `pf-team-settlement.test.mjs` (`PF-I08`); `pf-guards.test.mjs` (`PF-I04`). |
| **PF-I09** | Eliminar risco de falso positivo silencioso em testes de atualização: corrigido SHA completo `0d30cef1329a1a46f552c6f3bfefa11452d4926f`, removido `catch { return; }`, exigido `oldHtml.length > 100000` e `oldHtml !== newHtml`, com log explícito dos artefatos carregados. Adicionado teste de retomada real de Show **confirmado** anterior (com custo já pago) até fechamento e PDF sem reset a partir de `011dc43` e `a9e96c5`. | `prototype/tests/pf-guards.browser.test.mjs`, `prototype/tests/pf-team-settlement.browser.test.mjs` | `browser.log` (`[PF-I09]` e `[PF-I09-RESUME]`, 4 upgrades reais sem reset). |
| **PF-I10** | Investigado e **confirmado** o conflito entre `confirmedEconomicSnapshot` e `changeScopes()` quando `economicTerms` estava vazio (`termsOf()` priorizava o snapshot antigo e ignorava a nova responsabilidade). Corrigido: `changeScopes()` lê o escopo efetivo (`prior?.scope ?? snap?.scope ?? show.financeScope`), grava versão explícita em `economicTerms` sem transferir fatos nem alterar histórico e bloqueia mudança silenciosa em Show já fechado. | `prototype/src/artist-profile.mjs` | `pf-team-settlement.test.mjs` (`PF-I10`: `internal -> external -> internal` + bloqueio em Show fechado). |
| **PF-I11** | Separação limpa entre valor do acordo, valor de cada Show, custódia efetiva e repasses declaratórios entre equipes no mesmo acordo (`deal.teamTransfers`, `dealTeamPosition()`, `saveTeamTransfer()`, `undoTeamTransfer()`). Aproveitamento automático de depósitos já registrados ao definir valores individuais depois (`prices` + `canAutoDistributeDeal()` + `autoAttributeEntry()` simétrico); pergunta contextual de 1 clique `"R$ 5.000,00 é tudo cachê?"` (`composition-all-fee`); reconhecimento real do repasse `external_to_internal` para disponibilidade de Fee próprio e fechamento; preservação do total comercial sem duplicidade; aviso persistente D05.5 (`[data-deal-outbound-notice]`) quando a Nine tem valor de terceiros a repassar mesmo após fechamento individual; zero etapa extra quando cada equipe recebe sua parte; suporte a parciais, data editável, idempotência, correção/estorno auditado, guarda de excesso, permissões e escopo de sinal restrito. | `prototype/src/settlement.mjs`, `prototype/src/receipts.mjs`, `prototype/src/settlement-commands.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs`, `prototype/src/styles.css` | `pf-team-settlement.test.mjs` (Cenários A, B, C, parcial, retry, excesso, estorno pós-fechamento, permissões, sinal restrito); `pf-team-settlement.browser.test.mjs` (Jornadas B1, B2, B3). |
| **PF-I12** | Botão visível `Cadastrar Pix` diretamente na mesa de pagamentos para todos os beneficiários sem Pix cadastrado (Fee, comissão, carreira e equipe/despesas), sem obrigar o menu de pagamento parcial. Modal `quick-pix` atualiza o cadastro existente por ID (reutilizável em novos Shows, sem duplicar pessoa), distinguindo `Salvar Pix` (que **nunca** baixa pagamento sozinho) de `Salvar Pix e marcar pago` (operação atômica explícita). Pagamento por outro meio sem Pix preservado; guarda de Pix divergente (`destinationChanged`) mantida apenas quando já existia destino anterior conhecido (`Boolean(right.destination)`). | `prototype/src/settlement.mjs`, `prototype/src/settlement-commands.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs`, `prototype/src/styles.css` | `pf-team-settlement.test.mjs` (`PF-I12`); `pf-team-settlement.browser.test.mjs` (Jornada A: Guilherme Duarte sem Pix + reuso em 2º Show + Gertrudes paga por outro meio); `pf-fix.test.mjs` & `pf-integrated.test.mjs` (`PF-C01a`/`PF-L02` preservados). |
| **PF-I13** | Simplificação dos modais de sinal e recebimento: bloco manual (`[data-other-account-details]`) oculto no fluxo Nine comum até selecionar *Recebido em outra conta*; seletor `Parcela` oculto quando `account.installments.length === 0`. Correção dos indicadores gerais em `financeIndex()`: exibe subtotais legítimos conhecidos com contagem honesta de Shows sem valor individual ou com apuração pendente, preservando `R$ 0,00` quando não há Shows internos (`U5`) e explicitando `Acordos completos na seleção (N pacote(s))` e eventual pendência de repasse. | `prototype/src/production-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs` | `pf-team-settlement.test.mjs` (`PF-I13`); `pf-team-settlement.browser.test.mjs` (Jornadas A e B1); `r1.test.mjs` (`U5` preservado). |
| **`npm run evidence`** | Corrigido seletor legado pré-UX-01-A em `cmd()` (`tr.line, [data-receipt]` e `[data-command="attribute"], [data-command="p03-attribute-menu"]`) mantendo todas as checagens de layout, modais, axe-core e cálculos financeiros, sem sobrescrever `reviews/evidence/p03-r1/`. | `prototype/tests/settlement-evidence.mjs` | `logs/evidence.log` (**92 avaliações · 0 violações**). |
| **`npm run test:pdf`** | Adicionado parser estrutural nativo de PDF 1.4 (`inspectPdfStructure`) quando Poppler (`pdfinfo`/`pdftoppm`) retorna `ENOENT` no Windows: valida cabeçalho `%PDF-1.x`, `xref`, `startxref`, `%%EOF`, páginas, decodificação WinAnsi, acentos, valores, privacidade, 52 itens longos e margens de todas as palavras. | `prototype/tests/settlement-pdf.mjs` | `logs/pdf.log` (**3/3 PDFs verificados estruturalmente**; limitação de rasterização `pdftoppm` declarada). |

---

## 3. Resultados das Jornadas Obrigatórias (UI Real, Zero Injeção de Estado)

### Jornada A · Preservação do Sucesso Humano Unitário + Pix Contextual (`PF-H14`, `PF-I12`, `PF-I13`)
- **Cenário:** DJ Aimi — *Prêmio Multishow*, criado pelo Comercial por `Guilherme Duarte` (`admin`, vendedor inicialmente sem Pix no seed HO05):
  - Contratado: **R$ 2.500,00** · Sinal: **R$ 800,00** · Parcelas previstas: **R$ 1.500,00** e **R$ 1.000,00**.
  - Recebimentos efetivos: **R$ 800,00** (sinal) + **R$ 700,00** (saldo abatido da 1ª parcela) + **R$ 1.000,00** (2ª parcela) = **R$ 2.500,00** (`Recebido integralmente`).
  - Custos de Produção: **R$ 433,00** (`Pizza R$ 150,00` + `Lourenço R$ 150,00` + `Translado Ensaio Norte R$ 100,00` + `Gertrudes R$ 33,00`, sem Pix).
  - Fee Nine Shows (10%): **R$ 250,00** (`Acerto interno`, sem saída bancária) · Comissão Guilherme Duarte (10%): **R$ 250,00**.
  - Resultado da Carreira: **R$ 1.567,00** → **DJ Aimi R$ 940,20** (60%), **Bruno Cardoso R$ 313,40** (20%), **Nine Music R$ 313,40** (20%).
- **Validações confirmadas pela UI:**
  - Modal *Conferir sinal* ocultou detalhes manuais enquanto *Na Nine Shows* estava selecionado (`PF-I13`).
  - Lista *Financeiro* exibiu subtotais legítimos (`Subtotal de N Shows · M sem valor individual`) em vez de colapsar para *A definir*.
  - Botão visível `Cadastrar Pix` exibido diretamente na linha de `Guilherme Duarte` (comissão) e de `Gertrudes` (despesa).
  - `Salvar Pix` salvou `GUILHERME-PIX-ENSAIO` sem baixar pagamento automaticamente; em seguida `Marcar pago` quitou a comissão em 1 clique.
  - Despesa de R$ 33,00 de `Gertrudes` quitada por outro meio (*Registrar com outros dados → Outro meio*) sem exigir Pix.
  - Fechamento concluído e PDF válido baixado (`%PDF-`); novo Show posterior de `Guilherme Duarte` reutilizou automaticamente `GUILHERME-PIX-ENSAIO` sem duplicar cadastro.

### Jornada B · Pacote Misto R$ 20.000 (Jhow R$ 5.000 Nine / DJ Alexia R$ 15.000 Externa — `PF-H15`, `PF-I11`)
- **B1 — Ordem exata do teste humano (externa recebe R$ 20.000 antes dos preços individuais):**
  1. Venda global **R$ 20.000,00** no Comercial sem discriminação individual e sem parcelas (`Réveillon Central SP`), confirmada com sinal de **R$ 5.000,00**.
  2. No Financeiro, confirmação do sinal **R$ 5.000,00** (sem seletor vazio de *Parcela*) e registro de **Outro depósito R$ 15.000,00**, ambos recebidos pela equipe externa (`Contratado R$ 20.000,00 · Recebido do contratante R$ 20.000,00 · Saldo R$ 0,00`).
  3. Somente depois, definição única dos valores individuais (**Jhow R$ 5.000,00** / **DJ Alexia R$ 15.000,00**): os depósitos já existentes foram aproveitados automaticamente sem exigir `Distribuir recebimentos` nem alterar a origem externa.
  4. Composição resolvida em 1 clique no prompt contextual `"R$ 5.000,00 é tudo cachê?"` → `"Sim, tudo é cachê"`.
  5. Custos do Jhow lançados totalizando **R$ 1.073,29** (`300,00 + 300,00 + 300,00 + 68,92 + 71,37 + 33,00`), resultando exatamente em:
     - **Fee Nine Shows (10%):** R$ 500,00 (bloqueado antes do repasse com mensagem clara *Aguarda repasse da equipe externa*).
     - **Comissão Samyr (10%):** R$ 500,00.
     - **Resultado da Carreira:** **R$ 2.926,71** → **Nine Music R$ 1.463,36** (50%), **Jhow R$ 1.170,68** (40%), **GP da ZL R$ 292,67** (10%) — soma exata ao centavo (`1.463,36 + 1.170,68 + 292,67 = 2.926,71`).
  6. Confirmação do repasse recebido da equipe externa em duas parcelas reais (**R$ 2.000,00** + **R$ 3.000,00** = **R$ 5.000,00**): o total comercial recebido do contratante permaneceu **R$ 20.000,00** (jamais R$ 25.000,00), a disponibilidade do Fee próprio foi liberada, todos os pagamentos foram baixados em 1 clique cada e o fechamento individual do Jhow foi concluído com emissão de PDF válido (`%PDF-`).
- **B2 — Cenário inverso (Nine recebe R$ 20.000 → repasse de R$ 15.000 à equipe externa + D05.5):**
  - Receita e saldo do Jhow mantidos em **R$ 5.000,00** (Carreira **R$ 4.000,00** sem custos); **R$ 15.000,00** segregados explicitamente em `Valor de terceiros em trânsito no caixa Nine` e no card `Repasses entre equipes` (`A repassar: R$ 15.000,00`).
  - Após fechamento individual do Jhow e emissão do PDF, a pendência do acordo permaneceu visível conforme **D05.5** (`Pendência do acordo: ainda há R$ 15.000,00 de terceiros no caixa Nine a repassar para DJ Alexia`).
  - Registrar o repasse realizado de **R$ 15.000,00** zerou a pendência sem criar custo de carreira, sem alterar o total comercial e sem reabrir o Show já fechado do Jhow.
- **B3 — Recebimentos separados (Nine R$ 5.000 + Externa R$ 15.000):**
  - Nenhuma etapa ou card adicional de repasse exibido (`[data-team-transfers]` ausente).

### Jornada C · Integridade, Atualização Real sem Reset e Regressão (`PF-I08–10`)
- **Atualização real sem reset (`PF-I09`):**
  - `pf-team-settlement.browser.test.mjs`: criados, confirmados e pagos custos (R$ 200,00) em Shows reais nos HTMLs históricos de `011dc43d3b01642cfd872d8fa64e8a593728b2d0` (`941.334` chars) e `a9e96c573a0d85a814a0375fce24fd966082eecf` (`893.013` chars); atualização in-place para o novo `nine-shows-demo-ho05.html` (`982.328` chars) sem limpar `localStorage`; idempotência após 2 recargas (`ho05SchemaVersion === 3`); retomada do mesmo Show antigo preservando o pagamento pré-upgrade e fechamento até PDF.
  - `pf-guards.browser.test.mjs`: upgrades reais comprovados a partir de `0d30cef1329a1a46f552c6f3bfefa11452d4926f` (`865.462` chars) e `a9e96c573a0d85a814a0375fce24fd966082eecf` (`893.013` chars), com backup único e fechamento de novo Show.
- **Guardas negativas e variantes verificadas (`pf-team-settlement.test.mjs` + regressão integral):**
  - `PF-I08`: edição posterior do perfil do artista (Fee 20%) nunca retroage a Show legado confirmado antes, nem infere pagador a partir de `evHolder`.
  - `PF-I10`: `changeScopes()` atualiza `termsOf()` em Show com snapshot sem `economicTerms` e bloqueia alteração silenciosa em Show fechado.
  - `PF-I11` negativo/variantes: repasse parcial + idempotência por `requestId` + bloqueio de excesso sobre saldo pendente + estorno auditado pós-fechamento acionando `financialReview` + bloqueio de perfil sem alçada (`samyr`, `ph`) + sinal com escopo restrito somente à DJ Alexia não gera crédito/repasse indevido ao Jhow.
  - Regressão preservada integralmente: `PF-C01..11`, `PF-I01..07`, `PF-L01..02`, `PF-H06`, `HARM`, `Produção R2/R2.1`, `P03-R1 G0-1..G0-5` e `R5.2`.

---

## 4. Métricas de Esforço Operacional (Antes vs. Depois)

| Fluxo operacional (após confirmação comercial) | Antes (`011dc43` / 3ª avaliação humana) | Depois (`PF-I08–13`) |
|---|---:|---:|
| **Pacote misto 20k recebido pela externa (H15 · Jhow 5k / Alexia 15k)** | | |
| Redefinições fictícias de origem / redistribuições manuais pós-preço | Bloqueado (exigia alterar origem ou distribuir cada depósito) | **0** (depósitos aproveitados automaticamente ao salvar 5k/15k) |
| Cliques para definir composição quando global é 100% cachê | Abrir modal de termos + preencher cachê/logística + motivo | **1 clique** (`Sim, tudo é cachê`) |
| Interações para reconhecer repasse real de R$ 5.000 | **Impossível** (Fee e fechamento permanentemente bloqueados) | **1 modal** (`Confirmar repasse recebido`, valor pré-preenchido) |
| Cliques para pagar cada item + fechar Jhow + PDF | Bloqueado | **1 clique por item** + **1 fechamento** → PDF |
| **Unitário Aimi 2.500 com vendedor sem Pix (H14 · Prêmio Multishow)** | | |
| Acessos ao submenu de pagamento parcial para cadastrar Pix | 1 submenu (`...` → *Registrar pagamento parcial*) | **0** (botão `Cadastrar Pix` visível na própria linha) |
| Ações para cadastrar Pix e quitar vendedor | Submenu parcial + digitar valor integral + chave | **1 modal** (`Salvar Pix` + `Marcar pago`, ou 1 ação atômica `Salvar Pix e marcar pago`) |
| Reuso da chave Pix em Show seguinte do mesmo vendedor | Manual / sujeito a inconsistência | **0 ações** (herdado automaticamente pelo ID de cadastro) |
| **Recebimentos em Show unitário Nine** | | |
| Campos de exceção / parcela vazia expostos no modal comum | Rótulo *escolher manualmente* + select *Parcela* vazio | **0** (ocultos quando não pertinentes) |

---

## 5. Logs Reais e Verificação dos Artefatos Offline

Todos os logs completos estão versionados em `reviews/evidence/ux02b-team-settlement/logs/`:

| Verificação | Comando | Resultado Real | Log |
|---|---|---|---|
| **Build offline determinístico (2×)** | `npm run build:offline` & `npm run build:offline:demo` | **PASS** · SHA-256 idênticos nas 2 execuções · `0` bytes CR · `0` vazamentos HO05 no técnico | `logs/build-determinism.log` |
| **Testes unitários (17 suítes)** | `npm test` | **PASS · 148 / 148** (`0` falhas · `3,84s`) | `logs/unit.log` |
| **Regressão Playwright (13 suítes)** | `npm run test:browser` | **PASS · 128 / 128** (`0` falhas · `6m40s` · 4 upgrades reais `[PF-I09]` comprovados) | `logs/browser.log` |
| **Acessibilidade (axe-core)** | `npm run test:a11y` | **PASS · 0 violações** em todas as telas e viewports (`1440`, `1024`, `390`, `320`) | `logs/a11y.log` |
| **Script de evidências P03-R1** | `npm run evidence` (`P03_EVIDENCE` isolado em scratch) | **PASS · 92 avaliações · 0 violações** (evidências históricas `reviews/evidence/p03-r1/` preservadas intactas) | `logs/evidence.log` |
| **Verificação estrutural de PDF** | `npm run test:pdf` (`P03_EVIDENCE` isolado em scratch) | **PASS · 3 / 3 PDFs** (`demonstrativo-artista` 1 pág. / 111 palavras, `demonstrativo-longo` 5 págs. / 883 palavras, `veredas-r1` 1 pág. / 122 palavras) via parser nativo PDF 1.4 | `logs/pdf.log` |
| **Responsividade (6 viewports × 4 rotas)** | `320×640`, `390×844`, `768×1024`, `1024×768`, `1366×680`, `1440×900` | **PASS · 24 / 24 com `overflow=0px`** | `logs/visual-layout-check.log` |

### Hashes SHA-256 dos Artefatos Offline (2× Determinísticos)
- `prototype/offline/nine-shows-p03-r1.html` (`958.511` bytes, `0` CR, `0` vazamentos HO05):  
  `23F3CDD0F1020B40C7168982EB3406C4E08A470F68FEFE1805481D4161CC7BB3`
- `prototype/offline/nine-shows-demo-ho05.html` (`982.386` bytes, `0` CR):  
  `08EA3F89698D3D9F161C292D97EAB70B92FDD05A97506AE4747DA9CE632B3858`

---

## 6. Evidências Visuais Inspecionadas

Todas as 9 capturas em `reviews/evidence/ux02b-team-settlement/` foram abertas e inspecionadas visualmente antes do commit:

1. `01-i13-financeiro-subtotais-1440x900.png` — Lista *Financeiro* com subtotais legítimos (`Subtotal de 5 Shows · 2 sem valor individual`, `Subtotal conhecido · 3 com apuração pendente`) e legenda clara `Acordos completos na seleção (1 pacote)`.
2. `02-jornada-a-pix-contextual-mesa-1366x680.png` — Mesa de pagamentos UX-01-A do *Prêmio Multishow* (`1366×680`) exibindo botões visíveis `Cadastrar Pix` nas linhas de `Guilherme Duarte` e `Gertrudes`.
3. `03-jornada-a-modal-cadastrar-pix-1366x680.png` — Modal `Cadastrar Pix` em `1366×680` com botões distintos `Salvar Pix` e `Salvar Pix e marcar pago (R$ 250,00)` inteiramente visíveis sem corte.
4. `04-jornada-a-aimi-fechado-pdf-1366x680.png` — *Prêmio Multishow* fechado (`Fechamento concluído`, `Ver demonstrativo PDF`), partilha exata `940,20 / 313,40 / 313,40`, `GUILHERME-PIX-ENSAIO` aplicado e `Gertrudes` paga por outro meio sem Pix.
5. `05-jornada-b-composicao-e-repasse-pendente-1366x680.png` — *Réveillon Central SP* pós-definição `5.000/15.000` exibindo prompt contextual `"R$ 5.000,00 é tudo cachê?"`, card `Repasses entre equipes` (`Contratante quitado · A receber da equipe externa: R$ 5.000,00`), ação `Confirmar repasse recebido` e pendência de fechamento agrupada.
6. `06-jornada-b-modal-confirmar-repasse-1366x680.png` — Modal `Confirmar repasse recebido` (`1366×680`) com saldo sugerido (`5.000,00`), data editável, contraparte `DJ Alexia` e botão `Confirmar repasse` visível no rodapé fixo.
7. `07-jornada-b-jhow-pos-repasse-fechado-1440x900.png` — *Réveillon Central SP* (Jhow) fechado após repasse real de R$ 5.000: `Recebido R$ 5.000,00 (via repasse)`, `Pago registrado R$ 4.500,00 (+ R$ 500,00 Fee próprio acertado)`, custos `R$ 1.073,29`, carreira `R$ 2.926,71` (`1.463,36 / 1.170,68 / 292,67`) e `Ver demonstrativo PDF`.
8. `08-jornada-b-inverso-d055-1366x680.png` — Variante inversa (Nine recebeu R$ 20.000) com Jhow fechado individualmente (Recebido `R$ 5.000,00`, Carreira `R$ 4.000,00`), trânsito de terceiros segregado (`R$ 15.000,00`) e aviso persistente **D05.5** (`Pendência do acordo: ainda há R$ 15.000,00 de terceiros no caixa Nine a repassar para DJ Alexia`).
9. `09-mobile-390x844-repasse-pendente.png` — Responsividade mobile `390×844` do fluxo de composição + repasse pendente + fechamento agrupado, sem overflow horizontal (`0px`).

---

## 7. Limitações e Fronteiras Preservadas

- **Sem homologação humana declarada:** aguarda revisão independente do ChatGPT e validação livre por operadores.
- **Rasterização visual de PDF (`pdftoppm` / Poppler):** os binários do Poppler (`pdfinfo`, `pdftotext`, `pdftoppm`) não estão instalados neste host Windows. Para compensar estruturalmente sem omitir a limitação, `npm run test:pdf` agora valida via parser PDF 1.4 nativo a integridade estrutural (`xref`/`%%EOF`), contagem de páginas, texto decodificado WinAnsi, valores, acentos, privacidade e coordenadas dentro das margens em todos os 3 PDFs; a verificação por rasterização de imagem (`pdftoppm`) continua pendente de um ambiente com Poppler instalado.
- **Escopo estritamente preservado:** nenhuma tela ou fluxo de login, página inicial por perfil, equipes, gestores, notificações ou integração funcional UX-03B foi implementado nesta branch; nenhuma nova política de taxas externas, compensação entre Shows ou integração bancária foi criada; sem PR, merge, deploy, escolha de stack definitiva ou acesso à versão 1.x.

---

## 8. Roteiro Humano Curto (Orientado a Tarefas)

Abra `prototype/offline/nine-shows-demo-ho05.html` diretamente no navegador (sem precisar reiniciar a demonstração caso já tenha dados da rodada anterior):

1. **Atualização preservando Shows antigos:** confirme que os Shows já criados continuam acessíveis sem perda de pagamentos anteriores e que podem ser retomados normalmente.
2. **Unitário com Pix ausente (ex.: DJ Aimi, R$ 2.500):** crie um Show usando um vendedor sem Pix (como `Guilherme Duarte`), lance custos e recebimentos (ex.: sinal R$ 800 em plano 1.500 + 1.000) e na mesa de *Pagamentos* use o botão `Cadastrar Pix` diretamente na linha do beneficiário; verifique que salvar a chave não baixa o pagamento sozinho e depois conclua pagamentos, fechamento e PDF. Teste também pagar uma despesa sem Pix por outro meio.
3. **Pacote misto recebido pela equipe externa (ex.: Jhow + DJ Alexia, R$ 20.000 global):** crie o pacote com valor global R$ 20.000 sem discriminar inicialmente; registre os recebimentos (R$ 5.000 + R$ 15.000) pela equipe externa; somente depois informe R$ 5.000 para Jhow e R$ 15.000 para DJ Alexia; confirme a composição (*Sim, tudo é cachê*), lance custos do Jhow, registre o repasse recebido de R$ 5.000 (inteiro ou parcial) e conclua o fechamento individual com PDF, verificando que o recebido do contratante continua R$ 20.000.
4. **Pacote misto recebido pela Nine (inverso):** repita com os R$ 20.000 entrando na Nine, confira o destaque de R$ 15.000 de terceiros a repassar fora da receita do Jhow, feche o Show do Jhow e confirme que a pendência de repasse do acordo continua visível até registrar o repasse realizado à equipe externa.

# Nine Shows 2.0 · Relatório Consolidado da Missão PF-I01–07 (`prototype/e5-ux02b-integrated-guards`)

- **Repositório:** `raphagui/nine-shows-v2`
- **Fundação documental:** `docs/preproduction-foundation` (checkpoint `668e6856e245cf86276a12c7511bc3ac97a3b8c3`)
- **Base funcional exclusiva:** `a9e96c573a0d85a814a0375fce24fd966082eecf` (`prototype/e5-ux02b-integrated-flow`)
- **Branch alvo:** `prototype/e5-ux02b-integrated-guards`
- **Princípio aplicado:** *A complexidade pertence à engenharia, não ao usuário.*
- **Status de homologação:** **Não homologado** (aguarda revisão independente do ChatGPT e nova avaliação operacional humana).

---

## 1. Resumo Executivo

A missão PF-I01–07 eliminou as causas-raiz de bloqueio e fricção reproduzidas na segunda avaliação operacional, preservando integralmente o design aprovado (UX-01-A, Harmonia Comercial, Produção R2/R2.1 e Novo Show) e todas as guardas legítimas do domínio:

1. **Atualização segura sem reset (`PF-I04`)** validada contra os artefatos reais das versões anteriores `0d30cef` (`PF-ordinary`) e `a9e96c5` (`PF-integrated`): grava backup pré-upgrade uma única vez, recupera defaults legítimos sem sobrescrever escolhas explícitas (`0`, `'0'`, `null`) nem retroagir taxas em Shows já confirmados, e mantém idempotência após múltiplas reaberturas.
2. **Condições congeladas na confirmação (`PF-I03`)**: confirmar um Show congela seu snapshot econômico vigente (`confirmedEconomicSnapshot`), de modo que alterações futuras no perfil ou carreira do artista afetam somente novas vendas e nunca modificam silenciosamente Shows anteriores.
3. **Integridade de sinal e distribuição (`PF-I01`, `PF-I02`)**: sinal acima da 1ª parcela abate o excedente nas parcelas seguintes e limita a baixa ordinária ao saldo aberto do acordo (preservando excedente explícito via *Outro depósito*); a distribuição automática nunca sobrescreve atribuições parciais anteriores, recusa adivinhar saldos ambíguos e opera de forma atômica.
4. **Recebimentos em linguagem natural (`PF-I05`)**: Show unitário Nine com destino conhecido confirma em gesto único sem seleção manual de titular nem conferência posterior; pacotes mistos oferecem opções claras (*Na Nine Shows*, *Na equipe externa*, *Dividido entre as equipes*, *Ainda não sei*) sem pré-selecionar Nine quando ambíguo; divisão real registra fatos vinculados sem duplicar o total comercial; resumo financeiro distingue *Recebido do contratante*, *Recebido na Nine* (somente `book === 'internal' && holder === 'nine-organization'`), *Recebido pela equipe externa*, *A confirmar* e *Valor de terceiros em trânsito no caixa Nine*; recebimentos pendentes antigos contam com conferência agrupada única; salvar sem alterações (no-op) ou complementar lacuna nunca exige motivo artificial.
5. **Fechamento agrupado e acabamento focal (`PF-I06`, `PF-I07`)**: pendências de fechamento agrupadas pela causa real em linguagem operacional (sem repetir *"prévia, direito e fatos"* por beneficiário); `Atribuir preço` oculto em Artistas quando os valores individuais do pacote já estão definidos (mantendo revisão autorizada no menu contextual); aviso de cachê abaixo do mínimo posicionado diretamente na seção *Negociação* da ficha comercial; controles de rodapé (`.r1-settings`) padronizados com os tokens visuais aprovados.

---

## 2. Matriz de Cobertura PF-I01–07

| Item | Escopo implementado | Principais arquivos | Provas automatizadas |
|---|---|---|---|
| **PF-I04** | `HO05_SCHEMA_VERSION = 2`, `HO05_STORAGE.backupKey`, `upgradeHo05State()` idempotente e não destrutivo, wired em `init-ho05.mjs` / `runtime-config.mjs` / `app.mjs`. Edição técnica (`r1Seed`) isolada. | `src/ho05-demo.mjs`, `src/init-ho05.mjs`, `src/runtime-config.mjs`, `src/app.mjs` | `pf-guards.test.mjs` (I04 unit + isolamento técnico); `pf-guards.browser.test.mjs` (upgrade real via UI a partir de `0d30cef` e `a9e96c5` sem reset + backup 1× + 2× reload + fechamento novo Show). |
| **PF-I03** | `captureConfirmedEconomicSnapshot()` em `addEvidence()`, priorizado em `inheritedTerms()` e `receiptHolder()`. Edição de `defaultFee`/`defaultCommission` autorizada em `#artistas -> Responsabilidades` valendo apenas para novas vendas. | `src/domain.mjs`, `src/economics.mjs`, `src/receipts.mjs`, `src/artist-profile.mjs`, `src/r1-artists.mjs` | `pf-guards.test.mjs` (I03 10%→20% e carreira v2 sem retroagir); `pf-guards.browser.test.mjs` (Jornada A 5%/10% e Jornada C 10%→20% pela UI). |
| **PF-I01** | Abatimento derivado de excedente do sinal nas parcelas abertas + teto `payable = min(installment.remaining, deal.remaining)` em `accountReceipts()` e `markReceived()`. Excedente explícito preservado via *Outro depósito*. | `src/receipts.mjs`, `src/r1-finance.mjs` | `pf-guards.test.mjs` (sinal R$ 700 em 500/1.000 → saldo 800, bloqueio de 1.000, excedente explícito +50); `pf-guards.browser.test.mjs` (Jornada C UI). |
| **PF-I02** | `suggestReceiptDistribution()` parte das atribuições existentes sem sobrescrevê-las e só preenche saldo não atribuído quando inequívoco; `canAutoDistributeDeal()`; `distributeDealReceipts()` atômico (clone-then-commit). | `src/settlement.mjs`, `src/r1-finance.mjs` | `pf-guards.test.mjs` (atribuição parcial 1.000/2.000 de 4.000 preservada intacta diante de 1.000 ambíguo; conclusão exata ao entrar saldo de 9.000). |
| **PF-I05** | Escolhas naturais de destino em `destinationChoicesBlock()`, `saveSplitReceipt()` (sem duplicar comercial), `confirmReceiptOriginsBatch()` (somente pendentes), `autoAttributeEntry()` (match inequívoco + trânsito explícito), `operationalHolders()` (remove equipe de produção da titularidade), segregação estrita em 4 faixas (`Recebido na Nine` exige `internal` + `nine-organization`), no-op sem motivo. | `src/receipts.mjs`, `src/production-views.mjs`, `src/r1-finance.mjs`, `src/app.mjs`, `src/styles.css` | `pf-guards.test.mjs` (split, batch, recusa em lote de já confirmados, `internal` sem titular fora do caixa Nine, no-op sem motivo); `pf-guards.browser.test.mjs` (Jornadas A, B1, B2, B3); `pf-integrated.browser.test.mjs` (J1–J4); `r1.browser.test.mjs` (G0-1..G0-5). |
| **PF-I06** | Pendências de fechamento agrupadas pela causa real em linguagem operacional (*Confirme o sinal...*, *Confirme onde o dinheiro entrou...*, *Ainda existem N pagamentos pendentes...*, *Defina o cachê e a logística...*), mantendo C05 (Fee próprio acertado sem transferência fictícia) e fechamento/PDF independente por apresentação. | `src/r1-finance.mjs` | `pf-guards.test.mjs` (I06); `pf-guards.browser.test.mjs` (Jornadas A, B1, B3); `pf-fix.browser.test.mjs` (Baile Horizonte). |
| **PF-I07** | `artistIndex()` oculta `Atribuir preço` quando todos os Shows ativos do pacote já possuem valor individual (mantendo *Revisar valores do pacote* no menu `...`); `minimumNoticeHtml()` posicionado em `.deal-panel` (*Negociação*) em `detailView()`; botões de `.r1-settings` estilizados com tokens aprovados. | `src/r1-artists.mjs`, `src/views.mjs`, `src/app.mjs`, `src/styles.css` | `pf-guards.test.mjs` (I07); `pf-guards.browser.test.mjs` (Jornada B1 + I07); `settlement.browser.test.mjs` (Circuito Cedro sem preço continua mostrando `Atribuir preço`). |

---

## 3. Resultados das Jornadas Obrigatórias (UI Real, Zero Injeção de Estado)

### Jornada A · Show unitário Jhow (ADMIN `bruno` e Vendedor `samyr`)
- **Parâmetros:** Contratado R$ 2.000,00 · Sinal R$ 1.000,00 + Parcela restante R$ 1.000,00 · Custos R$ 702,30 (`150,00 + 150,00 + 150,00 + 57,98 + 44,32 + 150,00`) · Fee de ensaio 5% (R$ 100,00, acerto interno Nine Shows) · Comissão de ensaio 10% (R$ 200,00, Bruno Cardoso na variante ADMIN e Samyr na variante Vendedor) · Resultado da carreira R$ 997,70 (`GP da ZL` R$ 99,77 · `Jhow` R$ 399,08 · `Nine Music` R$ 498,85).
- **Resultado:** Ambas as variantes concluídas integralmente pela UI com fechamento definitivo e download de PDF válido (`%PDF-`), zero seleção manual de titular, zero revisão obrigatória de condições e zero justificativas artificiais. Distinção preservada: `Pago registrado R$ 1.900,00` (saídas externas) + `R$ 100,00 Fee próprio acertado`.

### Jornada B · Pacote misto DJ Aimi (R$ 5.000) + DJ Alexia (R$ 7.000) = R$ 12.000 (parcelas 3.000 / 3.000 / 6.000, sinal 3.000)
- **B1 (Direto + Dividido + I07 + Fechamento individual Aimi):**
  - Parcela 1 (sinal R$ 3.000): `Na Nine Shows` (não pré-selecionada ao abrir).
  - Parcela 2 (R$ 3.000): `Dividido entre as equipes` → R$ 2.000,00 Nine + R$ 1.000,00 equipe externa.
  - Parcela 3 (R$ 6.000): `Na equipe externa (DJ Alexia)`.
  - Totais verificados: Comercial recebido R$ 12.000,00 (saldo R$ 0,00), `Recebido na Nine: R$ 5.000,00`, `Recebido pela equipe externa: R$ 7.000,00`, zero duplicidade, fechamento + PDF da DJ Aimi concluídos sem exigir fechamento da DJ Alexia.
  - I07 verificado: aviso de R$ 7.000,00 < mínimo R$ 8.000,00 da DJ Alexia exibido diretamente na caixa *Negociação*; perfil da DJ Aimi em *Artistas* sem botão redundante `Atribuir preço`.
- **B2 (Entrada integral R$ 12.000 na Nine):** `Recebido na Nine: R$ 12.000,00`, `Valor de terceiros em trânsito no caixa Nine: R$ 7.000,00` segregado explicitamente, mantendo o card *Recebido* da DJ Aimi em `R$ 5.000,00` (sem inflar receita própria ou carreira).
- **B3 (Destino desconhecido + conferência agrupada):** confirmar com `Ainda não sei` mantém `Recebido na Nine: R$ 0,00` e `A confirmar: R$ 6.000,00`, bloqueia o fechamento com causa agrupada (*Confirme onde o dinheiro entrou*) e permite resolver ambos os lançamentos em uma única interação via *Confirmar onde foram recebidos* sem exigir motivo.

### Jornada C · Integridade, Atualização sem Reset e Regressão
- **Atualização real sem reset (`PF-I04`):** dados criados pela interface real dos commits `0d30cef` (`PF-ordinary`) e `a9e96c5` (`PF-integrated`) na mesma origem, trocando para o novo `nine-shows-demo-ho05.html` sem limpar `localStorage`. Show antigo preservado, backup gravado 1× em `nine-shows-demo-ho05-state-v1-backup-pre-i04`, idempotência confirmada em 2 reaberturas consecutivas e novo Show fechado até PDF.
- **I01:** sinal R$ 700 em plano 500/1.000 abate R$ 200 da 2ª parcela → baixa ordinária registra exatamente R$ 800,00 (total R$ 1.500,00, sem ultrapassar o contratado).
- **I02:** atribuição parcial 1.000/2.000 de R$ 4.000 preservada diante de R$ 1.000 ambíguo; distribuição completa apenas quando inequívoca.
- **I03:** alterar Fee padrão de Jhow de `10%` → `20%` preserva Show anteriormente confirmado em `10%` (`R$ 150,00`), enquanto Show novo confirmado depois herda `20%` (`R$ 400,00`).
- **Preservação completa:** J1/J2/J3/J3b/J4, C05–C11, Pix divergente, proteção de rascunhos (C06), permissões, correções auditadas, P03-R1 G0-1..G0-5 e R5.2 todos aprovados.

---

## 4. Métricas de Esforço Operacional (Antes vs. Depois)

| Cenário financeiro (após Show confirmado) | Antes (`a9e96c5` / avaliação humana) | Depois (`PF-I01–07`) |
|---|---:|---:|
| **Unitário Nine conhecido (Jornada A · Jhow · 2 recebimentos + 11 pagamentos + fechar)** | | |
| Seleções manuais de titular / origem | 2 (ou bloqueio por origem/perfil) | **0** |
| Revisões obrigatórias de `Condições financeiras` | 1+ (em dados antigos ou sem default) | **0** |
| Justificativas artificiais exigidas | 1–2 (no-op / complemento) | **0** |
| Modais para receber sinal + 2ª parcela | 2–4 modais (sinal + conferir origem + editar) | **1 modal** (sinal pré-selecionado) + **1 clique direto** na 2ª parcela |
| Ações por pagamento apto | 1 (bloqueado quando faltava condição/origem) | **1 clique direto** por item (11/11) |
| Ação de fechamento | Bloqueado em cenários reais | **1 clique + confirmação** → PDF |
| **Pacote misto 5.000/7.000 (Jornada B1 · 3 parcelas incluindo divisão 2.000/1.000)** | | |
| Modais/etapas para registrar 3 parcelas + atribuir | 4 lançamentos manuais + `Distribuir recebimentos` + dropdowns técnicos `book`/`holder` | **3 confirmações naturais** (1 por parcela, incluindo divisão direta na Parcela 2) + **0 atribuição manual extra** |
| **Recebimentos legados sem destino (2 lançamentos)** | 2 modais individuais + motivo | **1 modal agrupado** (*Confirmar onde foram recebidos*) + **0 motivo** |

---

## 5. Logs Reais e Verificação dos Artefatos Offline

Todos os logs reais estão salvos em `reviews/evidence/ux02b-pf-guards/logs/`:

| Verificação | Comando | Resultado | Log |
|---|---|---|---|
| **Build offline determinístico (2×)** | `npm run build:offline` & `npm run build:offline:demo` | **PASS** · SHA-256 idênticos nas 2 execuções · `0` bytes CR · `0` vazamentos HO05 no HTML técnico | `logs/build-determinism.log` |
| **Unitários (16 suítes)** | `npm test` | **PASS · 143 / 143** (`0` falhas) | `logs/unit.log` |
| **Navegador Playwright (12 suítes)** | `npm run test:browser` | **PASS · 123 / 123** (`0` falhas, 5m51s) + rechecagem pós-ajuste CSS (`pf-guards.browser.test.mjs` **8 / 8**) | `logs/browser.log`, `logs/browser-post-css-check.log` |
| **Acessibilidade (axe-core)** | `npm run test:a11y` | **PASS · 0 violações** em todas as telas testadas | `logs/a11y.log` |
| **Layout responsivo (6 viewports × 4 rotas)** | `320`, `390`, `768`, `1024`, `1366×680`, `1440×900` | **PASS · 0px overflow** em todas as 24 combinações | `logs/visual-layout-check.log` |
| **Evidência histórica P03-R1** | `npm run evidence` | **Limitação legada conhecida:** script `settlement-evidence.mjs` busca seletor pré-UX-01-A (`tr.line [data-command="attribute"]`), substituído na reforma UX-01-A; as 18 capturas anteriores passaram com `0` violações axe. Evidências históricas `reviews/evidence/p03-r1/` mantidas intactas. | `logs/evidence.log` |
| **Inspeção externa PDF (`pdfinfo`)** | `npm run test:pdf` | **Limitação de ambiente Windows:** `spawnSync pdfinfo ENOENT` (Poppler não instalado no host). A geração e o download real de bytes `%PDF-` foram validados em todos os testes de navegador (`J1`, `J2`, `J3`, Jornada A ADMIN/Vendedor, Jornada B1, Upgrade PF-I04). | `logs/pdf.log` |

### Hashes SHA-256 dos Artefatos Offline (2× determinísticos)
- `prototype/offline/nine-shows-p03-r1.html` (`917.766` bytes, `0` CR, `0` vazamentos HO05):  
  `56AABF6A8C6908BCDE767D1F628DEF8D4B5240ADD1ED30AF374F7F939409C504`
- `prototype/offline/nine-shows-demo-ho05.html` (`941.392` bytes, `0` CR):  
  `C33AE5A6860B0BB42C7A05C3F6BECFFD661156AE6A6DE535B57EAF93F429C745`

---

## 6. Evidências Visuais Inspecionadas

Salvas em `reviews/evidence/ux02b-pf-guards/` e inspecionadas visualmente antes do commit (a inspeção visual inclusive detectou e permitiu corrigir um conflito de especificidade de largura nos rádios de `.r-dest-option` dentro de modais, revalidado nas capturas finais `03` e `06`):

1. `01-jornada-a-jhow-recebimentos-1366x680.png` — Jornada A (Jhow R$ 2.000) em notebook `1366×680`: recebimento integral sem rituais de titularidade e fechamento agrupado (*Ainda existem 11 pagamentos pendentes*).
2. `02-jornada-a-jhow-fechado-1366x680.png` — Jornada A fechada com Fee próprio acertado (`R$ 100,00`), saídas externas (`R$ 1.900,00`), divisão da carreira (`99,77` / `399,08` / `498,85`) e botão *Ver demonstrativo PDF*.
3. `03-jornada-b-misto-split-modal-1366x680.png` — Modal natural de pacote misto com `Dividido entre as equipes` selecionado e rodapé fixo visível em `1366×680`.
4. `04-jornada-b-segregacao-5000-7000-1440x900.png` — Pacote misto quitado mostrando `Contratado no acordo R$ 12.000,00 · Recebido do contratante R$ 12.000,00`, `Recebido na Nine: R$ 5.000,00 · Recebido pela equipe externa: R$ 7.000,00`.
5. `05-jornada-b-transito-7000-1366x680.png` — Variante tudo na Nine com `Valor de terceiros em trânsito no caixa Nine: R$ 7.000,00` segregado fora da receita da DJ Aimi (`R$ 5.000,00`).
6. `06-jornada-b-lote-agrupado-1366x680.png` — Modal *Confirmar onde foram recebidos* resolvendo múltiplos recebimentos pendentes em uma única ação.
7. `07-i06-fechamento-agrupado-1366x680.png` — Mesa de pagamentos UX-01-A (Jornada A) com pendência agrupada limpa no rodapé e botão `Responsabilidades do Show` padronizado.
8. `08-i07-minimo-negociacao-1440x900.png` — Aviso de cachê abaixo do mínimo (DJ Alexia R$ 7.000 < R$ 8.000) posicionado diretamente dentro de *Negociação*.
9. `09-i07-artistas-sem-atribuir-preco-1440x900.png` — Perfil *Artistas · DJ Aimi* ocultando `Atribuir preço` no pacote já precificado (*Noite Mista Aimi & Alexia*) e preservando-o no pacote global (*Noite Estação*).
10. `10-mobile-390x844-misto-recebimentos.png` — Responsividade mobile `390×844` da segregação de recebimentos em pacote misto sem overflow horizontal.

---

## 7. Limitações e Fronteiras Preservadas

- **Sem homologação humana declarada:** aguarda revisão independente e teste livre de operadores reais.
- **Política de repasse/taxas de artistas externos (UX-03B / RF-04):** deliberadamente não inventada; valores de terceiros recebidos na Nine ficam segregados como *em trânsito* sem criar repasse automático ou taxa presumida.
- **Poppler (`pdfinfo`) ausente no Windows:** `npm run test:pdf` falha por ausência do binário `pdfinfo` no sistema operacional, embora os PDFs tenham sido gerados e validados quanto ao cabeçalho `%PDF-` nos testes de navegador.
- **Script legado `npm run evidence`:** voltado à marcação antiga do P03-R1 (`tr.line`); preservado sem reescrita fora de escopo para não alterar evidências históricas de `reviews/evidence/p03-r1/`.

---

## 8. Roteiro Humano Curto (Orientado a Tarefas)

Abra `prototype/offline/nine-shows-demo-ho05.html` diretamente no navegador (inclusive sem resetar caso já tenha usado a versão anterior):

1. **Atualização sem reset:** verifique se Shows criados anteriormente continuam na lista sem exigir clique em *Reiniciar demonstração*.
2. **Venda e fechamento unitário (Jhow):** se desejar testar taxa de ensaio 5% Fee / 10% Comissão, ajuste em *Artistas → Jhow → Responsabilidades*; crie um Show do Jhow de R$ 2.000 (parcelas 1.000 + 1.000, sinal 1.000), lance os custos em *Produção* (total R$ 702,30), confirme o sinal e a 2ª parcela no *Financeiro*, dê baixa nos pagamentos e conclua o fechamento emitindo o PDF.
3. **Pacote misto (DJ Aimi R$ 5.000 + DJ Alexia R$ 7.000 = R$ 12.000):** crie um pacote *Por apresentação* com parcelas 3.000 / 3.000 / 6.000 e sinal 3.000. Confira o aviso de mínimo da DJ Alexia na seção *Negociação* e confirme no *Financeiro* a 1ª parcela na Nine, a 2ª dividida (2.000 Nine + 1.000 externa) e a 3ª na equipe externa; verifique o resumo (`Nine R$ 5.000` / `Externa R$ 7.000`) e conclua o fechamento individual da DJ Aimi.
4. **Destino desconhecido e sinal acima da 1ª parcela:** teste marcar um recebimento como *Ainda não sei* e depois resolvê-lo em *Confirmar onde foram recebidos*; em um Show de R$ 1.500 (500 + 1.000), informe sinal de R$ 700 e confira se a 2ª parcela passa a cobrar exatamente R$ 800.

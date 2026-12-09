# Nine Shows 2.0 — Relatório Consolidado da Missão Focal PF-C05, PF-C01a e PF-C04a

> **Status:** Entrega experimental concluída na branch alvo para revisão técnica e avaliação humana. **Não declara homologação humana.**

## 1. Identificação e Artefatos

| Item | Referência |
| :--- | :--- |
| Repositório | `raphagui/nine-shows-v2` |
| Fundação documental | `docs/preproduction-foundation` · checkpoint `99053fc28977724aa7b728b2f082fff7fb9337f0` |
| Base funcional exclusiva | `0820a1f6519f29527d735dbfea514e0464d99f78` (`prototype/e5-ux02b-production-finance-fix`) |
| Branch de publicação | `prototype/e5-ux02b-production-finance-ordinary` |
| HTML técnico offline | `prototype/offline/nine-shows-p03-r1.html` (`848.099` bytes · `0` CR · determinístico 2× · `0` dados HO05) |
| SHA-256 técnico | `50E0465053AEE29D1366BD733440339D45B8F268A619C15AC03FA06EEF97F713` |
| HTML demonstração HO05 offline | `prototype/offline/nine-shows-demo-ho05.html` (`865.519` bytes · `0` CR · determinístico 2× · armazenamento isolado) |
| SHA-256 demonstração HO05 | `03014656FCD219C9C8337E0867F0C8B9A2537A12DCC0F65A6A36EDB3038DDFEC` |

---

## 2. Matriz de Cobertura (PF-C05, PF-C01a e PF-C04a)

| Frente | Objetivo autorizado | Solução implementada | Arquivos principais | Cobertura automatizada e evidências | Limites e preservação |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **PF-C05** · Baixa ordinária de Fee/comissão e acerto de Fee próprio | Recuperar o padrão UX-01-A na mesa comum sem exigir transferência fictícia, outra empresa, etapa de retenção ou texto técnico `RF-04`, distinguindo internamente acerto próprio de saída bancária. | `position()` identifica `ownFee` exclusivamente para `kind === 'fee'` em escopo `internal` com `terms.holder === effectivePayer === personId`, calculando disponibilidade real (`internalHolderReceived - custos pagos - saídas externas - acertos próprios`). `agreedQuote`/`payAgreed`/`recordEconomicPayment` suportam acerto explícito com `settlementType: 'own_fee_settlement'`, `destination: ''`, `destinationType: 'internal_settlement'` na mesma ação **Marcar pago** da mesa UX-01-A (sem liquidação automática, sem auto-transferência externa e sem ordem artificial). `Pago registrado` exibe exclusivamente saídas externas (**R\$ 3.700,00**) com detalhe `+ R$ 300,00 Fee próprio acertado`; `closeAccount` persiste `externalPaid` e `ownSettled` separados; UI não expõe `RF-04`. | `prototype/src/settlement.mjs`, `prototype/src/r1-agreement.mjs`, `prototype/src/settlement-commands.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/ho05-demo.mjs` | `pf-fix.test.mjs` (`PF-C03 / PF-C05` + `PF-C05` negativos/exceções), `settlement.test.mjs` (auto-transferência `Nine -> Nine` continua recusada), `pf-fix.browser.test.mjs` (`PF-FIX-01`), capturas `01`–`06` | Não generalizado para comissão/carreira de mesmo titular; déficit real, excedente e política externa RF-04 seguem preservados sem invenção de regras. |
| **PF-C01a** · Validação completa de destino efetivo em divergência de Pix | Exigir escolha válida, consistente e versionada no domínio quando houver divergência de Pix, preservando baixa direta no caso comum e permitindo fato sem Pix. | `entryPaymentDetails()` emite `version` determinística do par `(recorded, current)`. Em `savePayment()`, quando `!prior && divergent`, exige `destinationChoice` no enum `recorded \| current \| other`, valida `destinationVersion` contra estado atual e recusa inconsistência entre opção escolhida e destino/meio informado; `'other'` aceita destino vazio `''` sem obrigar Pix. Modal `paymentForm` envia `destinationVersion` e alterna para `'other'` se o usuário editar texto ou meio. Caso comum (`!divergent`), correções (`prior`) e idempotência intactos. | `prototype/src/production.mjs`, `prototype/src/production-views.mjs`, `prototype/src/app.mjs` | `pf-fix.test.mjs` (`PF-C01`, `PF-C01a`), `pf.test.mjs` (`TPF03`), `production.test.mjs`, `production.browser.test.mjs` (`B8/A1`), `pf-fix.browser.test.mjs` (`PF-FIX-03`) | Caso comum sem divergência preserva baixa direta em 1 clique sem pedir `destinationChoice`. |
| **PF-C04a** · Complemento sem burocracia vs proteção de fato conhecido | Permitir complementar apenas campos ausentes de origem sem motivo, exigindo motivo auditado sempre que qualquer fato já conhecido (`book`, `holder`, `originShow`) for alterado. | `saveReceipt()` distingue `fillsMissingOrigin` de `mutatesKnownOrigin`: só dispensa motivo quando `originOnly && fillsMissingOrigin && !mutatesKnownOrigin` (alterar ou limpar `holder`/`book`/`originShow` já conhecido exige `reason`). Modal `Conferir onde foi recebido` carrega `data-origin-guard` e alterna dinamicamente o rótulo entre `Observação (opcional)` e `Motivo da alteração` sem exigir redigitação de valor ou data. | `prototype/src/receipts.mjs`, `prototype/src/production-views.mjs`, `prototype/src/app.mjs` | `pf-fix.test.mjs` (`PF-C04`, `PF-C04a`), `r52.test.mjs`, `r52.browser.test.mjs`, `pf-fix.browser.test.mjs` (`PF-FIX-03`), captura `07-pfc04a-origem-motivo-dinamico-1366x680.png` | Preserva integridade do depósito original (valor, data, parcela e vínculo) e trilha `previous`. |

---

## 3. Portão de Naturalidade Operacional — Percurso Comum e Exceção (`Baile Horizonte · HO05`)

### 3.1 Conferência exata dos números e separação financeira

Executado por cliques reais no navegador em `prototype/offline/nine-shows-demo-ho05.html` (sem servidor e sem rede), sem alterar artificialmente titulares ou valores:

| Indicador / Rubrica | Valor | Natureza interna preservada | Situação final |
| :--- | ---: | :--- | :--- |
| Contratado (Cachê R\$ 3.000,00 + Logística R\$ 1.000,00) | **R\$ 4.000,00** | Acordo comercial | Confirmado |
| Recebido (Sinal R\$ 1.200,00 + Parcela final R\$ 2.800,00) | **R\$ 4.000,00** | Recebimento interno (`Nine Shows`) — sem duplicar para R\$ 4.300,00 | Recebido integralmente |
| Equipe e despesas (Pizza 400 + Lourenço 350 + Translado 280) | **R\$ 1.030,00** | Saídas bancárias externas a terceiros | Pago (`3/3`) |
| Comissão Samyr (10% sobre cachê) | **R\$ 300,00** | Saída bancária externa a terceiro | Pago |
| Carreira (`DJ Aimi 1.422,00 · Bruno Cardoso 474,00 · Nine Music 474,00`) | **R\$ 2.370,00** | Saídas bancárias externas a terceiros | Pago (`3/3`) |
| **Saídas efetivas a terceiros (`Pago registrado`)** | **R\$ 3.700,00** | `externalPaid = 370000` (nunca inflado para R\$ 4.000,00) | Quitadas |
| **Fee Nine Shows (10% sobre cachê)** | **R\$ 300,00** | `own_fee_settlement` (`ownSettled = 30000`, `destination = ''`, sem saída bancária) | **Acertado** |
| **Falta pagar / pendências** | **R\$ 0,00** | `0` pendências no Fechamento | **Fechado + PDF v1 disponível** |

### 3.2 Esforço observado, aderência ao UX-01-A e correção contextual

- **Sequência efetiva no percurso comum (a partir da ficha aberta de `Baile Horizonte`):**
  1. Confirmar sinal R\$ 1.200,00 (`2` cliques).
  2. Marcar parcela final R\$ 2.800,00 recebida com `[✓] Recebido internamente por Nine Shows` já visível (`1` clique).
  3. Abrir aba **Pagamentos** (`1` clique).
  4. Definir tipo do **Translado** diretamente na linha (`2` cliques, sem motivo obrigatório).
  5. Dar baixa nas `8` linhas da mesa (**Fee Nine Shows**, **Samyr**, **Pizza**, **Lourenço**, **Translado**, **DJ Aimi**, **Bruno Cardoso**, **Nine Music**) usando o mesmo botão **Marcar pago** (`8` cliques).
  6. Concluir fechamento (`2` cliques) → **Ver demonstrativo PDF** liberado imediatamente.
  - **Total observado:** **16 cliques e 0 campos digitados**, sem nova aba, sem modal especial de retenção, sem ordem artificial entre Fee/comissão/custos e sem siglas técnicas (`RF-04`) expostas ao usuário.
- **Comparação com referência UX-01-A:** preservados integralmente os 4 cards superiores (`Contratado`, `Recebido`, `Pago registrado`, `Falta pagar`), barra de composição financeira, mesa única em 3 grupos (`Fee e comissão`, `Equipe e despesas`, `Divisão da carreira`), edição inline de percentuais (`10% ✎`) e cartão de fechamento/PDF; conferido visualmente em desktop (`1440×900`), notebook (`1366×680` / `1366×640`) e mobile (`390×844` / `320×740`) com `0px` de overflow.
- **Correção contextual validada no navegador:** pós-fechamento do `Baile Horizonte`, abertura de **Abrir revisão**, desfazer anotação do acerto de Fee no modal **Histórico · Nine Shows** (com motivo auditado), novo acerto em 1 clique e fechamento **v2** preservando o snapshot **v1** imutável; além de verificação UI de **PF-C04a** (alteração de titular conhecido exigindo `Motivo da alteração` dinamicamente) e **PF-C01a** (Pix divergente com escolha explícita e parcial em centavos).
- **Ponto de atenção honesto para avaliação humana:** o rótulo do botão na linha de Fee próprio permanece **Marcar pago** (idêntico à mesa UX-01-A) enquanto a coluna de destino indica `Acerto interno` e o status pós-baixa exibe `Acertado` com microtexto `Acerto interno · sem saída bancária`. Confirmar na avaliação humana se essa distinção visual sutil é imediatamente natural sem gerar dúvida.

---

## 4. Logs Reais de Testes, Acessibilidade e Evidências

Todos os logs reais foram persistidos em `reviews/evidence/ux02b-pf-ordinary/logs/`:

| Verificação | Comando | Resultado real | Log persistido |
| :--- | :--- | :--- | :--- |
| Build offline determinístico (2× técnico + 2× HO05) | `npm run build:offline` / `build:offline:demo` | **PASS** (hashes idênticos, `0` CR, `0` vazamentos HO05 no técnico) | `reviews/evidence/ux02b-pf-ordinary/logs/build-offline.log` |
| Testes unitários + domínio + PF-C05/C01a/C04a | `npm test` | **129 / 129 PASS** (`0` falhas) | `reviews/evidence/ux02b-pf-ordinary/logs/unit-test.log` |
| Regressão completa de navegador (Playwright) | `npm run test:browser` | **110 / 110 PASS** (`0` falhas · `336,2s`) | `reviews/evidence/ux02b-pf-ordinary/logs/browser-test.log` |
| Auditoria de acessibilidade (`axe-core`) | `npm run test:a11y` | **PASS** (`0` violações WCAG A/AA em `1440×900`, `390×844` e `1024×900`; `incomplete` restrito a verificações manuais conhecidas do `axe`) | `reviews/evidence/ux02b-pf-ordinary/logs/a11y-test.log` |
| Evidências de controle e fechamento | `npm run evidence` | **PASS** (`92` avaliações, `0` violações em `1440`, `390`, `320` e `1024`) | `reviews/evidence/ux02b-pf-ordinary/logs/evidence.log` |
| Validação estrutural de PDF (`pdfinfo`) | `npm run test:pdf` | **Limitação de ambiente:** `spawnSync pdfinfo ENOENT` (utilitário `poppler/pdfinfo` ausente neste host Windows); geração, integridade básica e download de PDF verificados em `pf-fix.test.mjs`, `settlement.browser.test.mjs`, `r52.browser.test.mjs` e `pf-fix.browser.test.mjs` | `reviews/evidence/ux02b-pf-ordinary/logs/pdf-test.log` |
| Interações e layout responsivo (6 viewports) | `capture-pf-ordinary-evidence.mjs` | **PASS** (`0` erros, `0px` overflow em `1440/1366/1024/390/320`, `16` cliques / `0` campos digitados) | `reviews/evidence/ux02b-pf-ordinary/logs/visual-layout-check.log` |

### Evidências visuais proporcionais (`reviews/evidence/ux02b-pf-ordinary/`)

1. `01-baile-horizonte-mesa-ordinaria-1366x680.png` — Mesa ordinária no notebook (`1366×680`): `Fee Nine Shows` (`Acerto interno` + `Marcar pago`), `Samyr` (`Marcar pago`), `Translado` (`Definir tipo`), sem `RF-04`.
2. `02-baile-horizonte-acertado-pronto-fechar-1366x680.png` — Todos os valores quitados/acertados: `Recebido R$ 4.000,00`, `Pago registrado R$ 3.700,00` (`+ R$ 300,00 Fee próprio acertado`), `Falta pagar R$ 0,00`, **Concluir fechamento** habilitado.
3. `03-baile-horizonte-fechado-pdf-1366x680.png` — `Baile Horizonte (Ensaio)` **Fechado** com **Ver demonstrativo PDF**.
4. `04-baile-horizonte-mobile-390x844.png` — `Baile Horizonte` fechado no mobile (`390×844`) sem overflow.
5. `05-baile-horizonte-desktop-1440x900.png` — Mesa ordinária no desktop (`1440×900`) preservando o design UX-01-A.
6. `06-pfc05-correcao-contextual-historico-fee-1366x680.png` — Modal `Histórico · Nine Shows` mostrando `Acerto interno de Fee próprio · sem transferência bancária` e ações de correção/estorno auditado.
7. `07-pfc04a-origem-motivo-dinamico-1366x680.png` — Modal `Conferir onde foi recebido` exigindo `Motivo da alteração` ao modificar titular já conhecido (sem pedir redigitação de valor/data).

---

## 5. Roteiro Humano Curto (Orientado a Tarefas)

> Abra `prototype/offline/nine-shows-demo-ho05.html` diretamente no navegador (sem internet) e selecione **Bruno Cardoso (ADMIN · Vendas/Fin.)**.

1. **Fechar o Show Baile Horizonte (DJ Aimi) do início ao fim:** entre em **Financeiro → Baile Horizonte (Ensaio)**, confirme os recebimentos (R\$ 4.000,00), acerte todos os itens da aba **Pagamentos** (inclusive o **Fee Nine Shows** de R\$ 300,00 na mesma mesa), conclua o fechamento e baixe o **demonstrativo PDF**. Observe se a distinção entre **R\$ 3.700,00** pagos a terceiros e **R\$ 300,00** de Fee próprio acertado fica clara sem causar dúvida.
2. **Testar uma correção depois do acerto:** se quiser validar flexibilidade, ajuste o percentual de Fee ou abra **Histórico e correções** (menu `...` do Fee) para desfazer/corrigir um registro e conferir que o sistema mantém a trilha e recalcula o saldo automaticamente.
3. **Conferir um caso de operadora distinta e centavos (opcional):** abra **Virada da Barra (Jhow)** (onde o Fee é pago por operadora distinta à Nine Shows) ou **Noite da Lapa (DJ Keevin · R\$ 500,01 / R\$ 500,00)** e conclua o fechamento.
4. **Validar guardas técnicas na edição técnica (`prototype/offline/nine-shows-p03-r1.html`):** confirme que nenhum nome HO05 aparece (mesmo com `?demo=ho05`) e que alterar um titular de recebimento já confirmado em **Conferir onde foi recebido** pede motivo sem exigir redigitar valor ou data.

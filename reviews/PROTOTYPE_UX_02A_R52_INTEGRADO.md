# Relatório Técnico · Integração Focal UX-02A-R5.2

## 1. Contexto, checkpoint e referências

- **Repositório:** `raphagui/nine-shows-v2`
- **Branch de publicação exclusiva:** `prototype/e5-ux02a-commercial-agenda-r5-2`
- **Base funcional (somente leitura):** `b2c2d16fdfafecbcb7cf42d3835aee5e904ea659` (`prototype/e5-ux02a-commercial-agenda`)
- **Checkpoint documental (somente leitura):** `ba0aae913e4bfc4e2beb4353be7b946593ef9f04` (`docs/preproduction-foundation`)
- **Missão autorizada:** `reviews/PROTOTYPE_UX_02A_R52_INTEGRATION_MISSION.md`
- **Estudo visual/interacional obrigatório (Comercial e Agenda):** `docs/design/NINE_UX_STUDY_02_A_R5_2.html` (blob `30f9aa9972bb207ca37f840f8fc100729d4412fb`, aceito pelo operador). A revisão `R5.1` foi rejeitada e **não foi incorporada**.
- **Referência visual preservada (Financeiro e Artistas):** `docs/design/NINE_UX_STUDY_01_A.html` (blob `a12cbc1a40085bf2c614bacc31dc5b556ca5608c`) e base `P03-R1`.
- **Nenhuma alteração fora de escopo:** `main`, versão `1.x`, `prototype/e5-p03-financial-settlement-r1`, `prototype/e5-ux02a-commercial-agenda` e `docs/preproduction-foundation` permaneceram intocadas. Não houve merge, PR, release ou deploy.

> [!IMPORTANT]
> **Separação entre verificação técnica e homologação humana:** todos os testes automatizados, verificações de acessibilidade, builds offline e comparações visuais deste relatório comprovam **conformidade técnica no laboratório**, mas **não substituem a homologação humana do operador** nem autorizam promoção de branch ou mudança de fase.

---

## 2. Sequência de commits focais

1. **Commit A (`ec95f16`) — Portabilidade e bugs contextuais (`A-02`, `B-01`, `B-02`, `B-03`, `M-01`):**
   - `prototype/scripts/build-offline.mjs`: normalização estrita para LF em entradas e saída, regex `\r?\n` para remoção de `ux01.css` e asserção *fail-fast* garantindo ausência de `<link rel="stylesheet"` e `<script type="module"` residuais.
   - `prototype/src/views.mjs` e `prototype/src/app.mjs`: datas de `show.specialConditions` formatadas em `pt-BR` na ordem de `SPECIAL_FIELDS` (`B-01`), remoção de ponto médio órfão em `agendaCard` sem cidade e concordância singular/plural em `weekPanel` (`B-02`), fechamento limpo de `<dialog>` em `close-client` (`M-01`).
   - `prototype/src/r1-finance.mjs`: repasse de `p.deal` para `receiptAllocation(e, p.deal)` (`B-03`).
2. **Commit B (`fb7d31f`) — Integração UX-02A-R5.2 em Agenda, Comercial, Novo Show e Ficha (`H01`, `H02`, `H03`, `M-02`, `M-04`, `M-05`, `M-06`, `R5-H01`, `R5-H02`):**
   - `H01`: superfície inteira clicável/teclável (`Enter`/`Space`) em cards da Agenda (com `<details class="row-radar">` irmão independente) e linhas unitárias/grupos multi-Show do Comercial (modal `Ver acordo` sem eleição arbitrária de irmão + links diretos por apresentação).
   - `H02`: `Novo Show` no ritmo visual de 5 seções da R5.2 (`01 · Identificação` até `05 · Complementos`), artista antes de cliente, cliente obrigatório com cartões ricos `clientPrivateDetails` e `venuePreview`, resumo lateral aderente (`.r5-aside`) e rodapé estático (`.formfoot`).
   - `R5-H01`: escolha clara entre `Preço do pacote` e `Por apresentação` (com `Detalhar valores por artista (opcional)` recolhido no modo pacote), preservação dos dois caminhos no rascunho sem teto artificial inativo e descarte do caminho inativo ao salvar.
   - `R5-H02`: destaque âmbar dinâmico `.r52-night.night-relevant` para horários `00:00`–`06:59` ou D+1 marcado, com atualização imediata da data efetiva preservando a data comercial.
   - `H03` / `M-02`: um único botão contextual `Editar` alinhado à direita por seção na Ficha, abertura em modal proporcional (`780px`), sem `<details>` duplicados de edição.
   - `M-04`: `includePresentation` sugere e herda local/cidade/endereço apenas quando comuns a todas as apresentações do acordo (sem presumir em multi-local), sempre editáveis na UI e sem copiar preço, horário, status, evidências ou condições particulares.
   - `M-05`: `projectAgreementEdit` compartilhado entre prévia de parcelas (`refreshInstallments`) e persistência (`editAgreement`).
   - `M-06`: barra superior compartilhada no mobile (`<= 700px`) em `ux01.css` ajustada para quebra limpa sem cortar `Artistas` em `320px`; grade `2+1` em `.r4-metrics`; `white-space: nowrap` em `.r4-members .badge`.
3. **Commit C (`135a80d`) — Melhorias focais no Financeiro (`H04`, `H05`, `H06`) preservando UX-01-A e motor:**
   - `H05`: proteção dos nós `<svg>` contra `all: revert` em `ux01.css`, troca dos `<circle>` por `<path>` explícito em `rowMenu` (`views.mjs`) e contorno/superfície visíveis sem hover em `.r2-menu-host > .r2-icon-button` (`36×36` desktop / `42×42` mobile).
   - `H04`: parcela quitada exibe `Previsto`, `Recebido`, pill `Recebido`, `Saldo R$ 0,00` e **não** exibe `Registrar depósito`; excedente exibido como `Excedente` positivo (nunca negativo sob `A receber`/`Falta receber`); `Outro depósito` preservado com aviso proporcional não bloqueante em `receiptForm` quando já quitado ou quando há valor/data já lançados; idempotência e estorno auditado preservados sem inventar regra de `RF-04`.
   - `H06`: preservação integral de `readyToClose`; painel `.closing` lista todas as pendências concretas com botões contextuais autorizados (`Identificar recebimento · R$ ...`, `Revisar titulares do acordo`, `Ver pagamentos`, `Ver recebimentos`, `Abrir conciliação de repasses`, `Revisar composição`, etc.).
4. **Commit Final — Polimento responsivo mobile em `.r5-list`, ajuste M-05 em `agreementEditor`, suíte da matriz R5.2 (`r52.test.mjs`, `r52.browser.test.mjs`), HTML offline regenerado, evidências, relatório e matriz incremental.**

---

## 3. Reprodutibilidade do HTML offline autônomo (`A-02`)

- **Arquivo:** `prototype/offline/nine-shows-p03-r1.html`
- **Execução 1 (`npm run build:offline`):** `SHA-256 = B592C6C25703A1973903A7B73529429F990825DBF7B1051B64C7B4BA8367C6C8`
- **Execução 2 (`npm run build:offline`):** `SHA-256 = B592C6C25703A1973903A7B73529429F990825DBF7B1051B64C7B4BA8367C6C8`
- **Idênticos:** `True` · **Tamanho:** `637.683` bytes · **Contém CRLF:** `False` (LF puro)
- **Referências externas residuais (`<link rel="stylesheet"` / `<script type="module"`):** `0`
- **Execução real em `file://` com rede offline:** verificada em `settlement.browser.test.mjs`, `r4.browser.test.mjs` e `r52.browser.test.mjs` (0 requisições HTTP externas, 0 erros de runtime, persistência após recarga preservada).
- **Log:** [offline-hash.txt](evidence/ux02a-r52/logs/offline-hash.txt)

---

## 4. Resultados de testes — Baseline (`b2c2d16`) vs Integrado (`R5.2`)

Ambiente de execução: Windows, Node.js `v24.22.3`, npm `11.19.1`, Chromium local (`Google Chrome`) via Playwright `1.58.2`, `axe-core 4.11.1`.

| Verificação | Baseline `b2c2d16` | Integrado `R5.2` | Log |
|---|---:|---:|---|
| `npm test` (domínio e regras) | 98/98 pass (0 fail) | **104/104 pass (0 fail)** | [npm-test.log](evidence/ux02a-r52/logs/npm-test.log) |
| `npm run test:browser` (E2E + `file://` offline) | 81/81 pass (0 fail) | **87/87 pass (0 fail)** | [npm-test-browser.log](evidence/ux02a-r52/logs/npm-test-browser.log) |
| `npm run test:a11y` (WCAG 2.0/2.1 A/AA em 320/390/1024/1440) | 104/104 checks · 0 violações | **104/104 checks · 0 violações** | [npm-test-a11y.log](evidence/ux02a-r52/logs/npm-test-a11y.log) |
| `npm run evidence` (fechamento P03 + PDF + a11y) | 92/92 avaliações · 0 violações | **92/92 avaliações · 0 violações** | [npm-evidence.log](evidence/ux02a-r52/logs/npm-evidence.log) |
| Comparação visual (`comparar.mjs` em 320/390/1024/1440) | Reproduzidos H04/H05/H06 e A-02 | **30 lado a lado + 4 focos · 0 overflows · 0 violações axe** | [comparacao-resumo.json](evidence/ux02a-r52/comparacao-resumo.json) |
| Regressão visual `Artistas` 1440px vs `b2c2d16` | Controle | **0% de diferença de pixel** | [cmp-ux01a-baseline-artistas-1440.png](evidence/ux02a-r52/comparacoes/cmp-ux01a-baseline-artistas-1440.png) |

---

## 5. Evidências visuais comparativas (320 / 390 / 1024 / 1440 px)

Script reproduzível: [comparar.mjs](evidence/ux02a-r52/comparar.mjs) · Resumo estruturado: [comparacao-resumo.json](evidence/ux02a-r52/comparacao-resumo.json)

### 5.1 Estudo `UX-02A-R5.2` vs Integrado
- **Agenda (mês):** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-mes-1440.png) · [1024](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-mes-1024.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-mes-390.png) · [320](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-mes-320.png)
- **Agenda (semana):** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-semana-1440.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-agenda-semana-390.png)
- **Comercial:** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-comercial-1440.png) · [1024](evidence/ux02a-r52/comparacoes/cmp-r52-comercial-1024.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-comercial-390.png) · [320](evidence/ux02a-r52/comparacoes/cmp-r52-comercial-320.png)
- **Novo Show:** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-novo-1440.png) · [1024](evidence/ux02a-r52/comparacoes/cmp-r52-novo-1024.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-novo-390.png) · [320](evidence/ux02a-r52/comparacoes/cmp-r52-novo-320.png)
- **Ficha Comercial:** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-ficha-1440.png) · [1024](evidence/ux02a-r52/comparacoes/cmp-r52-ficha-1024.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-ficha-390.png) · [320](evidence/ux02a-r52/comparacoes/cmp-r52-ficha-320.png)
- **Modal de edição:** [1440](evidence/ux02a-r52/comparacoes/cmp-r52-modal-edicao-1440.png) · [390](evidence/ux02a-r52/comparacoes/cmp-r52-modal-edicao-390.png)

### 5.2 Estudo `UX-01-A` / Baseline `b2c2d16` vs Integrado (Financeiro e Artistas)
- **Financeiro (lista):** [1440](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-lista-1440.png) · [390](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-lista-390.png)
- **Financeiro (ficha):** [1440](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-ficha-1440.png) · [1024](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-ficha-1024.png) · [390](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-ficha-390.png) · [320](evidence/ux02a-r52/comparacoes/cmp-ux01a-financeiro-ficha-320.png)
- **Artistas:** [1440 vs UX-01-A](evidence/ux02a-r52/comparacoes/cmp-ux01a-artistas-1440.png) · [390 vs UX-01-A](evidence/ux02a-r52/comparacoes/cmp-ux01a-artistas-390.png) · [1440 vs baseline `b2c2d16` (0% diff)](evidence/ux02a-r52/comparacoes/cmp-ux01a-baseline-artistas-1440.png)
- **Correção `M-06` em 320px (antes vs depois):** [cmp-ux01a-baseline-financeiro-320-320.png](evidence/ux02a-r52/comparacoes/cmp-ux01a-baseline-financeiro-320-320.png) (evidencia `Artistas` cortado na base `b2c2d16` e integralmente visível no integrado).

### 5.3 Capturas focais dos achados críticos
- **R5-H01 (alternância `3000` → `Por apresentação` `2000+1500 = 3500` sem erro artificial):** [focus-r5-h01-preco-alternancia.png](evidence/ux02a-r52/comparacoes/focus-r5-h01-preco-alternancia.png)
- **R5-H02 (destaque âmbar dinâmico em `01:00`):** [focus-r5-h02-madrugada-destaque.png](evidence/ux02a-r52/comparacoes/focus-r5-h02-madrugada-destaque.png)
- **H04 + H05 + H06 (parcela quitada sem `Registrar depósito`, menus `...` visíveis sem hover, causas concretas e `Identificar recebimento` no fechamento):** [focus-h04-h05-h06-financeiro-quitado.png](evidence/ux02a-r52/comparacoes/focus-h04-h05-h06-financeiro-quitado.png)
- **H04 excedente positivo (sem saldo negativo sob `A receber`/`Falta receber`):** [focus-h04-excedente-positivo.png](evidence/ux02a-r52/comparacoes/focus-h04-excedente-positivo.png)

---

## 6. Decisões em aberto preservadas (sem improvisação)

Nenhuma das pendências fora de escopo foi alterada ou improvisada:
- **`A-01`** (`reusableSignal` com sinal `missing`),
- **`M-03`** (KPI comercial para pacote parcialmente confirmado),
- **Indisponibilidade de dia inteiro sem horário** (`availability()`),
- **`RF-04`** (política de destino/devolução/Pix de excedente ou déficit),
- **`C5`** (recorte próprio), renderizador legado, `E4`, `E6`, `UX-02B`, `UX-03`.

---

## 7. Limitações de ambiente documentadas

1. **Ferramentas nativas de PDF e imagem:** `pdfinfo`, `pdftotext`, `pdftoppm` (Poppler), ImageMagick `convert` e Python `PIL` não estão instalados neste host Windows. A composição lado a lado e a medição de pixel-diff foram executadas diretamente em Chromium via `<canvas>` (`comparar.mjs`); a integridade do PDF demonstrativo foi validada em bytes reais (`%PDF-1.4`, imutabilidade byte a byte após recarga e download repetido) nas suítes `settlement.browser.test.mjs`, `r52.browser.test.mjs` e `npm run evidence`.
2. **Dispositivo móvel físico:** os testes e capturas em `320×740` e `390×844` foram executados em emulação móvel/toque do Chromium, sem validação em aparelho físico iOS/Android.
3. **Homologação humana:** a aprovação técnica registrada neste relatório não equivale a homologação humana do operador.

---

## 8. Roteiro breve para avaliação humana (HTML offline)

Abra `prototype/offline/nine-shows-p03-r1.html` diretamente no navegador (sem servidor e sem internet):

1. **Agenda e Comercial (`H01`, `M-06`):** clique diretamente em um card da Agenda (abre resumo; o disclosure de radar funciona à parte) e em linhas unitárias e grupos multi-Show no Comercial (`Ver acordo` lista todos os irmãos sem escolher arbitrariamente). Em largura estreita (`320px`), confirme que os 5 itens do menu (`Agenda`, `Comercial`, `Produção`, `Financeiro`, `Artistas`) permanecem visíveis.
2. **Novo Show — preço e madrugada (`H02`, `R5-H01`, `R5-H02`):** adicione duas apresentações, digite `3000` em `Preço do pacote`, alterne para `Por apresentação`, digite `2000` e `1500` (soma `R$ 3.500,00` sem erro artificial), volte a `Preço do pacote` (recupera `3.000,00`), retorne a `Por apresentação` e salve (persiste `R$ 3.500,00`). Digite `01` no horário e saia do campo (`01:00` destaca o bloco âmbar de madrugada imediatamente; `07:00` limpa).
3. **Ficha Comercial (`H03`, `M-01`, `M-02`, `M-04`, `M-05`):** verifique um único botão `Editar` por seção (sem `<details>` duplicados), abra `Editar` cliente e clique em `Cancelar` (fecha limpo e retorna o foco), inclua uma nova apresentação com local pré-preenchido editável e edite o preço de uma apresentação de pacote individual verificando o teto das parcelas.
4. **Financeiro (`H04`, `H05`, `H06`):** em `Noite de Veredas`, confira o sinal (`R$ 3.000,00`) e clique em `Marcar recebido` na parcela final (`R$ 7.000,00`) sem expandir `Identificar recebimento`. Confirme que:
   - a parcela quitada exibe `Previsto`, `Recebido` e `Saldo R$ 0,00` sem `Registrar depósito`;
   - os botões `...` de ações estão claramente visíveis sem hover;
   - `Fechamento do Show` lista as pendências reais e oferece `Identificar recebimento · R$ 7.000,00`;
   - clicar em `Outro depósito` exibe aviso não bloqueante e, caso um depósito excedente seja lançado, o valor aparece como `Excedente` positivo (nunca negativo sob `A receber`/`Falta receber`) e pode ser desfeito pelo menu `...`.

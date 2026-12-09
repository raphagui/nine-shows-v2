# Nine Shows 2.0 — Relatório Consolidado da Missão Corretiva Focal PF (`UX-02B`)

> **Status:** Entrega técnica concluída na branch alvo para avaliação humana. **Não declara homologação humana.**

## 1. Identificação e Artefatos

| Item | Referência |
| :--- | :--- |
| Repositório | `raphagui/nine-shows-v2` |
| Fundação documental | `docs/preproduction-foundation` · checkpoint `6c064b11a11fff9a18642c03c0e838c2f606a8b3` |
| Base funcional exclusiva | `89f8559ca0caa8748dff3b6e7aca4ebe3b09ff74` (`prototype/e5-ux02b-production-finance`) |
| Branch de publicação | `prototype/e5-ux02b-production-finance-fix` |
| HTML técnico offline | `prototype/offline/nine-shows-p03-r1.html` (`835.913` bytes · `0` CR · determinístico 2×) |
| SHA-256 técnico | `64E08639668B57240419043908B161EB8B54B8C46AD6B4E206F831D37401E737` |
| HTML demonstração HO05 offline | `prototype/offline/nine-shows-demo-ho05.html` (`853.333` bytes · `0` CR · determinístico 2×) |
| SHA-256 demonstração HO05 | `4984FDE43BC50943326B8FD589A4DA05E2D398DD8A90149F4692AA9A3F09E0C8` |

---

## 2. Matriz de Cobertura e Causas Corrigidas

| Frente | Causa raiz reproduzida | Correção aplicada | Arquivos principais | Cobertura de testes e evidências | Limitações / preservação |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **PF-C01** · Conferência de destino efetivo em divergência de Pix | `directPaymentQuote` liberava baixa direta em 1 clique mesmo com divergência entre snapshot do lançamento e cadastro atual, podendo gravar destino divergente sem conferência. | `directPaymentQuote` retorna `null` quando `entryPaymentDetails().divergent === true` (recusando `markPaid` e quotes antigas); `savePayment` recusa `destinationChoice === 'pending'`; Financeiro substitui `Marcar pago` por `Conferir e pagar`, abrindo `Conferir e registrar pagamento` com 3 opções explícitas (`No lançamento`, `Cadastro atual`, `Outro destino efetivo`, aceitando destino vazio). Caso comum sem divergência preserva baixa direta em 1 clique. | `prototype/src/production.mjs`, `prototype/src/production-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs` | `pf-fix.test.mjs` (`PF-C01`), `production.test.mjs`, `production.browser.test.mjs` (`B8/A1`), `pf-fix.browser.test.mjs` (`PF-FIX-03`), `06-pfc01-conferir-pix-divergente-1366x680.png` | Preserva snapshot histórico, pagamentos já registrados e liberdade de não obrigar Pix. |
| **PF-C02** · Divergência de beneficiário da comissão sem seletor livre | Em shows com credor histórico diferente do vendedor responsável (ex.: `p03-palco`: `Bia Passo` vs `Ana Torres`), o ajuste de taxa preservava o credor anterior sem oferecer regularização contextual autorizada. | `reviseSection(..., 'rate')` continua bloqueando `input.creditor` arbitrário; adiciona `alignCanonicalCreditor` auditado, permitido **somente** quando existe beneficiário canônico distinto e **zero** direitos constituídos ou pagamentos ativos na comissão. Modal `Ajustar comissão` exibe ambos os titulares e checkbox desmarcado por padrão (`Corrigir credor da comissão para <vendedor>`). Sem beneficiário canônico cadastrado, exibe aviso honesto. | `prototype/src/r1-agreement.mjs`, `prototype/src/settlement-commands.mjs`, `prototype/src/settlement-views.mjs` | `pf-fix.test.mjs` (`PF-C02`), `pf.browser.test.mjs` (`TPF05`), `pf-fix.browser.test.mjs` (`PF-FIX-03`), `07-pfc02-corrigir-credor-comissao-1366x680.png` | Se já houver direitos constituídos ou pagamento registrado, mantém proteção histórica e não oferece sobrescrita. |
| **PF-C03** · Bloqueio por classificação de custos, status `Conferir` e agrupamento do fechamento | Despesa de Produção sem classificação (`unknown`) travava `Fee`/`Comissão` e ocultava a ação de classificar atrás de `<details>`; status `Conferir` podia sair verde (`ok`) com saldo zero; menu oferecia `"parcial"` mesmo quitado; primeira classificação exigia motivo obrigatório. | Ação inline `Definir tipo` + pílula `A classificar` diretamente na linha da despesa; primeira classificação (`unknown -> own\|logistics\|external`) sem motivo obrigatório (reclassificação mantém motivo); `agreedQuote`/`payAgreed` liberam `Fee` e `Comissão` via `advance` (fato econômico sem congelar `show.rights` da carreira); carreira continua protegida até classificar custos; `Conferir` e `Retenção RF-04` nunca ficam verdes (`warn`); remove `"parcial"` quando `left <= 0n` ou `selfPay`; Fechamento agrupa pendências por causa real com atalhos diretos e omite `"Falta pagar · Nine Shows"` duplicado quando `isSelfPay`. | `prototype/src/economics.mjs`, `prototype/src/settlement.mjs`, `prototype/src/r1-agreement.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/r1-finance.mjs` | `pf-fix.test.mjs` (`PF-C03`), `pf-fix.browser.test.mjs` (`PF-FIX-01`), `02-baile-horizonte-pagamentos-classificar-1366x680.png`, `03-baile-horizonte-pos-pagamentos-rf04-1366x680.png` | Não libera divisão da carreira enquanto houver custo não classificado nem mascara RF-04. |
| **PF-C04** · Identificação repetitiva de recebimentos, coerência HO05 e fechamento | Identificação de origem/titular ficava escondida em `<details>Identificar recebimento</details>` fechado (causando pendência repetitiva após baixa direta); corrigir origem exigia abrir modal completo de edição com valor/data e motivo; fixture HO05 misturava contratante (`Produtora Ensaio Sul`) como titular/pagador. | Nas parcelas abertas com `receiptHolder(deal)` inequívoco, exibe checkbox inline visível `[✓] Recebido internamente por <titular>` + botão `Outro titular ou valor` (sem inferência silenciosa no domínio: `G0-3` externo/misto intacto). Novo modal leve `Conferir onde foi recebido` (`originOnly: true`) preserva valor/data e dispensa motivo ao complementar origem ausente. Fixture HO05 separa estritamente contratante (`Produtora Ensaio Sul`), operadora distinta (`Operadora do Show · ensaio` em `Virada da Barra` e `Sessão Paulista`) e `Nine Shows` (`Baile Horizonte` e `Noite da Lapa`). | `prototype/src/receipts.mjs`, `prototype/src/production-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs`, `prototype/src/ho05-demo.mjs` | `pf-fix.test.mjs` (`PF-C04`), `r52.test.mjs`, `r52.browser.test.mjs`, `settlement.browser.test.mjs`, `pf-fix.browser.test.mjs` (`PF-FIX-01`, `02`, `03`), `01-baile-horizonte-recebimentos-1366x680.png`, `08-pfc04-conferir-onde-recebido-1366x680.png` | Alterar titular já confirmado continua exigindo motivo auditado. |
| **PF-L01** · Separação de dados nominais HO05 do HTML técnico | `app.mjs` importava `ho05-demo.mjs` estaticamente e aceitava `?demo=ho05`, embutindo nomes HO05 no artefato técnico offline. | Criados `runtime-config.mjs`, `init-tech.mjs`, `init-ho05.mjs`, `entry-tech.mjs` e `entry-ho05.mjs`; `app.mjs` consome apenas `RUNTIME`; `build-offline.mjs` gera bundles distintos com guarda de vazamento em build que reprova o artefato técnico se qualquer token nominal HO05 aparecer. `?demo=ho05` não ativa HO05 no HTML técnico. | `prototype/src/runtime-config.mjs`, `prototype/src/init-tech.mjs`, `prototype/src/init-ho05.mjs`, `prototype/src/entry-tech.mjs`, `prototype/src/entry-ho05.mjs`, `prototype/src/app.mjs`, `prototype/index.html`, `prototype/scripts/build-offline.mjs` | `pf-fix.test.mjs` (`PF-L01`), `pf-fix.browser.test.mjs` (`PF-FIX-04`), `build-offline.log` | Motor e CSS 100% compartilhados; armazenamento (`nine-shows-demo-ho05-*`) totalmente isolado. |
| **PF-H02** · Ergonomia em notebooks (`1366×768` e altura útil reduzida `640–680px`) | `.catalog-modal[open]` usava `overflow: hidden` enquanto `.r2-modal-body` não tinha rolagem flexível nem rodapé fixo, cortando botões primários em notebooks. | `.r2-modal-body` com `flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain` e rodapé `.actions` sticky (`position: sticky; bottom: 0`); compactação sutil em `@media (max-height: 780px)` preservando integralmente o topo Harmonia e o design R2/R2.1 e UX-01-A. | `prototype/src/styles.css`, `prototype/src/ux01.css` | `pf-fix.browser.test.mjs` (`PF-FIX-04`), `visual-layout-check.log`, `05-modal-corrigir-recebimento-1366x640.png` | Zero overflow horizontal verificado em `1366×768`, `1366×640`, `1440×900`, `1024×900`, `390×844` e `320×740`. |

---

## 3. Reprodução do Cenário Prioritário (`Baile Horizonte · DJ Aimi`) e Bloqueio Aberto de RF-04

### 3.1 Conferência exata dos valores no navegador (`offline/nine-shows-demo-ho05.html`)

| Item financeiro | Valor esperado | Valor reproduzido na UI | Situação após jornada |
| :--- | ---: | ---: | :--- |
| Contratado (Cachê R\$ 3.000,00 + Logística R\$ 1.000,00) | R\$ 4.000,00 | **R\$ 4.000,00** | Confirmado |
| Sinal (30%) | R\$ 1.200,00 | **R\$ 1.200,00** | Recebimento confirmado (`Nine Shows`) |
| Parcela final (70%) | R\$ 2.800,00 | **R\$ 2.800,00** | Recebido em 1 clique com identificação inline (`Recebido integralmente`) |
| Equipe e despesas (Pizza 400 + Lourenço 350 + Translado 280) | R\$ 1.030,00 | **R\$ 1.030,00** | Translado classificado inline (`Definir tipo`) e os 3 itens pagos (`Pago`) |
| Comissão (10% sobre cachê · Samyr) | R\$ 300,00 | **R\$ 300,00** | Pago diretamente antes mesmo da classificação, depois consolidado (`Pago`) |
| Resultado da carreira | R\$ 2.370,00 | **R\$ 2.370,00** | Calculado automaticamente |
| DJ Aimi (60%) | R\$ 1.422,00 | **R\$ 1.422,00** | Pago (`Pago`) |
| Bruno Cardoso (20%) | R\$ 474,00 | **R\$ 474,00** | Pago (`Pago`) |
| Nine Music (20%) | R\$ 474,00 | **R\$ 474,00** | Pago (`Pago`) |
| Fee Nine Shows (10% sobre cachê · `Nine Shows`) | R\$ 300,00 | **R\$ 300,00** | **Retenção RF-04** (bloqueio honesto de auto-pagamento `Nine Shows -> Nine Shows`) |

### 3.2 Bloqueio legítimo de RF-04 e alternativas para decisão humana

Em `Baile Horizonte (Ensaio)`, corrigida a incoerência anterior que usava o contratante como pagador, a `Nine Shows` (`nine-organization`) é simultaneamente:
1. a titular efetiva do caixa recebido e pagadora dos repasses (`terms.holder === terms.payer === 'nine-organization'`); e
2. a beneficiária do Fee de agência (`terms.fee.personId === 'nine-organization'`).

A regra vigente **RF-04** (`settlement.mjs`, coberta por `settlement.test.mjs`) proíbe transferência/auto-pagamento quando `payer === creditor`. Conforme autorizado na missão, **nenhuma regra de RF-04 foi inventada, nenhuma transferência fictícia da Nine para si mesma foi criada e a trava não foi relaxada**. Como resultado:
- Todas as demais etapas de `Baile Horizonte` fluem sem atrito (recebimentos R\$ 4.000,00, classificação inline, custos R\$ 1.030,00, comissão R\$ 300,00 e carreira R\$ 2.370,00 = R\$ 1.422,00 + R\$ 474,00 + R\$ 474,00).
- No cartão **Fechamento do Show**, resta exclusivamente o aviso honesto: `RF-04 · credor e pagador são o mesmo titular em Fee Nine Shows.`

**Alternativas objetivas para decisão humana futura (RF-04):**
- **Alternativa A (Retenção contábil automática de Fee no caixa próprio):** quando `terms.holder === terms.payer === feePerson`, reconhecer a parcela de Fee como **retenção interna do caixa** (sem gerar transferência externa `Nine -> Nine`) assim que o recebimento integral no mesmo titular estiver confirmado, liberando o fechamento com trilha explícita de retenção no demonstrativo.
- **Alternativa B (Confirmação explícita de retenção no fechamento):** manter o item sem `Marcar pago`, porém oferecer ação dedicada `Confirmar retenção em caixa` (distinta de pagamento externo) que documenta a apropriação do Fee sem criar pagamento fictício.
- **Alternativa C (Manter segregação obrigatória de operadora/caixa):** continuar exigindo que a entidade operadora/recebedora do show seja distinta da titular do Fee sempre que houver Fee > 0%.

### 3.3 Fechamento integral legítimo + PDF verificado em cenários permitidos por RF-04

Para comprovar a jornada completa até **Fechado + Demonstrativo PDF** por interações reais no navegador:
- **HO05 · `Virada da Barra (Ensaio)` (Jhow):** operadora distinta (`Operadora do Show · ensaio`) — recebimento integral (R\$ 2.000,00), pagamento de Fee Nine Shows (R\$ 150,00), Comissão Peterson (R\$ 150,00) e Carreira (R\$ 1.700,00 = GP da ZL 170 + Jhow 680 + Nine Music 850), **Concluir fechamento** e **Ver demonstrativo PDF** (`04-virada-barra-fechado-pdf-1366x680.png`).
- **HO05 · `Noite da Lapa (Ensaio)` (DJ Keevin · centavos):** R\$ 1.000,01 com Fee 0% e divisão 50/50 em centavos (R\$ 500,01 + R\$ 500,00), sinal confirmado, repasses quitados, **Concluir fechamento** e **Ver demonstrativo PDF**.
- **Edição técnica · `Noite de Veredas` (`p03-palco`):** jornada completa de recebimentos, pagamentos e fechamento com PDF preservada (`settlement.browser.test.mjs`, `r52.browser.test.mjs`).

---

## 4. Logs Reais de Testes, Acessibilidade e Evidências

Todos os logs reais foram persistidos em `reviews/evidence/ux02b-pf-fix/logs/`:

| Verificação | Comando | Resultado real | Log persistido |
| :--- | :--- | :--- | :--- |
| Build offline determinístico (2× técnico + 2× HO05) | `npm run build:offline` / `build:offline:demo` | **PASS** (hashes idênticos, `0` CR, `0` vazamentos HO05 no técnico) | `reviews/evidence/ux02b-pf-fix/logs/build-offline.log` |
| Testes unitários + domínio + PF-fix | `npm test` | **126 / 126 PASS** (`0` falhas) | `reviews/evidence/ux02b-pf-fix/logs/unit-test.log` |
| Regressão completa de navegador (Playwright) | `npm run test:browser` | **110 / 110 PASS** (`0` falhas · `286,4s`) | `reviews/evidence/ux02b-pf-fix/logs/browser-test.log` |
| Auditoria de acessibilidade (`axe-core`) | `npm run test:a11y` | **PASS** (`0` violações WCAG A/AA em `1440×900`, `390×844` e `1024×900`; `incomplete` restrito a verificações manuais conhecidas do `axe`) | `reviews/evidence/ux02b-pf-fix/logs/a11y-test.log` |
| Evidências de controle e fechamento | `npm run evidence` | **PASS** (`92` avaliações, `0` violações em `1440`, `390`, `320` e `1024`) | `reviews/evidence/ux02b-pf-fix/logs/evidence.log` |
| Validação de PDF (`pdfinfo`) | `npm run test:pdf` | **Limitação de ambiente:** `spawnSync pdfinfo ENOENT` (utilitário `poppler/pdfinfo` ausente neste host Windows); geração e download de PDF verificados em `settlement.browser.test.mjs`, `r52.browser.test.mjs` e `pf-fix.browser.test.mjs` | `reviews/evidence/ux02b-pf-fix/logs/pdf-test.log` |
| Geometria de modais (1366×640/680) e overflow (6 viewports) | `capture-pf-fix-evidence.mjs` | **PASS** (`0` erros, `0px` overflow em 6 viewports, `4/4` modais com CTA visível) | `reviews/evidence/ux02b-pf-fix/logs/visual-layout-check.log` |

### Evidências visuais proporcionais (`reviews/evidence/ux02b-pf-fix/`)

1. `01-baile-horizonte-recebimentos-1366x680.png` — Identificação inline visível `[✓] Recebido internamente por Nine Shows` na parcela final.
2. `02-baile-horizonte-pagamentos-classificar-1366x680.png` — `Definir tipo` inline em `Translado`, `Marcar pago` desbloqueado em `Samyr` e `Retenção RF-04` em `Fee Nine Shows`.
3. `03-baile-horizonte-pos-pagamentos-rf04-1366x680.png` — Valores exatos de `Baile Horizonte` todos quitados, restando apenas a retenção honesta de RF-04 no Fechamento.
4. `04-virada-barra-fechado-pdf-1366x680.png` — Fechamento integral legítimo em `Virada da Barra` com botão `Ver demonstrativo PDF`.
5. `05-modal-corrigir-recebimento-1366x640.png` — Modal em altura útil reduzida de notebook (`1366×640`) com rolagem interna e rodapé `Salvar correção` totalmente visível.
6. `06-pfc01-conferir-pix-divergente-1366x680.png` — Conferência contextual do destino efetivo (3 opções explícitas) quando há divergência de Pix.
7. `07-pfc02-corrigir-credor-comissao-1366x680.png` — Correção contextual de credor da comissão (sem seletor livre de credores).
8. `08-pfc04-conferir-onde-recebido-1366x680.png` — Modal leve `Conferir onde foi recebido` sem exigir reedição de valor/data ou motivo ao complementar origem ausente.

---

## 5. Roteiro Humano Curto (Foco no Fechamento Financeiro)

> Abra `prototype/offline/nine-shows-demo-ho05.html` diretamente no navegador (sem servidor e sem internet), em notebook (`1366×768` ou janela reduzida).

1. **Perfil:** selecione **Bruno Cardoso (ADMIN · Vendas/Fin.)** no seletor do topo e acesse **Financeiro**.
2. **Baile Horizonte (DJ Aimi) — jornada completa até o limite honesto de RF-04:**
   - Em **Recebimentos**, clique em **Conferir sinal** → **Confirmar recebimento do sinal** (R\$ 1.200,00).
   - Observe na **Parcela final (R\$ 2.800,00)** a confirmação já visível `[✓] Recebido internamente por Nine Shows`. Clique em **Marcar recebido** (1 clique) e verifique `Recebido integralmente` (R\$ 4.000,00) sem alerta repetitivo de origem.
   - Vá para **Pagamentos**: pague **Samyr (R\$ 300,00)** antes mesmo de classificar o Translado; clique em **Definir tipo** na linha do **Translado Ensaio Norte** → **Confirmar tipo** (sem precisar inventar motivo).
   - Confira os números: **Custos R\$ 1.030,00 · Fee R\$ 300,00 · Comissão R\$ 300,00 · Carreira R\$ 2.370,00** (`DJ Aimi 1.422,00 · Bruno Cardoso 474,00 · Nine Music 474,00`).
   - Clique em **Marcar pago** em **Pizza**, **Lourenço**, **Translado**, **DJ Aimi**, **Bruno Cardoso** e **Nine Music**.
   - Confirme no cartão **Fechamento do Show** que resta apenas o aviso honesto de **RF-04** (`Fee Nine Shows · mesmo titular`), para sua decisão entre as Alternativas A, B ou C da Seção 3.2.
3. **Fechamento completo + PDF (Virada da Barra · Jhow e Noite da Lapa · DJ Keevin):**
   - Volte para **Financeiro**, abra **Virada da Barra (Ensaio)**, clique em **Marcar recebido**, pague todos os 5 repasses (incluindo Fee Nine Shows) e clique em **Concluir fechamento** → **Confirmar fechamento** → **Ver demonstrativo PDF**.
   - Opcionalmente, repita em **Noite da Lapa (Ensaio)** para validar o fechamento com centavos (`R$ 500,01` e `R$ 500,00`).
4. **Conferências contextuais rápidas (edição técnica `prototype/offline/nine-shows-p03-r1.html`):**
   - Confirme que nenhum nome HO05 aparece (mesmo acrescentando `?demo=ho05` na URL).
   - Em **Noite de Veredas**, aba **Pagamentos**, clique em `10% ✎` na linha de **Comissão de venda** e confira a opção contextual de correção para **Ana Torres** (sem seletor livre).
   - Em **Recebimentos**, desmarque `[✓] Recebido internamente...` antes de **Marcar recebido**, e use o botão leve **Conferir onde foi recebido** para complementar a origem em 1 clique.
   - Abra um modal longo (ex.: `Corrigir recebimento`) e verifique que o botão principal permanece visível no rodapé sem cortes.

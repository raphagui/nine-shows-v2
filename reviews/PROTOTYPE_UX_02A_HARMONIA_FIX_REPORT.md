# Relatório Técnico Focal · Correção HARM-C01 / HARM-C02 (Harmonia Comercial)

- **Data:** 08/12/2026
- **Repositório:** `raphagui/nine-shows-v2`
- **Branch de entrega:** `prototype/e5-ux02a-harmonia-fix`
- **Base exclusiva:** `ed2f57959d6f4b0c1994eaab2ee43480dd74875c` (`prototype/e5-ux02a-harmonia`)
- **Revisão orientadora:** `reviews/PROTOTYPE_UX_02A_HARMONIA_REVIEW.md` (`origin/docs/preproduction-foundation`, checkpoint `574fca8a21cc4ed5dc4da120607f9bd5121107cd`)
- **Situação:** Entrega técnica corretiva focal concluída para revisão independente do ChatGPT e posterior avaliação humana. **Não homologada automaticamente.** Sem merge, PR, deploy, avanço de escopo (Produção, Fee/comissão, UX-03, PF) ou alterações na 1.x.

---

## 1. Artefato offline publicado

- **Arquivo:** `prototype/offline/nine-shows-p03-r1.html`
- **Tamanho:** `750330` bytes (UTF-8, `0` bytes CR / LF puro, sem `<script type="module">` ou `<link rel="stylesheet">` externos)
- **SHA-256 (execução 1 e execução 2 idênticas):** `1157a7ff7a1e2247899ff8db7d838aed79f6f53b2691439fa8334a2d29df3c6f`
- **Log real:** [`reviews/logs/harmonia-fix-build.log`](logs/harmonia-fix-build.log) (`exit_code=0`)

---

## 2. HARM-C01 · Projeção e persistência divergentes em edição por apresentação

### Causa raiz confirmada
Em `prototype/src/domain.mjs`, `projectAgreementEdit` mantinha `price`/`composition` da ficha atual a partir do estado anterior quando não havia quote top-level (caso padrão de `agreementEditInput` em modo `individual`, que envia `priceMode: 'individual'` e `showQuotes` indexados por ID), embora `nextDeal.shows` já aplicasse `showQuotes`. Em seguida, `editAgreement` gravava os alvos de `showQuotes`, mas:
1. Executava `Object.assign(show, { price, artistValue, composition })` ao final, sobrescrevendo a ficha atual com os valores antigos;
2. Calculava `showRevision` contra `price`/`composition` antigos e excluía `target.id === show.id` do histórico do loop de `showQuotes`, omitindo a auditoria da ficha atual.

### Correção aplicada
- **`prototype/src/domain.mjs` (`projectAgreementEdit`, `editAgreement`, `editPactedShowValues`):**
  - Fonte única da projeção: `nextShow` é resolvido a partir de `nextDeal.shows` (já incluindo `input.showQuotes`), e `price`, `composition` e `base` derivam diretamente desse `nextShow`.
  - Em `editAgreement`, cada apresentação em `deal.shows` recebe exatamente o estado projetado em `nextDeal.shows`, preservando `artistValue` e demais campos (incluindo compatibilidade com fichas legadas sem `composition`, verificada em `R07`), auditando cada apresentação alterada exatamente uma vez.
  - Adicionada guarda de domínio em `editPactedShowValues` rejeitando acordos puramente individuais (`priceMode === 'individual' && explicitTotal == null`).

### Reprodução real Antes vs Depois (mesmo estado mínimo `ana`, A=`500000`, B=`450000`, `artistValue` `[200000, 180000]`)

| Caso | Antes (`ed2f579`) — prévia / salvo / membros / `agreementValue` / hist | Depois (`harmonia-fix`) — prévia / salvo / membros / `agreementValue` / hist |
|---|---|---|
| Ficha A, A=6000 B=4500 | `1050000` / `1050000` / `[500000, 450000]` / `950000` / `[0, 0]` | `1050000` / `1050000` / `[600000, 450000]` / `1050000` / `[1, 0]` |
| Ficha A, A=5000 B=5500 (controle) | `1050000` / `1050000` / `[500000, 550000]` / `1050000` / `[0, 1]` | `1050000` / `1050000` / `[500000, 550000]` / `1050000` / `[0, 1]` |
| Pacote 9500 → individual, ficha B, A=4000 B=4000 | `800000` / `800000` / `[400000, 450000]` / `850000` / `[1, 0]` | `800000` / `800000` / `[400000, 400000]` / `800000` / `[1, 1]` |
| Ficha B, A=5000 B=6000 | `1100000` / `1100000` / `[500000, 450000]` / `950000` / `[0, 0]` | `1100000` / `1100000` / `[500000, 600000]` / `1100000` / `[0, 1]` |

Em todos os casos pós-correção, `artistValues` permaneceram `[200000, 180000]` e os IDs/evidências/recebimentos/fechamentos emitidos permaneceram íntegros.

---

## 3. HARM-C02 · Ajuste conjunto de valor em Editar parcelas

### Causa raiz confirmada
Em `prototype/src/app.mjs` (`editCommercial`, `kind === 'installments'`) e `prototype/src/views.mjs` (`installmentsDialog`):
1. Qualquer acordo multiartista exibia um campo único `jointTotal` e enviava `{ total }` top-level — inclusive em modo `individual`, onde `projectAgreementEdit` mantinha `priceMode: 'individual'` e `explicitTotal: null`, gravando a parcela e criando `priceHistory` sem alterar o preço;
2. Em solo `breakdown` (`fee + logistics`) e pacote `breakdown`/`fee`/`client`, o ajuste conjunto enviava `pricingMode: 'global'` ou `total` sem `packageMode`, destruindo a composição ativa (`fee`/`logistics` zerados) ou divergindo dela, além de aplicar `useCalculatedTotal: true` silenciosamente em solo `fee`/`client`.

### Correção aplicada
- **`prototype/src/domain.mjs` (`installmentsJointMode`, `projectAgreementEdit`):**
  - Nova função pura `installmentsJointMode(deal, show)` define quando um único campo representa fielmente a composição ativa (`inline: true`: solo `global`/`mixed`, solo `fee`/`client` sem `show.price` anterior discrepante, pacote `global`/`mixed`/`fee`/`client` sem `priceBasis`) vs. quando exige a composição/escopo completo (`inline: false`: solo `breakdown`, solo `fee`/`client` com total anterior registrado, pacote `breakdown`, multiartista `individual`, acordo com `priceBasis`).
  - Guarda explícita em `projectAgreementEdit`: rejeita `total` top-level não vazio em acordo `individual` sem escolha explícita de `priceMode: 'package'`, sem criar `priceHistory` nem mutar parcelas.
- **`prototype/src/views.mjs` (`installmentsDialog`, `agreementDialog`) & `prototype/src/app.mjs` (`installmentsJointPatch`, `refreshInstallments`, `contextAction`, `editCommercial`):**
  - Em casos `inline: true`, prévia (`refreshInstallments`) e persistência (`editCommercial`) usam o mesmo `installmentsJointPatch` projetado por `projectAgreementEdit`, preservando a modalidade ativa (`global`, `mixed`, `fee`, `client` solo/pacote) e a composição parcial conhecida (sem `useCalculatedTotal` silencioso).
  - Em casos `inline: false` (`breakdown` solo/pacote, multiartista `individual`, total anterior discrepante, `priceBasis`), o modal **não exibe campo concorrente de total**: apresenta orientação contextual e a ação **`Revisar valor e parcelas na negociação`** (`data-action="continue-joint-agreement"`), que transfere o rascunho atual das parcelas para `Editar negociação` com a seção de parcelas já aberta, permitindo revisão atômica válida em uma única operação (ou cancelamento sem persistência). Erros de teto de parcela (`error.field === 'installments'`) auto-abrem o bloco `[data-joint-price]`.

### Reprodução real Antes vs Depois

| Caso | Antes (`ed2f579`) | Depois (`harmonia-fix`) |
|---|---|---|
| Individual `950000` + tentativa `{ total: '8000' }` com parcela `8000` | Salvou parcela `800000`, `total` ficou `950000`, `priceHistoryLen: 1` sem alterar preço | Domínio lança erro explícito (`Este acordo usa preço por apresentação...`), `priceHistoryLen: 0`, `installments` intactas; UI remove input concorrente e transfere rascunho das parcelas para `Editar negociação` (`Por apresentação`) |
| Solo `breakdown` (`fee 700000`, `logistics 300000`) em revisão conjunta para `9000` | Trocou modo para `global`, `price: 900000`, `fee: null`, `logistics: null` (perda de composição no histórico) | UI não oferece input global destrutivo (`inline: false`); continuidade em `Editar negociação` preserva rascunho das parcelas e salva `mode: 'breakdown'`, `fee: 650000`, `logistics: 250000`, `commercialValue: 900000`, `installment: 900000` |

### Evidência visual focal da alteração de fluxo
- [`reviews/evidence/harmonia-fix/01-editar-parcelas-breakdown-contextual.png`](evidence/harmonia-fix/01-editar-parcelas-breakdown-contextual.png) — Modal `Editar parcelas` aberto em apresentação solo `breakdown` exibindo orientação contextual e ação `Revisar valor e parcelas na negociação` no lugar do input global destrutivo. As 15 capturas intactas da entrega anterior não foram repetidas.

---

## 4. Verificações executadas e logs reais

Ambiente: Windows, Node `v24.22.3` (via `fnm`), Chrome local via `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

| Suíte / Verificação | Resultado real | Exit code | Log |
|---|---|---|---|
| `npm run build:offline` (2x + determinismo + UTF-8 LF) | `750330` bytes, `0` CR, SHA-256 idêntico | `0` | [`harmonia-fix-build.log`](logs/harmonia-fix-build.log) |
| `npm test` (unitário completo + novos testes HARM-C01/C02) | **115/115 pass** (0 fail, 0 skipped) | `0` | [`harmonia-fix-unit.log`](logs/harmonia-fix-unit.log) |
| `npm run test:browser` (E2E completo + novos E2E HARM-C01/C02) | **102/102 pass** (0 fail, 0 skipped) | `0` | [`harmonia-fix-browser.log`](logs/harmonia-fix-browser.log) |
| `npm run test:a11y` (axe-core automatizado) | **104 auditorias**, **0 violações** (`23` com `incomplete`) | `0` | [`harmonia-fix-a11y.log`](logs/harmonia-fix-a11y.log) |
| `npm run evidence` (auditoria P03-R1; `reviews/evidence/p03-r1` restaurado) | **92/92 avaliações**, **0 violações** (`28` com `incomplete`) | `0` | [`harmonia-fix-evidence.log`](logs/harmonia-fix-evidence.log) |
| `npm run test:pdf` (`pdfinfo`) | **Não executado**: `pdfinfo` indisponível no ambiente Windows (`pdfinfo_available=False`). Geração/imutabilidade de PDF continuam cobertas pelas suítes unitária e browser; validação estrutural externa via `pdfinfo` não reivindicada. | — | — |

> Nota de transparência: auditoria automatizada `axe-core` com 0 violações não equivale a conformidade WCAG integral; `23` linhas em `test:a11y` e `28` linhas em `evidence` reportam verificações `incomplete` conhecidas do motor `axe`.

---

## 5. Arquivos alterados nesta correção

- `prototype/src/domain.mjs`
- `prototype/src/views.mjs`
- `prototype/src/app.mjs`
- `prototype/tests/harmonia.test.mjs`
- `prototype/tests/harmonia.browser.test.mjs`
- `prototype/offline/nine-shows-p03-r1.html`
- `reviews/PROTOTYPE_UX_02A_HARMONIA_FIX_REPORT.md`
- `reviews/evidence/harmonia-fix/01-editar-parcelas-breakdown-contextual.png`
- `reviews/logs/harmonia-fix-{build,unit,browser,a11y,evidence}.log`

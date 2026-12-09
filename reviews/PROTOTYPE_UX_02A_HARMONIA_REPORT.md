# Relatório Técnico — Harmonia Comercial (HARM-01 a HARM-05)

- **Status da entrega:** Entrega técnica pronta para revisão do ChatGPT e posterior avaliação humana (**não homologada**).
- **Data:** 08/12/2026
- **Branch publicada:** `prototype/e5-ux02a-harmonia`
- **Commit-base exclusivo:** `d980bc9ab6b187f1a5eaf29b2a6e2e9b18039cc1` (`prototype/e5-ux02a-new-show-parity`)
- **Checkpoint documental autorizado (`origin/docs/preproduction-foundation`):** `c5f25407d5cc065b2b9afecdcaab7424d324e9a0`
- **Referência visual/interativa aprovada:** `docs/design/NINE_UX_STUDY_02_A_HARMONIA.html` (blob `cdd568080a03cf64089c06f9aad7b1cff7b8bc89`)
- **HTML offline gerado:** `prototype/offline/nine-shows-p03-r1.html`
  - **Tamanho:** `745.353` bytes · **SHA-256:** `baf95d3ed2fb39b3368766fb65b269eee50da3544942022cad023347c2b287ba`
  - **Quebras de linha:** `0` CRLF / `0` CR (LF puro; teste `A-02` LF vs CRLF aprovado em `harmonia-unit.log`).

---

## 1. Matriz Focal — HARM-01 a HARM-05

| ID | Ligação PAR | Critério e implementação | Verificação real (testes + logs) | Evidências visuais (`reviews/evidence/ux-02a-harmonia/`) |
| --- | --- | --- | --- | --- |
| **HARM-01** | `PAR-H01` | Shell único em todos os setores acessíveis (`Agenda`, `Comercial`, `Novo Show`, `Ficha`, `Produção`, `Financeiro`, `Artistas`): `body.r1-shell` ativo em todas as rotas (`app.mjs`), regras unificadas em `ux01.css` (`1320px` externo / `1260px` conteúdo, `padding: 14px max(24px, calc((100vw - 1260px)/2))`), remoção de `.future-area` inerte (`Gestão`) em `views.mjs`; layouts internos e permissões preservados; quebra mobile sem overflow. | `harmonia.test.mjs` (`HARM-01`), `harmonia.browser.test.mjs` (`HARM-01`: `brandLeft`, `profileRight` e `wrapWidth` alinhados em `<= 2px` nos 6 módulos em 1440px e 5/5 links visíveis em 320px + linha clicável `P12`), `r52.browser.test.mjs` (`M-06`). | `01-before-agenda-1440.png` vs `01-after-agenda-1440.png`; `02-before-financeiro-1440.png` vs `02-after-financeiro-1440.png`; `03-after-producao-1440.png`; `04-after-artistas-1440.png`; `12-mobile-header-390.png` |
| **HARM-02** | `PAR-H02` | Novo Show com 4 composições e campos exclusivamente ativos (removidos os atalhos redundantes `Componentes já conhecidos` e `Detalhar valores por artista` de `views.mjs`); pacote vs por apresentação e preservação de valores ocultos (`R52-C01`) intactos. Complementação parcial de valor global (pacote e solo/apresentação individual) e registro de valores individuais pactuados movidos para ações discretas e modais focados na Ficha (`#edit-partial`, `#edit-pacts`) com total preservado, teto em centavos e zero rateio/suposição. | `harmonia.test.mjs` (`HARM-02`), `harmonia.browser.test.mjs` (`HARM-02`), `parity-new-show.browser.test.mjs` (`T03`, `T04 + R52-C01 E2E`), `r4.browser.test.mjs`. | `05-novo-global-clean-1440.png`; `06-novo-split-solo-1440.png`; `07-ficha-harmonia-1440.png` |
| **HARM-03** | `PAR-H03` | Ficha separada em 3 cartões limpos (`Negociação`, `Parcelas combinadas` com barra de progresso, `Condições especiais`). Modal `Editar negociação` (`#edit-agreement`) reutiliza o mesmo componente de 4 composições do Novo Show (sem formulário legado nem condições empilhadas) e inclui ajuste conjunto colapsável de parcelas (`[data-joint-installments]`, auto-aberto ao atingir teto) para revisões válidas; modal dedicado `Editar parcelas` (`#edit-installments`) sincroniza valor/%/datas/total/saldo e oferece ajuste conjunto opcional do valor. Cancelar não grava; `M05`, `R4.3`, recebimentos, histórico e escopo preservados. | `harmonia.test.mjs` (`HARM-03`), `harmonia.browser.test.mjs` (`HARM-03`), `r52.browser.test.mjs` (`M-05`), `browser.test.mjs` (`S97/S98`, `S99`, `S97 R4.3`). | `07-ficha-harmonia-1440.png`; `08-modal-parcelas-1440.png` |
| **HARM-04** | `PAR-H03` | Ficha exibe `Condições especiais` com identificação clara do contexto (`Condições desta apresentação · <Artista>` vs `Condições comuns do acordo`), botão `Visualizar` Rider (reutilizando `viewRiderDialog`) e modal compacto `Editar condições especiais` (`#edit-conditions` / `#edit-deal-conditions`) com cabeçalho/rodapé fixos, checkboxes condicionais que preservam valores ao recolher, compatibilidade com registros prévios/legados (`show.specialConditions` e `rehearsal`) e retorno de foco. | `harmonia.browser.test.mjs` (`HARM-04`), `r52.test.mjs` (`B-01`), `r4.browser.test.mjs`, `browser.test.mjs` (`S87/C`). | `07-ficha-harmonia-1440.png`; `09-modal-rider-condicoes-1440.png` |
| **HARM-05** | `PAR-H04` / `PAR-C01` | `Informar sinal`, `Anexar contrato assinado` e `Utilizar sinal existente` migrados para `<dialog class="h-modal">` com cabeçalho e rodapé fixos (ficha estática limpa, zero `.evidence-form` inline). `showScopeLine` / `showScopeCard` desambiguam apresentações por `Artista + Evento + Data comercial + Horário + D+1 (data efetiva) + Situação`, seleção estritamente por `id` e default preservado (apenas a apresentação atual marcada). Comprovante de sinal permanece opcional; contrato assinado mantém validação; reuso amplia abrangência sem duplicar recebimento; cancelar não grava; erro preserva campos e `requestId`; foco retorna. | `harmonia.test.mjs` (`HARM-05 / PAR-C01`), `harmonia.browser.test.mjs` (`HARM-05 / PAR-C01` desktop + 320px), `r4.browser.test.mjs` (`extend-signal` 320/390/1024/1440), `browser.test.mjs` (`S68/S23/S24`, `S27/S29/S30`, `S93`). | `07-ficha-harmonia-1440.png`; `10-modal-sinal-c01-1440.png`; `11-modal-contrato-1440.png`; `13-mobile-modal-sinal-320.png` |

---

## 2. Correção de rastreabilidade documental anterior (P08 / P09 / P12)

Conforme solicitado na revisão `PROTOTYPE_UX_02A_NEW_SHOW_PARITY_REVIEW.md` e na missão `PROTOTYPE_UX_02A_HARMONIA_MISSION.md`, corrige-se aqui o mapeamento dos IDs do portão anterior (`PROTOTYPE_UX_02A_PARITY_GATE.md`), preservados integralmente nesta entrega (sem fabricar logs históricos do commit anterior):
- **P08 · Parcelas combinadas (valor ↔ %, teto sobre total conhecido, barra lateral, sem criar recebimentos):** coberto em `parity-new-show.browser.test.mjs` (`T05`), `harmonia.browser.test.mjs` (`HARM-03`) e `browser.test.mjs` (`S97/S98`, `S97 R4.3`).
- **P09 · Complementos compactos (Rider + exclusividade/passagem de som/ensaio condicionais preservando rascunho; Outra data pertence a P04):** coberto em `parity-new-show.browser.test.mjs` (`T07`, `T02`) e `harmonia.browser.test.mjs` (`HARM-04`).
- **P12 · Regressão de Agenda, Comercial e Ficha (linhas clicáveis, agrupamentos, filtros, retorno, permissões e responsividade 320/390/1024/1440):** coberto em `r52.browser.test.mjs` (`H01`, `H03`, `H04–H06`, `M-06`), `harmonia.browser.test.mjs` (`HARM-01`), `r4.browser.test.mjs` e `browser.test.mjs`.

---

## 3. Alterações de domínio e justificativa de ajustes em testes legados

### Domínio (`prototype/src/domain.mjs`)
- **`projectAgreementEdit` e `editAgreement`:** estendidos de forma retrocompatível para aceitar composição de pacote (`packageMode`/`packageFee`/`packageLogistics`), troca `priceMode` (`package`/`individual`), edição de múltiplas apresentações em `showQuotes` (preservando `M-05`), e omissão de `terms` ou `installments` quando um modal focado edita apenas uma dimensão. Nenhuma regra que vede revisão de preço após evidência foi introduzida; todas as validações de teto, recebimentos, permissões e histórico permanecem intactas.
- **`editPartialComposition(state, deal, show, role, input)`:** permite complementar `fee`/`logistics` conhecidos em pacote global ou apresentação solo/individual global, preservando o total negociado, validando teto em centavos e sem inferir o restante.
- **`editPactedShowValues(state, deal, role, input)`:** permite registrar valores individuais efetivamente pactuados em pacote (`>= 0`, soma `<= total`), preservando `deal.total`/`explicitTotal`, sem rateio automático.

### Testes legados adaptados (zero assertivas materiais reduzidas)
- **`prototype/tests/parity-new-show.browser.test.mjs` (`T03`, `T04`):** complementação parcial (`#edit-partial`) e verificação de ausência dos atalhos redundantes no Novo Show conforme `HARM-02`; `R52-C01` E2E preservado nos dois sentidos.
- **`prototype/tests/r4.browser.test.mjs`:** seletor do botão submit do modal `extend-signal` (`button[type="submit"]`), marcação do checkbox `rehearsalOn` no modal condicional `HARM-04`, e complementação parcial de pacote global via `#edit-partial` (`HARM-02`).
- **`prototype/tests/r52.browser.test.mjs` (`M-05`):** preenchimento do campo individual `[name="sh-0-price"]` e abertura de `[data-joint-installments]` na edição do acordo (`HARM-03`).
- **`prototype/tests/browser.test.mjs`:** atualização dos seletores de `[data-form="agreement"]` (`[name="price"]`, `[name="fee"]`, `[name="logistics"]`, `[data-agreement-detail]`, `[data-joint-installments]`, `#edit-installments`), `.h-conditions-panel` (`S87/C`), `#edit-partial` (`S99`), seleção `Por apresentação` (`S91`/`S95`), fechamento do modal `Informar sinal` antes de abrir `Informar data do evento` (`S68`, refletindo modal único ativo `HARM-05`), e verificação dos fatos preservados da evidência após reagendamento em `S93` (já que o rótulo `Abrange` agora exibe a data/horário atualizados por `PAR-C01`).

---

## 4. Execução final completa e logs reais publicados

Todos os comandos abaixo foram executados sobre o estado final publicado (pós-build offline e pós-refinamento visual), com `stdout`/`stderr` e código de saída gravados em `reviews/logs/`:

| Verificação | Resultado real | Exit code | Log publicado |
| --- | --- | --- | --- |
| `npm run build:offline` | `nine-shows-p03-r1.html` gerado (`745.353` bytes, LF puro) | `0` | `reviews/logs/harmonia-build.log` |
| `npm test` | **113/113 aprovados** (`0` falhas; inclui `harmonia.test.mjs` 4/4 e `A-02` LF/CRLF) | `0` | `reviews/logs/harmonia-unit.log` |
| `npm run test:browser` | **100/100 aprovados** (`0` falhas nas 8 suítes Playwright) | `0` | `reviews/logs/harmonia-browser.log` |
| `npm run test:a11y` | **104/104 auditorias com `0` violações WCAG 2.1 AA** (1440/1024/390/320px) | `0` | `reviews/logs/harmonia-a11y.log` |
| `npm run evidence` | **92/92 avaliações P03-R1 com `0` violações** (binários históricos `p03-r1` preservados sem diff) | `0` | `reviews/logs/harmonia-evidence.log` |
| `npm run test:pdf` | **Não executado / bloqueado por ambiente:** utilitário externo `pdfinfo` ausente no Windows (`ENOENT`). Geração, download e imutabilidade de PDF seguem exercitados em `settlement.browser.test.mjs`, sem alegar validação estrutural de `pdfinfo`. | — | — |

---

## 5. Limites preservados

Execução encerrada estritamente após a entrega da **Harmonia Comercial (`HARM-01`–`05`)**. Não houve avanço para Produção integral, Fee/comissão (`R52-H05`), formulários compartilhados Produção/Financeiro (`R52-H06`), `UX-03`, `RF-04`, `C5`, merge, PR, deploy ou alterações na versão `1.x`.

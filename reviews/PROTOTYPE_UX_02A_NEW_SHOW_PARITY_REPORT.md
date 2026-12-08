# Relatório Técnico — Recuperação de Paridade do Novo Show (UX-02A-R5.2)

- **Status da entrega:** Entrega técnica pronta para revisão do ChatGPT e posterior avaliação humana (**não homologada**).
- **Data:** 08/12/2026
- **Branch publicada:** `prototype/e5-ux02a-new-show-parity`
- **Commit-base exclusivo:** `5720fd8f451ec70f7554756bc5d731921db979a6`
- **Checkpoint documental de referência (`origin/docs/preproduction-foundation`):** `e06c9cda3900072c519aa94bdb450262df54ac69`
- **Referência visual e de interação obrigatória:** `docs/design/NINE_UX_STUDY_02_A_R5_2.html` (blob `30f9aa9972bb207ca37f840f8fc100729d4412fb`, 111.491 bytes)
- **HTML offline gerado:** `prototype/offline/nine-shows-p03-r1.html`
  - **Tamanho:** 700.105 bytes
  - **SHA-256:** `f39860c3293db23bb4ad2d35caa4edfa61208867806b71e664142741048afa1a`
  - **Quebras de linha:** 100% LF (`0` ocorrências de CRLF/CR); determinismo LF vs CRLF comprovado por teste automatizado com SHA-256 idêntico.
  - **Dependências externas:** `0` requisições de rede (únicas strings `http(s)://` no arquivo são comentários de licença OFL da fonte Inter embutida em base64).

---

## 1. Mapeamento objetivo de componentes (`NINE_UX_STUDY_02_A_R5_2.html` → motor integrado)

| Componente / Bloco no R5.2 | Implementação integrada (`prototype/src/`) | Conexão com o motor de domínio |
| --- | --- | --- |
| Layout 2 colunas + resumo lateral sticky (`.formgrid`, `.formsection`, `aside.sticky`) | `views.mjs` (`newView`, `draftSummaryAside`), `styles.css` (`.r5-new-layout`, `.r5-sections-host`, `.r5-aside`) | 5 cartões numerados (`01 · Identificação` a `05 · Complementos`) + cartão de resumo ao vivo + nota de rascunho na sessão |
| Identificação vertical de artistas (`selectMembers`, `.member-list`, `.member-card`, `addArtist()`) | `views.mjs` (`draftSelectMembers`, `addArtistDialog`), `app.mjs` (`openAddArtistModal`, handler `remove-show`) | Lista vertical sem matriz; `+ Adicionar artista` exclui artistas já no acordo; remoção conserva valores quando volta para 1 apresentação |
| Acesso institucional do ADMIN + venda própria | `domain.mjs` (`clientsFor`, `createClient`, `addDeal`), `views.mjs` (`draftSelectMembers`, `clientOptionLabel`, `clientPrivateDetails`, `commercialView`), `app.mjs` (troca de `owner`) | Padrão `owner: ui.role` (`admin` vende em nome próprio); `clientsFor(state, 'admin')` exibe carteira própria + de vendedores sem transferir titularidade; atribuição a vendedor registra autoria distinta; filtro `commercialOwner` inclui ADMIN |
| Cliente e Local com preview rico + modais contextuais (`catSelect`, `selectionPreview`, `catalog()`) | `views.mjs` (`catalogField`, `clientPrivateDetails`, `venuePreviewDetails`, `catalogDialog`), `app.mjs` (`openCatalog`, `showClientContact`, `reuseVenue`) | Preview estruturado `<dl class="r5-facts">` com badge `Selecionado` (ou `Carteira de <vendedor>` para ADMIN); busca colapsável (`<details class="catalog-search">`); CEP/UF/internacional intactos |
| Evento e local compartilhados (`.r5-event`, data comum única + override local) | `views.mjs` (`newView` seção 02, `.r5-venue-override`), `app.mjs` (`syncDraft`, `draft.common`) | Nome do evento, data comercial e local preenchidos uma única vez; edição de dados comuns propaga somente às apresentações vinculadas, sem sobrescrever exceções individuais |
| Apresentações + exceção contextual + madrugada sem duplicação (`scheduleCards`, `r52NightRelevant`, `r52RefreshNight`) | `views.mjs` (`draftScheduleCards`, `nightHint`, `effectiveHint`, `nightCheckboxLabel`), `app.mjs` (`refreshRadar`, `toggle-override`) | Destaque âmbar `.r52-night.night-relevant` para `< 07:00` ou `overnight`; data efetiva única em `[data-night-effective]` (R52-H04 corrigido); botão `Outra data / local` por artista; radar não bloqueante por apresentação |
| Negociação 4 caminhos solo + pacote vs por apresentação (`r52DraftQuoteFields`, `r52RefreshDraftQuote`, `.quote-choice`, `.r52-price-total`) | `views.mjs` (`draftPricingSection`, `draftSinglePricingFields`), `domain.mjs` (`projectPackageQuote`, `addDeal`), `app.mjs` (`draftQuote`, `refreshDraftPricingVisibility`, `refreshDraftSummary`), `numeric-inputs.mjs` (`checkNumericInputs`) | Seletor único de 4 composições sem campo redundante `Forma do valor`; cartões clicáveis `Preço do pacote` vs `Por apresentação`; toggle `Detalhar valores por artista (opcional)`; total ativo `.r52-price-total`; validação ignora campos inativos (`[hidden]`, `[data-inactive-pricing]`, `details:not([open])` — R52-C01) |
| Parcelas combinadas e barra de progresso (`partInput`, `updateParts`, `.bar`) | `views.mjs` (`installmentRow`, `draftPricingSection`), `app.mjs` (`refreshInstallments`, `refreshDraftSummary`) | Cálculo bidirecional valor ↔ percentual em centavos; teto sobre o total conhecido; barra proporcional `.bar` no resumo lateral; não cria recebimentos |
| Complementos compactos por artista (`conditionCard`, `riderFor`, `viewRiderFor`) | `views.mjs` (`draftConditionCard`, `riderDialog`, `viewRiderDialog`), `app.mjs` (`openRiderModal`, `openViewRiderModal`, `[data-condition-toggle]`) | Rider técnico compacto + modais `Selecionar`/`Personalizar` e `Visualizar`; checkboxes condicionais (`Exclusividade negociada`, `Passagem de som`, `Ensaio`) preservam texto digitado no rascunho ao desmarcar e excluem no envio quando desmarcados |
| Outra data no mesmo acordo (`addPresentation()`) | `views.mjs` (`.r5-extra-card`, `addPresentationDialog`), `app.mjs` (`openAddPresentationModal`) | Permite adicionar o mesmo artista em outra data/evento ou outro artista com dados próprios (`overrideOpen: true`), sem sobrescrever os demais membros |
| Rodapé de ações e descarte protegido (`.formfoot`, `discard()`) | `views.mjs` (`.editor-actions.formfoot`, `discardDraftDialog`), `app.mjs` (`openDiscardDraftModal`, submit `#new-form`) | `Descartar rascunho` com confirmação em modal, `Salvar negociação` (sempre `Em negociação`) e `Salvar e confirmar ▾` (`Informar sinal` / `Anexar contrato assinado`) |

---

## 2. Matriz de Paridade P01–P12

| Critério | Status | Evidência técnica / testes | Evidência visual | Observações / diferenças justificadas |
| --- | --- | --- | --- | --- |
| **P01 · Estrutura e hierarquia** | **Atendido** | `T01`, `A/B/C` (4 viewports), `a11y.mjs`: 5 cartões numerados (`01`–`05`), grade 2 colunas (`minmax(0, 1fr) 330px`) + sidebar sticky + nota de rascunho | `ref-01` vs `int-01`, `ref-02` vs `int-02` | Barra superior mantém os 5 links multi-módulo do protótipo integrado (Agenda/Comercial/Produção/Financeiro/Artistas) para preservar a navegação existente (`r52.browser.test.mjs`). |
| **P02 · Identificação de artistas** | **Atendido** | `T01`, `T02`, `S91`, `A/B/C`: select inicial → cartão `.member-card` com iniciais + `+ Adicionar artista` sem repetir artista já presente; remoção preserva estado restante | `ref-02` vs `int-02`, `ref-03` vs `int-03`, `int-09-modal-add-artist-1440.png` | Mesmo artista em outra data é suportado explicitamente por `+ Outra data no mesmo acordo` (P09). |
| **P03 · Cliente e Local contextuais** | **Atendido** | `T01`, `S88`, `S95`, `S101`: previews estruturados `<dl class="r5-facts">`, modais `+ Novo cliente` / `+ Novo local` (cancelar e criar), CEP/UF/internacional preservados | `ref-02` vs `int-02`, `int-08-admin-t08-1440.png` | Inclui `<details class="catalog-search">` colapsável ("Buscar cliente"/"Buscar local") e `<details class="r5-venue-override">` colapsável ("Ajustar cidade ou endereço deste Show") para preservar buscas e overrides do motor sem poluir o estado padrão. |
| **P04 · Dados comuns vs exceções individuais** | **Atendido** | `T02`, `S91`: evento/data/local definidos uma única vez em `02 · Evento`; propagam só para apresentações vinculadas; `Outra data / local` isola override individual | `ref-03` vs `int-03` | No R5.2 a data ficava dentro do cartão de Apresentação; conforme P04/gate, no integrado a data comum fica uma única vez na seção 02 e a seção 03 exibe resumo + gatilho contextual `Outra data / local`. |
| **P05 · Horário, madrugada e radar (R52-H04)** | **Atendido** | `T06`, `R5.2 R5-H02`, `parity-new-show.test.mjs`: destaque âmbar dinâmico (`00:00`–`06:59` ou D+1), data efetiva única sem duplicação, radar não bloqueante | `ref-03` vs `int-03` | R52-H04 resolvido tanto no Novo Show quanto em `scheduleFields` (edição/reagendamento), mantendo `Data efetiva: ...` apenas em `[data-night-effective]`. |
| **P06 · Negociação solo (4 caminhos)** | **Atendido** | `T03`, `parity-new-show.test.mjs`, `S99`: único seletor de 4 opções (`Cachê`, `Cachê e logística · separados`, `Logística por conta do contratante`, `Valor global sem discriminação`), sem campo `Forma do valor`; vazio = `A definir`; `0,00` aceito | `ref-02` vs `int-02` | Preserva `<details>` colapsável `Componentes já conhecidos (opcional)` no modo global (S99) e compatibilidade com registros históricos `mixed`. |
| **P07 · Pacote vs Por apresentação + R52-C01** | **Atendido** | `T04 + R52-C01 E2E`, `R5.2 R5-H01`, `parity-new-show.test.mjs`: cartões clicáveis, 4 composições no pacote, `Detalhar valores por artista (opcional)`, total `.r52-price-total`; campos inativos nunca bloqueiam envio nem criam teto fantasma | `ref-03` vs `int-03`, `ref-04` vs `int-04` | `numeric-inputs.mjs` ignora apenas campos em `[hidden]`, `[data-inactive-pricing]` ou `details:not([open])`, mantendo validação rigorosa em todos os campos ativos. |
| **P08 · Complementos compactos** | **Atendido** | `T07`, `S83–85`, `A/B/C`: Rider compacto com `Selecionar`/`Personalizar` e `Visualizar`; checkboxes condicionais abrem campos sob demanda, preservam rascunho ao desmarcar e não enviam condição desmarcada | `ref-02` vs `int-02`, `ref-03` vs `int-03`, `int-10-modal-rider-1440.png` | Rider em modal armazena referência comercial + origem sem simular contrato/documento jurídico oficial. |
| **P09 · Outra data no mesmo acordo** | **Atendido** | `T02`, `S91`: cartão `.r5-extra-card` abaixo da seção 05 abre modal `+ Outra data`, permite mesmo artista em data/evento distinto ou novo artista com exceção aberta | `ref-02` vs `int-02`, `ref-03` vs `int-03` | Cada apresentação adicional vira Show real no mesmo acordo no motor (além da referência visual do estudo). |
| **P10 · Rodapé, rascunho e confirmação** | **Atendido** | `T09`, `S68/S23/S24`, `parity-new-show.test.mjs`: `Descartar rascunho` confirmado em modal, `Salvar negociação` sem confirmar, `Salvar e confirmar ▾` por sinal ou contrato com escopo explícito parcial/total | `ref-02` vs `int-02`, `ref-06` vs `int-06`, `ref-07` vs `int-07` | Mantém o menu `Salvar e confirmar ▾` do motor integrado ao lado de `Salvar negociação` e `Descartar rascunho` em rodapé limpo. |
| **P11 · Venda própria e acesso institucional do ADMIN** | **Atendido** | `T08`, `parity-new-show.test.mjs`: ADMIN inicia venda própria (`owner: 'admin'`), cria cliente na carteira própria, usa cliente de Ana sem transferir `client.owner`, atribui venda a Ana com `actor: 'admin'`, filtro Comercial inclui ADMIN, terceiros bloqueados | `int-08-admin-t08-1440.png` | Validação cruzada de carteira continua bloqueando quando ADMIN atribui um acordo a Ana tentando usar cliente da carteira de Bruno (`domain.test.mjs` L381/L450 preservados). |
| **P12 · Responsividade e acessibilidade** | **Atendido** | `parity-new-show.browser.test.mjs` (`1440`, `1024`, `390`, `320`), `a11y.mjs` (104 auditorias), `r52.browser.test.mjs` (`M-06`): 0 overflow horizontal e 0 violações axe WCAG 2.1 AA | `ref-05`/`int-05` (1024), `ref-06`/`int-06` (390), `ref-07`/`int-07` (320) | Todos os estados de Novo Show em `a11y.mjs` também registraram `0` itens `incomplete`. |

---

## 3. Matriz de Cenários T01–T09 (+ R52-C01 E2E)

| Cenário | Status | Cobertura automatizada real | Captura associada |
| --- | --- | --- | --- |
| **T01 · Vendedora abre Novo Show vazio, 5 seções, previews, modal cliente/local cancelar e criar** | **Passou** | `parity-new-show.browser.test.mjs` (`T01`) | `int-01-empty-top-1440.png`, `int-01-empty-full-1440.png`, `int-02-solo-full-1440.png` |
| **T02 · Multiartista sem repetir, herança vs override, madrugada D+1, Outra data mesmo artista e remoção** | **Passou** | `parity-new-show.browser.test.mjs` (`T02`) + `browser.test.mjs` (`S91`) | `int-03-multi-midnight-1440.png`, `int-09-modal-add-artist-1440.png` |
| **T03 · Solo: 4 caminhos no seletor único, vazio (`A definir`), zero legítimo (`0,00`), split `7000+3000`, global parcial** | **Passou** | `parity-new-show.browser.test.mjs` (`T03`) + `parity-new-show.test.mjs` | `int-02-solo-full-1440.png` |
| **T04 + R52-C01 E2E · Alternância `3000 <-> 3500`, pacote split/incompleto, detalhe opcional, inválido em ramo inativo nos dois sentidos e bloqueio no ativo** | **Passou** | `parity-new-show.browser.test.mjs` (`T04 + R52-C01 E2E`) + `r52.browser.test.mjs` (`R5-H01`) | `int-03-multi-midnight-1440.png`, `int-04-pricing-individual-1440.png` |
| **T05 · Parcelas combinadas (valor ↔ %, barra no resumo, teto no envio, não cria recebimento)** | **Passou** | `parity-new-show.browser.test.mjs` (`T05`) + `browser.test.mjs` (`S97/S98`, `S97 R4.3`) | `int-02-solo-full-1440.png` |
| **T06 · Madrugada `01:00` destaque âmbar, `07:00` sem destaque, D+1 com data efetiva única sem duplicação (R52-H04)** | **Passou** | `parity-new-show.browser.test.mjs` (`T06`) + `r52.browser.test.mjs` (`R5-H02`) + `parity-new-show.test.mjs` | `int-03-multi-midnight-1440.png` |
| **T07 · Complementos: Rider modal/visualizar, checkboxes condicionais, preservação no rascunho ao desmarcar e exclusão no envio** | **Passou** | `parity-new-show.browser.test.mjs` (`T07`) | `int-03-multi-midnight-1440.png`, `int-10-modal-rider-1440.png` |
| **T08 · ADMIN venda própria, cliente próprio, cliente de Ana sem transferir, atribuição para Ana com autoria distinta, filtro Comercial e matriz negativa** | **Passou** | `parity-new-show.browser.test.mjs` (`T08`) + `parity-new-show.test.mjs` (`P11 / T08`) | `int-08-admin-t08-1440.png` |
| **T09 · Persistência do rascunho na sessão, descarte confirmado, salvar negociação sem confirmar e confirmar escopo parcial em pacote** | **Passou** | `parity-new-show.browser.test.mjs` (`T09`) + `parity-new-show.test.mjs` (`P10 / T09`) | `int-02-solo-full-1440.png` |

---

## 4. Testes legados ajustados e justificativa técnica

Nenhuma asserção de regra de negócio, permissão, cálculo financeiro, acessibilidade ou integridade foi enfraquecida. Todos os ajustes abaixo refletem estritamente a migração dos seletores/fluxos do formulário antigo de Novo Show para a estrutura fiel do R5.2:

1. **`prototype/tests/browser.test.mjs`**:
   - Atualização de seletores do formulário `#new-form` (ex.: `common-title`, `common-date`, `common-venueId`, `s0-artist`, `s0-pricingType`, `s0-fee`/`s0-price`, `[data-action="open-add-artist"]`, `[data-action="open-add-presentation"]`, `[data-action="open-rider"]`, `[data-action="toggle-package-details"]`, `.r5-venue-override > summary`).
   - Em `A/B/C`: validação das 5 seções atualizada para os títulos exatos do R5.2 (`Artista e cliente`, `Evento e local`, `Apresentação`, `Negociação`, `Condições especiais`) e preenchimento via modais de artista e rider.
   - Em `S101`: verificação mantida integralmente para documento `00-X2`, emissor `Argentina` e código postal `A1A 0B0` em `[data-client-contact]`, adaptada à ordem de exibição do cartão R5.2 (Endereço antes de Documento).
   - Em `S97 R4.3 · percentual pendente`: em `agreementEditor`, preenchimento em `[name="fee"]` porque o rascunho solo sem valor inicia no caminho padrão `fee` (Cachê) do R5.2.
   - Em `phaseCycle`: leitura de `[data-night-effective]` (código atual, pós-R52-H04) com fallback para `[data-night]` apenas para manter compatibilidade com o arquivo congelado `offline/nine-shows-p01-r4-3.html` exercitado em `Prévia autônoma`.
2. **`prototype/tests/production.browser.test.mjs`**:
   - Linhas 438–440: abertura de `#new-form` usando `common-title`, `s0-artist` e `clientId`.
3. **`prototype/tests/r4.browser.test.mjs`**:
   - Atualização de 2 testes de Novo Show para `+ Adicionar artista` modal, `s0-pricingType`/`packageMode`, e botão `Descartar rascunho` com confirmação em modal.
4. **`prototype/tests/r52.browser.test.mjs`**:
   - Atualização de `R5-H01` e `R5-H02` para os controles de pacote/individual (`open-add-artist`, `Preço do pacote`/`Por apresentação`, `s0-time`/`s0-overnight`, `[data-night-effective]`).
5. **`prototype/tests/a11y.mjs`**:
   - Atualização dos passos de navegação nos cenários de auditoria do Novo Show (`cliente obrigatório`, `cadastro contextual`, `sugestão de CEP em conflito`, `calendário`, `excesso de um centavo`) para os seletores do formulário R5.2.

---

## 5. Inspeção visual comparativa controlada

Foram geradas **19 capturas PNG** em `reviews/evidence/ux-02a-new-show-parity/` comparando o HTML intacto da referência `NINE_UX_STUDY_02_A_R5_2.html` (`ref-*.png`, perfil vendedora) contra o HTML offline integrado `prototype/offline/nine-shows-p03-r1.html` (`int-*.png`, perfil vendedora Ana e ADMIN Marina) em condições equivalentes de viewport (`1440×900`, `1024×900`, `390×844`, `320×740`):

- **Pares comparativos diretos (`ref-*` vs `int-*`):**
  - `01-empty-top-1440` e `01-empty-full-1440` (estado vazio desktop)
  - `02-solo-full-1440` (T01/T03 solo com cliente, local, data `17/12/2026`, `21:00`, split `7.000 + 3.000 = R$ 10.000,00` e parcela `R$ 3.000,00` com barra na lateral)
  - `03-multi-midnight-1440` (T02/T06 multiartista com madrugada `01:00` D+1 âmbar sem duplicação, pacote `R$ 3.000,00` e exclusividade expandida)
  - `04-pricing-individual-1440` (T04 alternância `Por apresentação` somando `R$ 3.500,00`)
  - `05-multi-1024` (tablet `1024×900`)
  - `06-mobile-390` (celular `390×844`)
  - `07-mobile-320` (celular estreito `320×740`)
- **Evidências complementares do integrado:**
  - `int-08-admin-t08-1440.png` (ADMIN venda própria + cliente da carteira de Ana com indicador `Carteira de Ana Torres`)
  - `int-09-modal-add-artist-1440.png` (modal `+ Adicionar artista`)
  - `int-10-modal-rider-1440.png` (modal `Rider técnico`)

### Refinamentos identificados e corrigidos exclusivamente pela inspeção visual
1. **Proporção da grade em 1440×900:** a primeira inspeção visual revelou que `.editor { max-width: 980px }` (herdado do formulário legado) comprimia `#new-form` e deixava ~280 px ociosos à direita em 1440 px. Corrigido com `.r4-shell .r5-new-layout .editor { max-width: none; }` e `grid-template-columns: minmax(0, 1fr) 330px; gap: 18px`, alcançando paridade de proporção com o R5.2.
2. **Sincronização ao vivo do subtítulo do cartão de artista:** ao digitar `Nome do evento`, o subtítulo em `.member-card small` mantinha `Artista selecionado` até a próxima renderização; sincronizado imediatamente no handler `input` em `app.mjs`.
3. **Respiro vertical nos modais `.r5-modal`:** adicionado espaçamento interno `display: grid; gap: 12px` no formulário interno dos modais de artista e rider.

---

## 6. Resultados reais de execução das suítes

_(Atualizado com a execução final ininterrupta pós-refinamento visual e rebuild do HTML offline.)_

- **Build offline (`npm run build:offline`):** Aprovado (`prototype/offline/nine-shows-p03-r1.html`, 700.105 bytes, SHA-256 `f39860c3293db23bb4ad2d35caa4edfa61208867806b71e664142741048afa1a`, 0 CRLF).
- **Testes unitários e de domínio (`npm test`):** **109/109 aprovados** (`0` falhas; inclui `parity-new-show.test.mjs` 5/5 com A-02 LF vs CRLF).
- **Testes de navegador (`npm run test:browser` — 7 suítes Playwright):** **97/97 aprovados** (`0` falhas em execução contínua única sobre `browser.test.mjs`, `production.browser.test.mjs`, `settlement.browser.test.mjs`, `r1.browser.test.mjs`, `r4.browser.test.mjs`, `r52.browser.test.mjs` e `parity-new-show.browser.test.mjs`).
- **Acessibilidade (`npm run test:a11y`):** **104/104 auditorias aprovadas com `0` violações WCAG 2.1 AA** nas 4 larguras (`1440×900`, `1024×900`, `390×844`, `320×740`), com `0` itens `incomplete` em todos os cenários do Novo Show.
- **Auditoria de evidências P03-R1 (`npm run evidence`):** **92/92 avaliações com `0` violações** (executado sobre o código integrado; binários históricos de `reviews/evidence/p03-r1/` restaurados via `git checkout` para não poluir o commit focal).
- **Validação estrutural de PDF (`npm run test:pdf`):** não executável neste ambiente Windows por ausência do binário externo `pdfinfo` (`ENOENT`); geração/download/imutabilidade do PDF permaneceu coberta por `settlement.browser.test.mjs` e nenhuma linha de geração de PDF foi alterada.

---

## 7. Escopo preservado e itens explicitamente fora desta missão

Confirmado que esta entrega **encerra exclusivamente no recorte focal do Novo Show**, sem avançar para:
- Fee / comissão (`R52-H05`);
- Produção integral ou modais compartilhados com Produção/Financeiro (`R52-H06`);
- UX-03, RF-04, A-01 ou C5;
- Merge, abertura de PR, deploy ou alterações em `docs/preproduction-foundation`, `main` ou no repositório `1.x` (`raphagui/nine-music-shows`).

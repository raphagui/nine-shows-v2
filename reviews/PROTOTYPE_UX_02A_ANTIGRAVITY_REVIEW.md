# **Parecer Técnico Independente | Revisão da Integração UX-02A-R4**

## **1. Síntese Executiva e Escopo Verificado**

- **Repositório:** `raphagui/nine-shows-v2` (cópia local preservada sem alterações; trabalho realizado em clones isolados de leitura).
- **Fundação consultada:** `origin/docs/preproduction-foundation` (`ceb2519`, contendo `2649be15bad8b0ef85d79dc9a748bbd99c93985b`) — `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/INDEX.md`, `docs/design/UX_METHOD.md`, `reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md`, módulos pertinentes de `PRODUCT_MASTER` e `DECISIONS`, e estudos originais `NINE_UX_STUDY_02_A_R4.html` e `NINE_UX_STUDY_01_A.html`.
- **Alvo auditado:** branch `origin/prototype/e5-ux02a-commercial-agenda`, commit `b2c2d16fdfafecbcb7cf42d3835aee5e904ea659` (20 commits sobre P03-R1 `7c04674`, sendo 7 commits sobre `f796b1b`).
- **Garantia de escopo:** revisão estritamente somente leitura. Nenhum arquivo do projeto original foi modificado; nenhum commit, push, merge, deploy ou toque na 1.x foi realizado (`git status` limpo confirmado ao final).

### **Veredito técnico (distinto de homologação humana)**

A integração **preserva solidamente o núcleo econômico e as correções do Portão 0 (G0-1–G0-5, C1–C4 e R4-1)**, o **isolamento experimental por perfil** e a **fidelidade visual do Financeiro/Artistas ao UX-01-A**, além de funcionar offline inclusive via protocolo `file://` no Chrome desktop com os bytes publicados no commit `b2c2d16`.

Contudo, a revisão independente **comprovou defeitos funcionais, de integridade comercial/financeira, de portabilidade do build e de acabamento/simplicidade UX** que justificam uma rodada curta de correções focais (após avaliação humana do operador e priorização pelo ChatGPT), antes de considerar UX-02A encerrado:

- **2 problemas comprovados de gravidade alta** (reutilização de sinal marcado como *não localizado* para confirmar nova apresentação; `build-offline.mjs` gera HTML offline quebrado em Windows/CRLF com requisição externa residual a `./src/ux01.css`);
- **6 problemas comprovados de gravidade média** (botão `Voltar` no modal `Editar cliente` deixa o modal aberto e vazio; duplicação de controles de edição inline + modal na Ficha comercial; perda de acordos/valores confirmados nos indicadores do Comercial em ampliação ou cancelamento parcial; `includePresentation` não herda dados comuns do acordo; divergência na prévia de parcelas em `Editar acordo` de pacote individual; quebra visual de valores em `.r4-metrics` e overflow da navegação superior em 320 px);
- **3 problemas comprovados de gravidade baixa** (datas em formato ISO cru `YYYY-MM-DD` em `show.specialConditions`; ponto médio órfão `· Cidade` na Agenda; chamada `receiptAllocation(e)` sem argumento `deal` em `r1-finance.mjs`).

---

## **2. Ambiente e Resultados Reais de Testes Executados**

**Ambiente de execução independente:** Windows 11, Node.js `v24.22.3` (via `fnm`, npm `11.19.1`), Google Chrome local via Playwright (`PLAYWRIGHT_CHROMIUM_EXECUTABLE`), clone isolado em scratch.

| Verificação                                      | Comando executado                                                                                          | Resultado real                                                                        | Observações                                                                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SHA-256 do HTML publicado (`b2c2d16`)**        | Extração binária LF de `git show b2c2d16:prototype/offline/nine-shows-p03-r1.html`                         | **Confirmado:** `917d77d0ea2d07c8d032d9e9213117da4917ac90985e64b9a9b7a012ee71a7a5`    | Bate byte a byte com o SHA-256 reportado pelo Codex.                                                                                                                                            |
| **Build offline em Windows (2×)**                | `npm run build:offline` (2 execuções)                                                                      | **Falha de portabilidade (ver A-02)**                                                 | Os 2 builds foram idênticos entre si (`030c3a7a...`), mas diferentes do commit e quebraram 6/6 testes `r4.browser.test.mjs` por deixar `<link rel="stylesheet" href="./src/ux01.css">` no HTML. |
| **Suíte de domínio**                             | `npm test`                                                                                                 | **98/98 passaram** (0 falhas, \~1,33 s)                                               | Inclui `domain`, `production`, `settlement`, `r1`, `signal-origin`, `receipt-attribution`, `receipt-edit`, `receipt-integrity` e `r4`.                                                          |
| **Suíte de navegador (HTML exato de `b2c2d16`)** | `npm run test:browser` (`browser`, `production.browser`, `settlement.browser`, `r1.browser`, `r4.browser`) | **81/81 passaram** (75/75 + 6/6 de `r4.browser.test.mjs` com bytes LF do commit)      | `production.browser.test.mjs` e `settlement.browser.test.mjs` executaram nativamente via `file://` no Windows/Chrome.                                                                           |
| **Acessibilidade (axe-core)**                    | `npm run test:a11y` e `npm run evidence`                                                                   | **196/196 verificações, 0 violações automáticas** (104 transversais + 92 financeiras) | Mantém itens `incomplete` de contraste em sobreposições e `aria-valid-attr-value` em menus popover para revisão manual.                                                                         |
| **Abertura real via `file://` (ensaio próprio)** | Script Playwright independente em `file:///.../nine-shows-p03-r1.html` com `offline: true`                 | **Passou** (0 `pageerror`, 0 requisições de rede)                                     | Validou Agenda → Comercial → Novo Show → salvamento → `reload()` com persistência em `localStorage` → Financeiro → Artistas diretamente por `file://`.                                          |
| **Auditoria de diff dos testes legados**         | `git diff 7c04674..b2c2d16 -- prototype/tests/`                                                            | **Sem afrouxamento indevido**                                                         | Alterações nos testes legados restringiram-se a novos rótulos (`Novo Show`), identificação factual G0-1/G0-3 e seletores equivalentes.                                                          |
| **Scripts `test:pdf` e `test:visual`**           | `npm run test:pdf` / `npm run test:visual`                                                                 | **Não concluídos por dependência de OS (ver §7)**                                     | `pdfinfo` (poppler) ausente no Windows; `convert` invocou utilitário nativo do Windows em vez de ImageMagick.                                                                                   |

---

## **3. Problemas Comprovados**

### **Alta Gravidade**

#### **[A-01] Sinal marcado como "Sinal não localizado" (`missing`) pode ser reutilizado para confirmar comercialmente uma nova apresentação**

- **Arquivo/linha:** `prototype/src/signals.mjs:75-81` (`reusableSignal`), `prototype/src/domain.mjs:473-490` (`extendSignal`), `prototype/src/views.mjs:729-732`.
- **Cenário:** D01 (divergência de sinal) + Adendo A (*Utilizar sinal existente*).
- **Passos reproduzidos (motor e UI):**     &#x20;
  1. Criar Show A (`Luna Vale`), informar sinal de R$ 1.000,00 (A fica `Confirmado`).
  2. No Financeiro, marcar o sinal como **"Não localizado"** (`status: 'missing'`).
  3. Na ficha comercial de A, incluir nova apresentação B (`Duo Maré`) em negociação.
  4. Abrir a ficha de B: o bloco **`Utilizar sinal existente · R$ 1.000,00`** aparece elegível (mostrando `Sinal não localizado · 02/12/2026...`) e clicar em **`Confirmar ampliação da abrangência`**.
- **Esperado:** conforme D01 e Adendo A (*"Se sinal não localizado, manter divergência e D01, não fabricar dinheiro"*), o compromisso já existente (A) permanece preservado em divergência até decisão humana, mas um sinal que o Financeiro já declarou **não localizado** não deveria ser elegível para gerar **nova confirmação comercial** de outra apresentação sem regularização prévia (ou ao menos não silenciosamente como caminho padrão idêntico ao sinal válido).
- **Observado:** `reusableSignal` checa apenas `!signalConference(deal, evidence).incoherent` (que é `false` para `status === 'missing'`). Tanto no motor quanto na UI, B é promovida imediatamente a **`Confirmado`** (`effectiveScope: ['A', 'B']`) usando um sinal declarado não localizado.
- **Impacto:** viola a disciplina D01/Adendo A de não fabricar lastro de confirmação quando já há divergência comprovada pelo Financeiro.

#### **[A-02] `build-offline.mjs` corrompe a autonomia offline do HTML quando executado em Windows (CRLF)**

- **Arquivo/linha:** `prototype/scripts/build-offline.mjs:20`.
- **Cenário:** Build reproduzível e autonomia offline (`npm run build:offline` + `npm run test:browser`).
- **Passos reproduzidos:**     &#x20;
  1. Em Windows com checkout padrão Git (`autocrlf=true`, `index.html` com `\r\n`), executar `npm run build:offline`.
  2. Executar `npm run test:browser`.
- **Esperado:** `<link rel="stylesheet" href="./src/ux01.css">` removido após inline do CSS; zero requisições externas no HTML offline; build determinístico entre plataformas.
- **Observado:** a regex `/^ *<link rel="stylesheet" href="\.\/src\/ux01\.css">\n/m` não casa `\r\n`. A tag `<link>` permanece no HTML gerado, fazendo o documento disparar requisições externas quebradas a `http://offline.test/src/ux01.css` e **falhar 6/6 testes em `r4.browser.test.mjs`** (além de divergir do SHA-256 gerado em Linux).
- **Impacto:** compromete a reprodutibilidade do build offline fora de Linux/LF (ex.: máquina do operador em Windows). *Nota: o arquivo HTML já commitado em `b2c2d16` foi gerado em Linux/LF e não contém essa tag.*

---

### **Média Gravidade**

#### **[M-01] Botão "Voltar" dentro do modal `Editar cliente` oculta o formulário e deixa o modal aberto e vazio**

- **Arquivo/linha:** `prototype/src/views.mjs:853` (`data-action="close-client"`), `prototype/src/app.mjs:1130-1155` (`openCommercialEditor`) e `prototype/src/app.mjs:1179-1182`.
- **Cenário:** Edição contextual por modal na ficha comercial (`#show/aurora`).
- **Passos reproduzidos (Playwright):**     &#x20;
  1. Abrir `#show/aurora` como ADMIN e clicar em `Editar` (`#edit-client`).
  2. No modal `Editar cliente`, clicar no botão **`Voltar`** no rodapé (ao lado de `Salvar troca de cliente`).
- **Esperado:** fechar o modal descartando a edição e retornar o foco ao botão `#edit-client`.
- **Observado:** o handler `close-client` apenas executa `button.closest('form').hidden = true` e tenta focar `.client-section [data-action="jump-client"]` atrás do modal. Resultado comprovado: `modalStillOpenAfterVoltar: true`, `formVisibleAfterVoltar: false`, restando na tela uma caixa branca vazia contendo apenas `"Editar cliente · Cancelar"`. (O mesmo conflito estrutural decorre de mover o `<form>` inline legado para dentro do `<dialog>` sem adaptar seus botões internos.)
- **Impacto:** quebra direta da jornada comum de edição/cancelamento de cliente na ficha.

#### **[M-02] Duplicação de controles de edição e competição de ações na Ficha comercial (desvio de simplicidade operacional e do estudo UX-02A-R4)**

- **Arquivo/linha:** `prototype/src/views.mjs:803, 832, 842-844, 862-863, 913-923, 938, 946, 966, 975, 986, 988` e `prototype/src/styles.css:846`.
- **Cenário:** Fidelidade visual ao UX-02A-R4 e simplicidade operacional (`UX_METHOD.md` / D09.4).
- **Observado (confirmado em DOM e nas capturas `ficha-1440.webp`, `ficha-390.webp`, `ficha-320.webp`):**     &#x20;
  1. Todas as seções da ficha mantêm **dois (ou três) gatilhos concorrentes para a mesma edição**: `Cliente` tem `Editar` (`#edit-client`) + `Trocar cliente` (`jump-client`); `Data e horário` tem `Editar` + `<details>Editar data e horário</details>`; `Local e contato` tem `Editar` + `<details>Editar local e contato</details>`; `Acordo comercial` tem `Editar` + `Revisar condições e valores` + `<details>Editar acordo</details>`; `Identificação` tem `Editar` + `<details>Editar nome do evento</details>`.
  2. Os botões `.r4-edit` (`Editar`) ficam renderizados abaixo do título sem borda, em vez de alinhados à direita do cabeçalho do card como no UX-02A-R4.
  3. O cabeçalho da ficha confirmada exibe 5 ações concorrentes (`Ver evidências`, `Ver resumo na Agenda →` em verde-lima primário, `Ver na Agenda`, `Abrir Produção`, `Abrir Financeiro`), destacando em lime uma ação secundária de resumo enquanto o estudo mantém hierarquia limpa.
- **Impacto:** aumenta densidade visual, confunde o operador sobre qual botão usar (modal vs acordeão inline) e diverge do princípio *"não multiplicar cards, badges, links e botões concorrentes"* (`UX_METHOD.md`).

#### **[M-03] Indicadores do Comercial fazem desaparecer acordos e valores já confirmados após ampliação parcial ou cancelamento de irmão**

- **Arquivo/linha:** `prototype/src/views.mjs:310-318`.
- **Cenário:** Indicadores de topo do Comercial em acordos multiartistas.
- **Passos reproduzidos (`domain-audit.mjs` PROBE 4):**     &#x20;
  1. Partir da base com acordo A+B 100% confirmado de R$ 5.000,00 (`Confirmados: 11`, `Valor confirmado: R$ 50.200,00`).
  2. Incluir apresentação C em negociação no mesmo acordo: `Confirmados` cai para **10** e `Valor confirmado` cai para **R$ 45.200,00** (perde os R$ 5.000,00 já confirmados de A+B).
  3. Alternativamente, cancelar apenas B (mantendo A confirmado): `Confirmados` cai para **10**, `Em negociação` permanece **5**, e `Valor confirmado` cai para **R$ 45.200,00** — o acordo com A confirmado desaparece de ambos os indicadores.
- **Esperado:** não tratar pacote parcial como venda integral, mas também não apagar do indicador os acordos/valores legitimamente confirmados (ou explicitar contagem/subtotais parciais).
- **Observado:** `available.filter(d => d.shows.every(s => status(s) === 'confirmed'))` exclui todo o acordo assim que existe qualquer apresentação em negociação, adiada ou cancelada.
- **Impacto:** distorção imediata nos KPIs de topo do Comercial para o fluxo central do R4 (ampliação de acordo confirmado). *Obs.: a política definitiva de relatórios de pacote parcial segue em aberto em D07, mas o comportamento atual contradiz a leitura operacional do próprio recorte R4.*

#### **[M-04] `includePresentation` não herda dados comuns do acordo (`venueId`, `city`, `address`, `contact`)**

- **Arquivo/linha:** `prototype/src/domain.mjs:444-450`.
- **Cenário:** Missão UX-02A (`PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md` L13: *"herdar dados comuns e padrão do artista sem status/evidência/preço/pagamento anterior"*) e simplicidade operacional (evitar redigitação).
- **Passos reproduzidos (`domain-audit.mjs` PROBE 3):**     &#x20;
  1. Acordo com Show A em `venueId: 'aurora'`, `city: 'São Paulo · SP'`, `address: 'Alameda Cenário, 10 (fictício)'`, `contact: 'contato@example.test'`.
  2. Incluir apresentação C via `includePresentation`.
- **Observado:** C é criada com `venueId: ''`, `city: ''`, `address: ''`, `contact: ''` (nem mesmo o contato do cliente reaproveitado como faz `add-show` em `app.mjs:1509-1510`).
- **Impacto:** obriga redigitação manual de local, cidade e endereço na ficha de C após a inclusão.

#### **[M-05] Prévia de parcelas em `Editar acordo` de pacote "Por apresentação" diverge do motor e sinaliza excesso falso**

- **Arquivo/linha:** `prototype/src/app.mjs:603-604` (`refreshInstallments`) vs `prototype/src/domain.mjs:690-704` (`editAgreement`).
- **Cenário:** Pacote criado no modo `Por apresentação` (`priceMode: 'individual'`, `explicitTotal: null`) editado posteriormente na ficha.
- **Passos reproduzidos (`browser-audit.mjs` PROBE 4):**     &#x20;
  1. No Novo Show, criar pacote com `Por apresentação`: A = R$ 3.500,00, B = R$ 1.500,00 (total automático R$ 5.000,00). Salvar.
  2. Na ficha de A, abrir `Editar` (`#edit-agreement`): o campo `Valor global negociado` vem pré-preenchido com `5.000,00`.
  3. Alterar o valor de A para `4.000,00` (novo total real = R$ 5.500,00) e adicionar 1ª parcela de `5.500,00`.
- **Esperado:** a prévia de parcelas reconhecer o novo total de R$ 5.500,00 (100% distribuído).
- **Observado:** a prévia exibe erro em vermelho **`Soma R$ 5.500,00 · 110% · Excedem R$ 500,00 · Revise as parcelas ou o total negociado antes de salvar.`** porque `app.mjs:603` usa apenas `cents(form.elements.total.value)` (5.000,00) em vez de considerar a soma atualizada do pacote individual. Ao clicar em `Salvar acordo`, o motor salva normalmente com total `R$ 5.500,00`.
- **Impacto:** contradição visível entre a prévia de validação e a gravação real na edição de pacotes individuais.

#### **[M-06] Defeitos responsivos em 320 px e barra de ações no Novo Show mobile**

- **Arquivo/linha:** `prototype/src/styles.css:818-821, 853-865` e `.editor-actions` / `.top-nav` (herdada de `r1-shell`).
- **Evidência reproduzida (`browser-audit.mjs` PROBE 5 + capturas `comercial-320.webp`, `ficha-320.webp`, `novo-390.webp`, `ficha-390.webp`):**     &#x20;
  1. **`.r4-metrics` em 320 px (`comercial-320.webp`):** mantém 3 colunas fixas (`repeat(3, minmax(0, 1fr))`), fazendo o valor **`R$ 12.500,00`** (ou `R$ 45.200,00`, altura 44 px vs `lineHeight` 22,1 px) quebrar para **`,00`** na linha de baixo. No estudo UX-02A-R4, o mobile muda para grade `2 + 1` (valor confirmado em largura total).
  2. **Navegação superior em 320 px (`agenda-320.webp`, `comercial-320.webp`, `ficha-320.webp`):** para ADMIN (5 links), `.top-nav` tem `scrollWidth: 352px` em `clientWidth: 292px` (`overflow-x: auto`), deixando **`Artistas`** completamente fora da área visível (`left: 306, right: 366` > `320`) e cortando **`Financeir`** na captura estática, sem indicador visual de rolagem horizontal. *(Nota: este comportamento da `.top-nav` em `r1-shell` já existia na P03-R1 `7c04674`, como se vê em `lista-p03-publicada-320.webp`, e foi herdado para as telas R4.)*
  3. **Badge na ficha em 320 px (`ficha-320.webp`):** o pill `Confirmado` em `.r4-members` quebra o texto como `Confirmad` / `o`.
  4. **Barra `.editor-actions` no Novo Show mobile (`novo-390.webp`):** mantém `position: sticky; bottom: 59px` (da P01), gerando efeito visual de botões flutuantes sobrepostos no meio dos cartões do formulário.

---

### **Baixa Gravidade**

#### **[B-01] Datas de `show.specialConditions` exibidas em formato ISO cru (`YYYY-MM-DD`) na ficha e no rascunho de contrato**

- **Arquivo/linha:** `prototype/src/views.mjs:819` e `prototype/src/app.mjs:1088`.
- **Observado (`domain-audit.mjs` PROBE 6):** `show.specialConditions` exibe `2026-12-19` e `2026-12-18` diretamente com `esc(v)`, enquanto `deal.specialConditions` (`views.mjs:821` e `app.mjs:1093`) aplica `isDate(v) ? formatDate(v) : ...` (`19/12/2026`).

#### **[B-02] Ponto médio órfão (`· Cidade`) no card do dia selecionado da Agenda**

- **Arquivo/linha:** `prototype/src/views.mjs:154`.
- **Observado (`domain-audit.mjs` PROBE 9 + `agenda-1440.webp`):** `<p class="agenda-meta">${show.city ? ' · ' + esc(show.city) : ''}</p>` renderiza `· São Paulo · SP` com um separador inicial solto após o horário ter sido movido para a coluna direita.

#### **[B-03] Chamada `receiptAllocation(e)` sem o parâmetro `deal` na lista de depósitos do Financeiro**

- **Arquivo/linha:** `prototype/src/r1-finance.mjs:488-489` vs `prototype/src/settlement.mjs:19-24`.
- **Observado (`domain-audit.mjs` PROBE 10):** em acordos ampliados a partir de Show unitário (`unitaryOrigin`), `receiptAllocation(entry)` sem `deal` retorna `{ values: {}, difference: 500000n }` em vez de `{ values: { U1: 500000 }, difference: 0n }`. Hoje não gera falso alerta porque a linha 488 testa apenas `difference < 0n`, mas constitui inconsistência latente de assinatura.

---

## **4. Avaliação por Dimensão Solicitada**

### **4.1 Fidelidade ao Master e Integridade Financeira (R4-1, G0-1–G0-5, C1–C4)**

- **Pontos fortes comprovados:**     &#x20;
  - **R4-1 sustentado:** inclusão de C sem preço preserva `deal.priceBasis` (`500000`, escopo `[A, B]`), mantém A apta a fechar ou com fechamento v1 e PDF imutável (byte a byte), mantém C em negociação com crédito `0` e preço adicional a definir; extensão explícita do sinal (`scopeHistory` versionado, idempotente por `requestId`) preserva depósito único, conferência, titular, origem e atribuições; adicional real (R$ 1.200) leva o total a R$ 6.200 sem reabrir A; excesso de R$ 0,01 anterior não é sanado pela inclusão; alteração material de A abre revisão preservando PDF v1.
  - **G0-1 a G0-5 e C1–C4 sustentados:** 98/98 testes de domínio e 81/81 de navegador passaram sem afrouxamento; troca de contratante bloqueia `reusableSignal` (PROBE 8); atribuições divergentes não geram crédito individual válido; origem/titular não são inferidos por ficha aberta ou gestão do irmão; ID de contrato não passa como sinal.
- **Lacunas/desvios identificados:** `[A-01]` (reuso de sinal `missing`), `[M-03]` (indicadores do Comercial), `[M-04]` (herança parcial em `includePresentation`), `[M-05]` (prévia de parcelas em edição de pacote individual) e a borda de indisponibilidade em `includePresentation` descrita em §5.

### **4.2 Alçadas, Visibilidade e Isolamento Experimental**

- **Comprovado (`browser-audit.mjs` PROBE 6):** testados diretamente os 6 perfis negativos/restritos (`bruno`, `artist`, `manager`, `lia`, `finance`, `dupla`) em rotas diretas (`#show/aurora`, `#comercial`, `#novo`, `#financeiro`, `#producao`, `#artistas`).
- **Resultado:** 100% das rotas fora de alçada exibiram `Acesso restrito` sem vazamento de cliente (`Coletivo Prisma`), contato (`agenda-prisma@example.test`) ou valor (`12.500`). Gestor (`manager`) permanece bloqueado de `#comercial`, `#novo` e `#show/*` conforme D03/D09.3, mantendo acesso a `#artistas` e `#producao`. Acúmulo `dupla` (vendedora + produtora) não eleva acesso ao Financeiro nem à carteira de Ana.

### **4.3 Navegação, Persistência Offline e Simplicidade Operacional**

- **Pontos fortes:**     &#x20;
  - Abertura real via `file://` sem rede funciona sem erros, com persistência em `localStorage` após `reload()`, alternância de áreas e rascunho em `sessionStorage`.
  - Agenda em 4 modos (`Mês`, `Semana`, `Dia`, `Lista`), retorno contextual de `#show`/`#novo` via `history.state.origin` e `back-link`, `Escape` com retorno de foco e preservação de abas/filtros funcionam nos testes automatizados.
  - Fluxo de entrada de preços no Novo Show atende ao Adendo B no caminho feliz: unitário direto (1 campo de valor); pacote com pergunta única `"Como foi combinado o valor?"`, revelação progressiva de composição/valores por artista e preservação de valores ao alternar modo.
- **Fricções comprovadas:** `[M-01]` (botão `Voltar` no modal cliente), `[M-02]` (duplicidade de botões `Editar` + acordeões inline e excesso de ações no cabeçalho da ficha), `[M-04]` (redigitação de local/cidade/endereço após inclusão posterior) e `[M-06]` (320 px / barra sticky no Novo Show).

### **4.4 Fidelidade às Referências Visuais (UX-02A-R4 e UX-01-A)**

- **UX-01-A (Financeiro e Artistas):** **alta fidelidade preservada.** Inspeção visual das comparações (`comparacao-lista-1440.webp`, `comparacao-pagamentos-1440.webp`, `comparacao-recebimentos-1440.webp`, `comparacao-artistas-1440.webp`, `lista-p03-publicada-320.webp`) confirma ausência de regressão estética frente ao P03-R1; as diferenças conhecidas limitam-se às legendas de gestão interna do G0-2, ao 4º artista de laboratório e à data sugerida de vigência no modal de participações.
- **UX-02A-R4 (Agenda, Comercial, Novo Show, Ficha):**     &#x20;
  - **Agenda (Mês e Semana) e Comercial desktop:** muito próximos da linguagem visual do estudo (paleta, tipografia, cartões, espaçamento).
  - **Novo Show e Ficha comercial:** desvios claros de densidade, hierarquia e acabamento frente ao estudo — resumo lateral do Novo Show menos legível (`Preço final a definir` sem destaque tipográfico), grande espaço vazio em `Artista e cliente`, controles de edição duplicados/desalinhados na Ficha (`[M-02]`), filtro `Data do evento` no Comercial usando `type="date"` nativo (aparece como `mm/dd/yyyy` em navegador en-US em vez do padrão `DD/MM/AAAA` do restante da aplicação) e quebras em 320 px (`[M-06]`).

---

## **5. Requisitos Abertos e Questões de Produto (Distintos de Bugs)**

1. **Indisponibilidade expressa sem horário na inclusão posterior (`domain.mjs:293-301, 482` — PROBE 2):** o formulário `Adicionar apresentação` na ficha (`views.mjs:932-934`) não tem campo de horário (`time === ''`). Como `availability()` retorna `definite: false` quando `time` está vazio (borda deliberadamente mantida em aberto em `docs/decisions/D01-DISPONIBILIDADE.md`), na prática **qualquer apresentação incluída pela ficha em uma data com indisponibilidade de dia inteiro consegue ser confirmada via `extendSignal` sem bloqueio** (o teste `r4.test.mjs:66` só disparou o bloqueio porque atribuiu `c.time = '18:00'` diretamente no objeto). Vale decisão de produto/UX: se uma indisponibilidade de *dia inteiro* deveria bloquear confirmação mesmo com horário a definir (ou se o formulário de inclusão deveria avisar/pedir horário).
2. **Pacote no modo "Um preço para o pacote" com total global vazio mas valores individuais preenchidos (PROBE 5):** se o vendedor deixa `Valor global negociado` em branco e preenche A=3.500 e B=1.500 em `Informar valores por artista`, o motor mantém `deal.total = null` (`complete: false`), impedindo `attributeReceipt` no Financeiro até que o total global seja preenchido. Isso é coerente com a cautela de não presumir total final em modo pacote, mas merece confirmação de Produto/UX sobre se a interface deve orientar claramente ou derivar o total nesse caso.
3. **Política de indicadores/relatórios de pacote parcial (D07):** além do ajuste operacional de `[M-03]`, a política canônica de como contabilizar pacotes parcialmente confirmados/cancelados em relatórios gerenciais continua em aberto conforme `CURRENT_STATE.md`.
4. **Pendências conhecidas fora deste recorte (preservadas sem alteração):** `C5`, renderizador legado, `RF-04`, `UX-02B` (Produção), `UX-03` (equipes externas/multiartistas), `E4` e `E6`.

---

## **6. Sugestões de Melhoria (Não Bloqueantes)**

1. **Unificar a edição contextual na Ficha comercial:** quando o modal `r4-editor` estiver ativo, remover (ou recolher sob `Editar tudo` como no estudo) os acordeões `<details>` redundantes e o botão `Trocar cliente` duplicado, alinhando o botão `Editar` à direita do cabeçalho de cada card — reduzindo ruído visual e eliminando a classe de bug de `[M-01]`.
2. **Padronizar o campo `Data do evento` nos filtros do Comercial (`views.mjs:338`):** trocar `type="date"` nativo pelo mesmo componente `DD/MM/AAAA` + datepicker acessível usado no restante da aplicação, evitando exibição `mm/dd/yyyy` em navegadores cujo locale do sistema seja inglês.
3. **Ajustar a barra `.editor-actions` no Novo Show mobile e o card `Resumo do Show`:** dar acabamento sólido/rodapé estruturado (como `.formfoot` do estudo UX-02A-R4) em vez de `position: sticky; bottom: 59px`, e restaurar a hierarquia tipográfica de `Valor comercial` no resumo lateral.
4. **Concordância de plural na visão Semana (`views.mjs:242`):** ajustar `1 apresentações · 0 indisponibilidades` para singular/plural correto (`1 apresentação`).
5. **Indicador ou adaptação da `.top-nav` em 320 px:** reduzir padding/fonte em `<= 390px` ou usar quebra limpa/indicador de rolagem para que `Artistas` não fique oculto sem pista visual para perfis com 5 áreas.

---

## **7. Limitações de Verificação**

- **`npm run test:pdf`:** não pôde concluir a checagem de metadados/texto por ausência do binário externo `pdfinfo` (poppler-utils) no ambiente Windows (`ENOENT`). A preservação byte a byte do PDF v1 na ampliação R4-1 foi verificada diretamente pela suíte de domínio (`r4.test.mjs`) e de navegador (`r4.browser.test.mjs`).
- **`npm run test:visual` e `comparar.mjs`:** não puderam regenerar montagens lado a lado no Windows porque `r1-visual.mjs` invoca `convert` (que no Windows resolve para `C:\Windows\System32\convert.exe` em vez do ImageMagick). A avaliação visual independente baseou-se na inspeção direta das capturas `.webp` publicadas no commit `b2c2d16`, combinada com medições de layout e DOM ao vivo em Chromium local via Playwright.
- **Dispositivo móvel físico:** não testado; 320 px e 390 px foram verificados com emulação touch/viewport do Chromium.
- **Escopo de laboratório:** não há backend, banco de dados, autenticação ou autorização server-side reais nem isolamento multiorganização nesta fase; a validação de perfis refere-se exclusivamente à projeção e aos guards do protótipo experimental.
- **Homologação humana:** este parecer é técnico e independente; não substitui a avaliação natural do HTML pelo operador conforme o roteiro em `PROTOTYPE_UX_02A_R4_INTEGRADO.md`.

---

## **8. Próximo Passo Recomendado ao ChatGPT e ao Operador**

1. Operador conclui a avaliação natural do HTML offline publicado em `b2c2d16` (`prototype/offline/nine-shows-p03-r1.html`), observando especialmente densidade/controles da Ficha comercial, Novo Show mobile e fluxo de ampliação.
2. ChatGPT consolida o feedback humano com os achados comprovados acima — priorizando para um ciclo curto de correção focal autorizada: **`[A-01]`**, **`[A-02]`**, **`[M-01]`**, **`[M-02]`**, **`[M-03]`**, **`[M-04]`**, **`[M-05]`**, **`[M-06]`** e **`[B-01]`–`[B-03]`**, além da definição sobre a borda de indisponibilidade sem horário na inclusão posterior (§5.1).

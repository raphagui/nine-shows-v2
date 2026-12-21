# V96.1 — Relatório Consolidado de Consolidação de UX e Operação (E7.5 · Checkpoints A–D)

21/12/2026 BRT · E7.5 · Branch exclusiva: `feature/e7-v96-ux-consolidation` · **Pronto para revisão independente pelo ChatGPT; sem deploy na Hostinger, sem merge em `main`, sem avanço para E8 e sem declaração de homologação humana.**

---

## 0. Resumo executivo, ancestralidade e limites respeitados

Esta entrega executa de forma integrada os **checkpoints A, B (B1/B2), C e D** da missão [V96 / V96.1](E7_5_V96_CORRECTIVE_MISSION.md), consolidando a recuperação integral do piso visual e operacional aprovado nos protótipos HTML e evoluindo proativamente a facilidade de uso em todas as jornadas (com prioridade máxima para **Financeiro**, seguido por **Produção**, **Artistas**, **Comercial & Agenda** e **experiência transversal**).

- **Repositório:** `raphagui/nine-shows-v2`
- **Base de partida (V96.1):** `cd33d1e2f4063c246ddc6b08433a5bf9d87916ad` (`docs: V96.1 reafirma evolução da naturalidade operacional`)
- **Branch exclusiva:** `feature/e7-v96-ux-consolidation`
- **Checkpoints publicados na branch:**
  - **Checkpoint A (`7ea91a8`)** — Integridade operacional, filas acionáveis de responsabilidade pendente, separação custódia × recebido, lançamentos pós-entrega da Produção, orientações de escopo vazio e confirmação `401` de conta inativa (`UX90-01..03, 05..06, 12..13, 16, 19`).
  - **Checkpoint B1 (`5f2ffd6`)** — Mesa Financeira `UX-01-A` em coluna única com ordem estrita `FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`, pílulas inline de `%`, Pix copiável sob alçada, menu contextual `•••`, rodapé `Fechamento do Show`, `DatePickerInput`/`MonthPickerInput` pt-BR e `PersonSearchPicker` remoto com `/api/foundation/picker?kind=person` (`H94-05, H94-03, H94-07`).
  - **Checkpoint B2 (`aa14554`)** — Migração estritamente aditiva `202612210013_dual_riders_camarim`, dois riders independentes Técnico (`Anexo A`) e Camarim (`Anexo B`) do perfil do Artista até Contratos/PDF, revisão visual e operacional integral de Artistas (`UX-01-A`) com modal de `Divisão da carreira` somando 100% em tempo real, e paridade `UX-02B-R2` na ficha de Produção com busca 600+ em equipe e despesas (`H94-01, H94-02, H94-06, H94-07, UX90-19`).
  - **Checkpoint C (`e6ccd17`)** — Endereço assistido offline (Brasil/27 UFs/municípios/CEP local com confirmação de sobrescrita + fallback internacional e filtro sem acento em Relatórios), calendário visual pt-BR em Comercial/Agenda/Relatórios, aviso discreto opt-in de madrugada D+1, menu administrativo agrupado `Gestão ▾`, trocador direto de contexto `Trocar ▾`, persistência de filtros na URL, coerência da Agenda Lista (`Todos`/`Mês`), saneamento de rótulos/jargões técnicos e restrição de controles `EMAIL_MOCK` ao ADMIN Nine (`H94-03..04, 08..09, UX90-07..11, 14..18`).
  - **Checkpoint D (commit final desta entrega)** — Eliminação de corridas de hidratação SSR em navegação interna (`<Link prefetch={false}>`), correção de 4 achados reais capturados na inspeção visual pixel a pixel (escala `formatRateUnits` 5000% → 50%, alinhamento `table-row` na mesa financeira, contraste WCAG AA de dias externos no calendário, sheet mobile de `Gestão ▾` sem recorte, grade de 4 KPIs no Início do Vendedor e remoção de pluralizações `(s)`/`(ões)` e menção `D07` em Relatórios), validação técnica integral, auditoria visual curada (20 PNGs) e atualização documental.
- **Restrições absolutas integralmente cumpridas:**
  - Nenhuma alteração, deploy, script ou acesso na hospedagem Hostinger (laboratório habitual V93 permanece congelado na V88 `ade45d97`).
  - Nenhum recurso novo criado (site, banco hospedado, API externa de CEP, e-mail real ou serviço pago).
  - Nenhuma alteração na versão 1.x, nenhuma alteração em `main`, nenhum PR aberto e nenhum arquivo de `docs/design/*.html` modificado (`git diff cd33d1e -- docs/design/` vazio).
  - Apenas dados 100% sintéticos em MariaDB local descartável (`127.0.0.1:33307`).
  - Sem avanço para E8 e sem declaração de homologação humana.

---

## 1. Protótipos HTML navegados e método comparativo

Antes e durante a implementação, os protótipos HTML aprovados foram **efetivamente abertos e navegados em Chromium headless**, capturando telas de referência em desktop (`1440×900`) e comparando-as com a base V88 (`cd33d1e`) e a candidata V96.1 na mesma massa sintética:

1. `docs/design/NINE_UX_STUDY_01_A.html` — Referência obrigatória de **Financeiro** (mesa compacta em coluna única, métricas, barra de composição, abas `Recebimentos` / `Pagamentos`, tabela `FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`, rodapé `Fechamento do Show`) e **Artistas** (topo com monograma, 2 cards superiores `Comercial` + `Responsabilidades`, card largo inferior `Divisão da carreira` com barra proporcional e modal de edição somando 100%).
2. `docs/design/NINE_UX_STUDY_02_B_R2.html` — Referência obrigatória de **Produção R2** (KPIs compactos, cards de Equipe/Despesas, busca digitável sem mensagens contraditórias, comprovante opcional visível sem trava, ação única `Entregar ao Financeiro`, coluna lateral de dados/responsabilidades/histórico).
3. `docs/design/NINE_UX_STUDY_02_A_R5_2.html` e `docs/design/NINE_UX_STUDY_02_A_HARMONIA.html` — Referências de **Novo Show**, **Comercial** e **Agenda** (5 cards limpos, calendário pt-BR, aviso discreto de madrugada D+1, valores individuais/pacote, cadastro contextual de cliente/local).
4. `docs/design/NINE_UX_STUDY_03_B.html` — Referência de **Início por papel**, **Equipes/Vínculos**, **Notificações** e **Taxas de equipes**.
5. `docs/design/NINE_UX_STUDY_04_REPORTS_R3.html` — Referência de **Relatórios** (visões por papel, gráficos sincronizados, composição contextual e exportação CSV).

---

## 2. Matriz unificada de entrega (H94-01–09 e UX90-01–19, sem dupla contagem)

Os 9 apontamentos humanos (`H94-01..09`) e os 19 achados do parecer Gemini (`UX90-01..19`) possuem sobreposições reais (ex.: `H94-05`/`UX90-03`/`UX90-19`, `H94-06`/`UX90-05`, `H94-09`/`UX90-11`). A tabela abaixo consolida a resolução **por causa raiz**, preservando rastreabilidade individual sem contar sobreposições como defeitos separados.

### 2.1 Apontamentos humanos (`H94-01` a `H94-09`)

| ID | Tema & Sobreposição | Antes (V88) | Depois (V96.1) | Critério positivo / negativo & prova |
|---|---|---|---|---|
| **H94-01** | **Artistas UX-01-A & Divisão da carreira** (relacionado a `UX90-19`) | Ficha longa em blocos técnicos, edição de carreira verbosa e desconectada do layout `UX-01-A`. | Topo editorial com monograma, grade 2 colunas (`Comercial` + `Responsabilidades`), painel `Divisão da carreira` com barra proporcional colorida, Pix visível e modal de edição com validação em tempo real de 100% (`CareerRulePanel`). Preserva versionamento por vigência e regra de que alterações valem apenas para novas vendas. | Positivo: criar/editar participações somando 100% e bloquear soma ≠ 100%; negativo: não altera shows fechados nem cria defaults ocultos. Prova: `tests/browser.test.mjs`, `05/06/07/08*.png`. |
| **H94-02** | **Riders independentes: Técnico e Camarim** | Apenas um rider genérico (`defaultRider*`), sem suporte independente a camarim. | Migração estritamente aditiva `202612210013_dual_riders_camarim` (`Artist`, `Show`, `ContractDocumentSnapshot`). Edição/visualização independentes de **Rider técnico** (`Anexo A`) e **Rider de camarim** (`Anexo B`) no perfil do Artista, Novo Show, Ficha Comercial, Produção, Contratos e PDF determinístico. Nunca inventa conteúdo de camarim e preserva contratos/snapshots antigos. | Positivo: só técnico, só camarim, ambos ou nenhum + override por show em pacote misto + PDF com Anexo A/B; negativo: não reescreve contratos legados. Prova: `tests/contracts.test.ts` (H94-02), `tests/e72-http.test.mjs` (V96.1 B2), `06/08/09*.png`. |
| **H94-03** | **Calendário visual moderno pt-BR** (relacionado a `UX90-07`) | `<input type="date">` / `<input type="month">` nativos do SO (formato inconsistente e visual datado). | Componentes reutilizáveis `DatePickerInput` (DD/MM/AAAA digitável + popover visual pt-BR com `Hoje`/`Limpar`, teclado/Esc e contraste WCAG AA) e `MonthPickerInput` em Novo Show, Ficha Comercial, Financeiro, Modal de Carreira, Comercial Lista e Relatórios. | Positivo: seleção via calendário e digitação pt-BR com validação civil; negativo: rejeita datas inválidas (`31/02`) sem normalização silenciosa. Prova: `tests/browser.test.mjs` (V96.1 C), `12/14*.png`. |
| **H94-04** | **Madrugada seguinte (D+1) discreta** | Bloco permanente chamativo mesmo para shows noturnos comuns (`21:00`). | Checkbox opt-in mantido disponível; aviso âmbar discreto `.r52-night.night-relevant` só ganha destaque visual quando o horário digitado está em `00:00..06:59`, exibindo a data civil real D+1 (`sexta 01:30 → madrugada de sábado`), **sem nunca marcar automaticamente**. | Positivo: `01:30` destaca aviso D+1 sem auto-marcar; negativo: `21:00` mantém destaque neutro; bloqueio de agenda continua pela data comercial. Prova: `tests/commercial.test.ts`, `12-novo-show-calendario-madrugada-1440.png`. |
| **H94-05** | **Mesa Financeira UX-01-A (Prioridade máxima)** (relacionado a `UX90-03`, `UX90-19`) | Cards atomizados repetitivos, botões redundantes e leitura fragmentada em pagamentos/obrigações. | Mesa única compacta fiel ao `UX-01-A`: 4 KPIs no topo, card `Resultado da carreira + Composição financeira`, abas `Recebimentos` e `Pagamentos`, tabela 7 colunas na ordem estrita **`FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`**, pílula inline de `%`, Pix copiável sob alçada, menu contextual `•••`, rodapé `Fechamento do Show`. Preserva integralmente o motor financeiro (BigInt, livros, S37/S76, v1/v2, D07, G08, RF-04, ADV17, Taxas de equipes). | Positivo: conferência de sinal, baixa direta/parcial, edição de taxa inline, estorno, repasse, fechamento v1→v2, PDF do Artista, 0 Axe / 0 overflow desktop e 390/320px; negativo: bloqueio pós-fechamento 409 e isolamento entre equipes. Prova: `tests/e73-http.test.mjs` (11/11), `tests/e73-browser.test.mjs` (3/3), `01/02/03/04*.png`. |
| **H94-06** | **Produção UX-02B-R2** (relacionado a `UX90-05`) | Lista densa, alertas repetidos e fluxo menos natural que a referência R2. | Ficha compacta fiel ao `UX-02B-R2`: 3 KPIs (`Equipe`, `Despesas`, `Custo conhecido`), cards `Equipe do Show`, `Despesas do Show` e `Prestação de Produção` com ação única `Entregar ao Financeiro`, modais contextuais com comprovante opcional visível, menu `•••` por linha e coluna lateral limpa (`Dados da apresentação` com riders, `Responsabilidades` e `Histórico`). | Positivo: lançar profissional/despesa/comprovante, entregar e fazer complemento pós-entrega auditado; negativo: Artista não vê valores/Pix; Produção não quita pagamento fictício. Prova: `tests/e72-http.test.mjs` (10/10), `tests/e72-browser.test.mjs` (2/2), `09/10/11*.png`. |
| **H94-07** | **Busca digitável de destinatário (600+ pessoas)** | `<select>` estático/limitado em despesas e obrigações; impraticável em escala real. | `PersonSearchPicker` conectado ao endpoint remoto `/api/foundation/picker?kind=person` com debounce, filtro insensível a acentos, paginação/limite seguro, suporte a teclado/toque, reuso automático do Pix autorizado, nome livre eventual e criação explícita sem duplicação. Aplicado em Produção (equipe e despesas), Financeiro e modal de Carreira. | Positivo: busca `Profissional Catálogo 555` entre **600+ pessoas sintéticas** preenchendo automaticamente `catalogo.555@pix.example`; negativo: ACL por equipe/ambiente impede enumeração de pessoas alheias. Prova: `tests/e72-http.test.mjs` (V96.1 B2), `v96-visual-audit.mjs` (600+ scale), `10-producao-busca-600-despesa-1440.png`. |
| **H94-08** | **Endereço assistido (País/UF/Cidade/CEP offline)** | Campos de texto soltos sem padronização ou assistência de CEP/UF/município. | Catálogo offline `src/domain/geo.ts` (27 UFs brasileiras, municípios curados, base local de CEPs sintéticos de demonstração, fallback livre/internacional) + `AddressFields` em Locais, Clientes e Novo Local contextual. CEP preenche apenas campos conhecidos com **confirmação explícita** quando já existem dados preenchidos; falha/ausência jamais bloqueia. Filtros de UF/cidade em Relatórios normalizados sem acento. | Positivo: CEP `01310-100` preenche `Av. Paulista, São Paulo/SP` e solicita confirmação antes de sobrescrever valor existente; cadastro internacional (`Portugal / 0010-001`) salvo sem trava; filtro sem acento (`sao paulo`) bate com `São Paulo`. Prova: `tests/reports.test.ts` (H94-08), `tests/browser.test.mjs` (V96.1 C), `13-novo-local-cep-assistido-1440.png`. |
| **H94-09** | **Menu administrativo agrupado `Gestão ▾`** (relacionado a `UX90-11`) | Topbar do ADMIN congestionada com 11+ links simultâneos. | Topbar enxuta com 7 destinos operacionais + dropdown **`Gestão ▾`** agrupando `Modelos de contrato`, `Equipes`, `Pessoas` e `Histórico` (exibido apenas com destinos autorizados; oculto para não-admins), com foco, Esc, clique fora, estado ativo e sheet dedicado em mobile 390px sem recorte. Trocador rápido `Trocar ▾` na faixa de contexto. | Positivo: ADMIN navega via `Gestão ▾` em 1440px e 390px sem recorte; negativo: Vendedor/Financeiro/Produtor/Artista não veem `Gestão ▾`. Prova: `tests/browser.test.mjs` (V96.1 C), `15/20*.png`. |

### 2.2 Achados da revisão crítica Gemini (`UX90-01` a `UX90-19`)

| ID | Causa raiz & Tratamento na V96.1 | Diferença / Preservação de regra | Prova |
|---|---|---|---|
| **UX90-01** | Show confirmado com Produção `UNASSIGNED` não desaparece mais silenciosamente: gera pendência acionável para ADMIN/gestor com alçada (e alerta em `/producao` e `/notificacoes`) para atribuir equipe/produtor sem obrigar o Vendedor a escolher responsável nem fazer fallback alfabético/automático. | Preserva D06/V80 (sem escolha arbitrária ou transferência de dever ao vendedor). | `tests/e75-http.test.mjs` (Checkpoint A) |
| **UX90-02** | Contas com papel `PRODUCER`/`FINANCE` sem artista associado (`Bianca`, `Mauro` no cenário narrado) exibem estado vazio orientativo claro (explicando falta de vínculo artístico e contato com ADMIN), e o painel de Pessoas/Vínculos do ADMIN destaca pendências de escopo de artistas de forma assistida. | **ACL não ampliada**: preserva isolamento estrito de artistas e equipes. | `tests/e75-http.test.mjs` (Checkpoint A), `tests/browser.test.mjs` |
| **UX90-03** | Separação explícita na lista e na mesa financeira entre **Recebido atribuído ao Show** e **Custódia na equipe** (quando há repasses/transferências entre livros), eliminando a leitura ambígua de "Recebido negativo" (`-R$ 4.000` em custódia após repasse) sem mascarar saldo líquido real. | Cálculo BigInt de custódia e livros S37/S76 preservado integralmente. | `tests/e75-http.test.mjs` (Checkpoint A), `tests/e73-http.test.mjs`, `01/04*.png` |
| **UX90-04** | Fluxo de cadastro de Novo Show e edição comercial harmonizado com calendário pt-BR, madrugada discreta, endereço assistido e dual riders sem etapas redundantes. | Preserva rascunho protegido, radar não bloqueante e parcelas S97. | `tests/browser.test.mjs`, `12/13*.png` |
| **UX90-05** | Produção permite **complemento tardio legítimo pós-entrega** (adição/ajuste auditado com banner e sinalização explícita na mesa financeira, mantendo a entrega original rastreável). Após fechamento v1, preserva snapshot/PDF imutáveis e exige abertura explícita de revisão v2. | Não reabre nem sobrescreve fechamento v1 automaticamente. | `tests/e72-http.test.mjs`, `tests/e75-http.test.mjs` (Checkpoint A) |
| **UX90-06** | Contas ativas sem vínculo ou com escopo vazio (`sem-escopo`) recebem tela clara orientando a contatar o ADMIN e sem oferecer atalhos inoperantes. | Mantém negação server-side estrita em rotas/APIs fora do escopo. | `tests/e75-http.test.mjs` (Checkpoint A) |
| **UX90-07** | Na **Agenda → Lista**, adicionado seletor coerente **`Todos (N)` / `Mês (N)`** e sincronização do cabeçalho (`Todos os períodos` × mês selecionado), eliminando a contradição entre título do mês e lista global. | Mantém visualizações `Mês`, `Semana`, `Dia` e `Lista` + indisponibilidades. | `16-agenda-lista-coerente-1440.png`, `tests/browser.test.mjs` |
| **UX90-08** | Filtros de busca/situação/artista/vendedor/mês em **Comercial**, **Financeiro** e **Agenda** persistidos na query string da URL (`history.replaceState`), preservando o recorte ao abrir um registro e voltar. | Sem poluir histórico de navegação nem causar loop de re-render. | `tests/browser.test.mjs` (V96.1 C), `14/16*.png` |
| **UX90-09** | Distinção limpa entre estados de negociação, confirmação, pré-produção e entrega, além de identificação detalhada de parcelas (posição, vencimento, valor, abatimento por sinal). | Regras de transição comercial/produção inalteradas. | `01/09/14*.png` |
| **UX90-10** | Removidos códigos técnicos (`M01 · `, `Proposta analítica D07`, slugs crus de auditoria) da interface operacional; controles de simulação `EMAIL_MOCK` restritos exclusivamente ao **ADMIN Nine** (ocultos para operadores comuns). | CSV exportado preserva `catalogId` para rastreabilidade analítica. | `17/18*.png`, `v96-visual-audit.mjs` (`assert mock count === 0`) |
| **UX90-11** | Consolidado com **H94-09**: topbar enxuta com `Gestão ▾` + trocador direto de contexto `Trocar ▾` mantendo a rota atual quando elegível (ou redirecionando com explicação). | Mantém também o seletor no menu da conta (`AccountMenu`). | `15/20*.png`, `tests/browser.test.mjs` |
| **UX90-12** | Perfil **Artista** tem acesso direto e claro aos próprios demonstrativos PDF pós-fechamento e estado vazio explícito quando ainda não há shows fechados. | Sem acesso a contratos de terceiros ou Pix de terceiros (`D05.5`). | `tests/e73-browser.test.mjs`, `v96-visual-audit.mjs` (perfil `artista`) |
| **UX90-13** | Confirmado e coberto por regressão: conta inativa (`inativa@nine.example`) recebe `401` consistente no login sem enumeração de existência de conta. | Comportamento de segurança preservado e provado em HTTP + auditoria. | `tests/e75-http.test.mjs` (Checkpoint A), `v96-visual-audit.mjs` (`status: 401`) |
| **UX90-14** | Grade de KPIs no **Início** reequilibrada (`data-count="4"` em 4 colunas; 6 KPIs em 3×2; 2 colunas tablet; 1 coluna mobile) sem cartões órfãos ou repetição vazia. | Respeita rigorosamente os blocos permitidos por papel. | `15/19*.png` |
| **UX90-15** | Perfil **Vendedor** recebe atalho direto **`Minhas comissões`** no Início (e acesso claro em Relatórios) sem introduzir exposição indevida de caixa/custos internos. | Preserva privacidade D07/V55 e G08 próprio. | `19-vendedor-inicio-comissoes-1440.png`, `tests/e74-browser.test.mjs` |
| **UX90-16** | Notificações e avisos de parcelas exibem contexto semântico completo (posição, vencimento, valor, show/artista e urgência clara) e deduplicação multipapel. | `lida != resolvida` preservado (NT01–NT05). | `18-notificacoes-operador-1440.png`, `tests/e75-browser.test.mjs` |
| **UX90-17** | Rótulos do histórico/auditoria em `/historico` e cartões operacionais traduzidos para português operacional legível em vez de chaves técnicas internas. | Trilha de auditoria persistida inalterada no banco. | `tests/e75-http.test.mjs`, inspeção visual |
| **UX90-18** | Ajustes transversais de polimento: barra de filtros em 4/5 colunas sem quebra estranha, pluralizações corretas em pt-BR (`1 apresentação` / `2 apresentações`, `1 registro` / `0 registros`, `1 show` / `2 shows`) e espaçamentos consistentes. | Zero regressão de responsividade 1440 / 1024 / 390 / 320px. | `14/17/19*.png`, `v96-visual-audit.mjs` |
| **UX90-19** | Consolidado com **H94-01** e **H94-05**: hierarquia editorial moderna unificada entre Financeiro, Artistas e Produção com alinhamento rigoroso ao piso `UX-01-A` / `UX-02B-R2`. | Sem astroturf de widgets ou quebra da direção visual C. | `01..11*.png` |

---

## 3. Portão de naturalidade operacional (`UX_METHOD`) e melhorias adicionais descobertas

Além de cumprir todos os 9 apontamentos humanos e os 19 achados do Gemini, a revisão proativa das jornadas completas e a inspeção visual pixel a pixel dos 20 screenshots identificaram e corrigiram **defeitos reais que não haviam sido pegos pelos testes automatizados**:

### 3.1 Avaliação de naturalidade por jornada (em teste de UI sintético — não substitui homologação humana)

1. **Financeiro (Prioridade 1):**
   - *Antes:* blocos empilhados de obrigações com múltiplos botões idênticos repetidos, difícil escaneabilidade de Pix e saldo, e ambiguidade visual entre recebido do contratante e custódia após repasse.
   - *Depois:* leitura imediata em uma única mesa (`Contratado → Recebido → Pago registrado → Falta pagar`, barra de composição, `Recebimentos` com sinal abatendo parcela sem duplicar, `Pagamentos` em tabela 7 colunas agrupada por `FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`, botão de copiar Pix em 1 clique, pílula inline de `%`, ações secundárias no menu `•••` e checklist objetivo no rodapé `Fechamento do Show`).
2. **Produção (Prioridade 2):**
   - *Antes:* dropdowns limitados para destinatários de despesas e bloqueio rígido pós-entrega para ajustes legítimos.
   - *Depois:* ficha limpa padrão `UX-02B-R2`, busca remota instantânea em 600+ cadastros com autopreenchimento de Pix autorizado, comprovante opcional sempre visível sem burocratizar o lançamento, entrega em 1 ação com confirmação clara e complemento pós-entrega auditado com aviso imediato ao Financeiro.
3. **Artistas (Prioridade 3):**
   - *Antes:* ficha pouco escaneável, rider único sem camarim e edição de carreira desconectada da barra proporcional.
   - *Depois:* perfil em 2 blocos + painel largo `Divisão da carreira`, visualização/edição independentes de **Rider técnico** e **Rider de camarim** herdados em novas vendas e contratos (Anexo A e Anexo B), e modal de carreira com soma viva de 100% e aviso claro de vigência apenas para vendas futuras.
4. **Comercial & Agenda (Prioridade 4):**
   - *Antes:* seletores nativos de data/mês, bloco de madrugada ruidoso, endereço em texto livre sem assistência e Agenda Lista desalinhada do cabeçalho do mês.
   - *Depois:* calendário visual pt-BR em todos os fluxos, aviso discreto de madrugada D+1 apenas para `00:00..06:59`, CEP local assistido com confirmação de sobrescrita + fallback internacional, filtros salvos na URL e Agenda Lista com alternância explícita `Todos` / `Mês`.
5. **Transversal (Prioridade 5):**
   - *Antes:* topbar do ADMIN lotada, troca de equipe escondida no menu da conta, controles `EMAIL_MOCK` visíveis para não-admins e grade de KPIs desbalanceada no Início do Vendedor.
   - *Depois:* topbar de 8 itens com `Gestão ▾` (inclusive sheet mobile dedicado), `Trocar ▾` direto na faixa de contexto, atalho `Minhas comissões` para Vendedor em grade de 4 KPIs equilibrada, e interface livre de jargões/códigos internos.

### 3.2 Melhorias e correções extras descobertas durante a execução e inspeção visual

1. **Bug real de escala percentual (`5000%` → `50%`)** em `src/ui/finance-detail.tsx` e `src/ui/career-rule-panel.tsx`: `percentUnits` usa escala `RATE_ONE_PERCENT = 10_000n` (4 casas decimais); a inspeção visual de `02-financeiro-mesa-pagamentos-1440.png` detectou `Carreira · 5000%`, corrigido imediatamente usando `formatRateUnits` canônico do domínio.
2. **Conflito de layout CSS na tabela financeira desktop**: a classe legada `.fin-line-row` (`display: flex; flex-wrap: wrap`) sobrescrevia `<tr>`, empurrando a coluna de ações (`Marcar como pago •••`) para uma segunda linha à esquerda; corrigido com `tr.fin-desk-row { display: table-row; }` preservando o seletor `.fin-line-row` e o layout responsivo mobile.
3. **Contraste WCAG 2.1 AA no calendário pt-BR**: o Axe sobre o popover aberto detectou `.dp-day.outside` (`#9ea89e` sobre `#fff`, abaixo de 4,5:1); ajustado para `#5b6559` (6,0:1), zerando violações em todas as 25 telas auditadas.
4. **Recorte lateral do dropdown `Gestão ▾` em mobile 390px**: a inspeção visual de `20-mobile-390-gestao-admin.png` flagrou `right: 0` cortando o menu à esquerda quando `Gestão ▾` quebrava para a segunda linha; corrigido com sheet horizontal fixo (`left: 14px; right: 14px`), totalmente legível em 320px/390px.
5. **Grade de 4 KPIs no Início do Vendedor & saneamento final de Relatórios**: ajustada grade `.home-kpis[data-count="4"]` para linha única de 4 cartões sem órfão, removida menção interna `Proposta analítica D07` e eliminadas todas as strings `apresentação(ões)`, `registro(s)`, `show(s)` e `linha(s)` em `src/domain/reports.ts` e `src/ui/reports-workspace.tsx`.
6. **Navegação SPA sem corrida de hidratação SSR**: links internos críticos (`AddLink`, `CommercialTabs`, atalhos do Início e cards de Artistas) migrados de `<a href>` cru para `<Link prefetch={false}>`, eliminando recarregamentos completos de documento e ganhando fluidez real na navegação diária.

---

## 4. Evidência técnica integral (comandos e resultados efetivos)

Todas as execuções abaixo ocorreram no ambiente local sintético (**Node v24.22.3**, **Next.js 16.5.3**, **Prisma 7.10.1**, **MariaDB 12.3.4** em `127.0.0.1:33307`, banco descartável `nine_e7_synthetic`) sobre o código final desta branch:

| Verificação / Comando | Resultado efetivo | Detalhes |
|---|---|---|
| `npm run db:verify-ddl` | **PASSOU (exit 0)** | 13 migrações validadas em ensaio SQL puro (incluindo `202612210013_dual_riders_camarim`), checksums e CHECKs D08/D01/S80/S97/D06/CON exercitados (`errno 4025` verificado). |
| `npm run db:migrate && npm run db:status && npm run db:diff && npm run db:seed` | **PASSOU (exit 0)** | 13 migrações aplicadas, schema sincronizado (`0 drift`), seed idempotente sintético aplicado. |
| `npm run lint` (`eslint .`) | **PASSOU (exit 0)** | **0 erros, 0 avisos**. |
| `npm run typecheck` (`tsc --noEmit`) | **PASSOU (exit 0)** | **0 erros TypeScript**. |
| `npm run test:unit` | **57/57 PASSOU (exit 0)** | Comparativo vs V88 (55 unit): +2 regressões novas (`H94-02` riders independentes e `H94-08` catálogo geo offline/filtro sem acento). Escala sintética Relatórios: 1.200 apresentações em ~112–118 ms. |
| `npm run build` | **PASSOU (exit 0)** | Prisma Client 7.10.1 + build de produção Next.js 16.5.3 limpo. |
| `npm run test:web` — **5 suítes HTTP** | **44/44 PASSOU (exit 0)** | `http.test.mjs` **16/16**, `e72-http.test.mjs` **10/10** (+1 `V96.1 B2`), `e73-http.test.mjs` **11/11**, `e74-http.test.mjs` **4/4**, `e75-http.test.mjs` **3/3** (+1 `Checkpoint A`). Comparativo vs V88: 42 → 44 HTTP. |
| `npm run test:web` — **5 suítes Playwright/Axe** | **17/17 PASSOU (exit 0)** | `browser.test.mjs` **10/10** (+1 `V96.1 C`), `e72-browser.test.mjs` **2/2**, `e73-browser.test.mjs` **3/3**, `e74-browser.test.mjs` **1/1**, `e75-browser.test.mjs` **1/1**. Comparativo vs V88: 16 → 17 Browser/Axe. |
| `npm run test:web` — **Smoke após reinício** | **PASSOU (exit 0)** | Sessão opaca, cadastros, Produção, Financeiro, comprovante privado, PDF de contrato e PDF do Artista preservados após reiniciar `next start`. |
| `npm audit --omit=dev` | **PASSOU (exit 0)** | **0 vulnerabilidades** em dependências de produção. |
| `node --env-file=.env.local scripts/backup-restore-check.mjs` | **PASSOU (exit 0)** | 50 tabelas, 2.075 linhas verificadas, 24 snapshots de fechamento, 42 documentos privados (5 tipos), sondas negativas (ausente/truncado) detectadas, origem intocada. |
| `node --env-file=.env.local scripts/d08-prep.mjs` | **PASSOU (exit 0)** | Dry-run idempotente, 0 escritas DB, 0 segredos, SHA-256 verificado. |
| Auditoria visual & escala (`v96-visual-audit.mjs`) | **PASSOU (exit 0)** | **25/25 visões** com **0 violações Axe WCAG 2.1 AA** e **0px overflow** (1440px e 390px), **20 PNGs** curados, login `inativa@nine.example` **`401`**, busca remota **600+ pessoas** (`Profissional Catálogo 555` + autopreenchimento Pix) validada e limpa. |

**Total automatizado preservado e expandido:** **118/118 testes + smoke após reinício + backup/restore + D08 + auditoria visual/Axe 25/25**.

---

## 5. Catálogo curado de evidências visuais (`reviews/evidence/e7-v96-ux-consolidation/`)

| # | Arquivo | Perfil & Viewport | Jornada / Achados demonstrados |
|---|---|---|---|
| 01 | [01-financeiro-mesa-recebimentos-1440.png](evidence/e7-v96-ux-consolidation/01-financeiro-mesa-recebimentos-1440.png) | Financeiro · 1440px | Mesa Financeira UX-01-A, KPIs, composição, aba Recebimentos, sinal a conferir e rodapé Fechamento (`H94-05`, `UX90-03`) |
| 02 | [02-financeiro-mesa-pagamentos-1440.png](evidence/e7-v96-ux-consolidation/02-financeiro-mesa-pagamentos-1440.png) | Financeiro · 1440px | Aba Pagamentos em tabela 7 colunas (`FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`), `Carreira · 50%`, Pix copiável e `•••` (`H94-05`, `UX90-19`) |
| 03 | [03-financeiro-mesa-pagamentos-390.png](evidence/e7-v96-ux-consolidation/03-financeiro-mesa-pagamentos-390.png) | Financeiro · 390px | Responsividade mobile da Mesa Financeira com cards limpos e 0px overflow (`H94-05`) |
| 04 | [04-financeiro-lista-custodia-1440.png](evidence/e7-v96-ux-consolidation/04-financeiro-lista-custodia-1440.png) | Financeiro · 1440px | Lista Financeiro com KPIs claros, abas `Shows` / `Taxas de equipes` e filtros (`UX90-03`, `UX90-08`) |
| 05 | [05-artistas-lista-1440.png](evidence/e7-v96-ux-consolidation/05-artistas-lista-1440.png) | ADMIN · 1440px | Lista editorial de Artistas com monogramas, gestão, riders e status `Carreira 100%` (`H94-01`) |
| 06 | [06-artista-perfil-ux01a-1440.png](evidence/e7-v96-ux-consolidation/06-artista-perfil-ux01a-1440.png) | ADMIN · 1440px | Perfil do Artista UX-01-A, **Rider técnico** e **Rider de camarim** independentes, Responsabilidades e barra `Divisão da carreira` (`H94-01`, `H94-02`) |
| 07 | [07-artista-carreira-modal-1440.png](evidence/e7-v96-ux-consolidation/07-artista-carreira-modal-1440.png) | ADMIN · 1440px | Modal `Editar participações` com busca de pessoas, barra viva `Total: 100,00%`, data de vigência pt-BR e aviso de preservação histórica (`H94-01`, `H94-03`, `H94-07`) |
| 08 | [08-artista-perfil-390.png](evidence/e7-v96-ux-consolidation/08-artista-perfil-390.png) | ADMIN · 390px | Perfil do Artista + dual riders + carreira em mobile 390px com 0px overflow (`H94-01`, `H94-02`) |
| 09 | [09-producao-ficha-r2-1440.png](evidence/e7-v96-ux-consolidation/09-producao-ficha-r2-1440.png) | Produção (Elisa) · 1440px | Ficha de Produção padrão `UX-02B-R2`, KPIs, entrega única `Entregar ao Financeiro`, rail lateral com rider e responsabilidades (`H94-06`) |
| 10 | [10-producao-busca-600-despesa-1440.png](evidence/e7-v96-ux-consolidation/10-producao-busca-600-despesa-1440.png) | Produção · 1440px | Modal `+ Adicionar despesa` com `PersonSearchPicker` encontrando `Profissional Catálogo 555` entre **600+ pessoas** com selo `Pix cadastrado` (`H94-07`) |
| 11 | [11-producao-ficha-r2-390.png](evidence/e7-v96-ux-consolidation/11-producao-ficha-r2-390.png) | Produção · 390px | Ficha de Produção R2 mobile 390px com 0px overflow (`H94-06`) |
| 12 | [12-novo-show-calendario-madrugada-1440.png](evidence/e7-v96-ux-consolidation/12-novo-show-calendario-madrugada-1440.png) | Vendedor · 1440px | Novo Show com calendário pt-BR (`Agosto 2027`, contraste AA) + aviso discreto opt-in `Madrugada seguinte (D+1)` para `01:30` (`H94-03`, `H94-04`) |
| 13 | [13-novo-local-cep-assistido-1440.png](evidence/e7-v96-ux-consolidation/13-novo-local-cep-assistido-1440.png) | Vendedor · 1440px | Modal contextual `Novo local` com CEP offline `01310-100` preenchendo `Av. Paulista, São Paulo/SP` (`H94-08`) |
| 14 | [14-comercial-lista-filtros-1440.png](evidence/e7-v96-ux-consolidation/14-comercial-lista-filtros-1440.png) | Vendedor · 1440px | Comercial Lista com 5 filtros alinhados, `MonthPickerInput` (`Todos os meses`) e persistência na URL (`H94-03`, `UX90-08`, `UX90-18`) |
| 15 | [15-topbar-gestao-admin-1440.png](evidence/e7-v96-ux-consolidation/15-topbar-gestao-admin-1440.png) | ADMIN · 1440px | Topbar enxuta com dropdown `Gestão ▾` aberto, `Trocar ▾` na faixa de contexto e Início 3×2 equilibrado (`H94-09`, `UX90-11`, `UX90-14`) |
| 16 | [16-agenda-lista-coerente-1440.png](evidence/e7-v96-ux-consolidation/16-agenda-lista-coerente-1440.png) | Vendedor · 1440px | Agenda Lista coerente (`Todos os períodos`, seletor `Todos (3) / Mês (3)` e selo D+1) (`UX90-07`) |
| 17 | [17-relatorios-limpo-1440.png](evidence/e7-v96-ux-consolidation/17-relatorios-limpo-1440.png) | ADMIN · 1440px | Relatórios sem códigos técnicos (`Mxx`/`D07`) e com pluralização natural pt-BR (`1 apresentação`, `1 registro`, `0 registros`) (`UX90-10`, `UX90-18`) |
| 18 | [18-notificacoes-operador-1440.png](evidence/e7-v96-ux-consolidation/18-notificacoes-operador-1440.png) | Financeiro · 1440px | Notificações de operador comum sem controles `EMAIL_MOCK`, com contexto completo de parcelas e urgência semântica (`UX90-10`, `UX90-16`) |
| 19 | [19-vendedor-inicio-comissoes-1440.png](evidence/e7-v96-ux-consolidation/19-vendedor-inicio-comissoes-1440.png) | Vendedor · 1440px | Início do Vendedor com linha única equilibrada de 4 KPIs e atalho direto `Minhas comissões` (`UX90-14`, `UX90-15`) |
| 20 | [20-mobile-390-gestao-admin.png](evidence/e7-v96-ux-consolidation/20-mobile-390-gestao-admin.png) | ADMIN · 390px | Menu `Gestão ▾` em mobile 390px renderizado como sheet limpo sem recorte lateral e com 0px overflow (`H94-09`, `UX90-11`) |

*(Perfis adicionais auditados em navegador com 0 Axe e 0px overflow: `artista`, `externo`, `ext-vendas`, `gestao`, `producao`.)*

---

## 6. Limitações explícitas, decisões em aberto e riscos residuais

1. **Ambiente estritamente local e sintético:** toda a validação técnica e visual ocorreu em ambiente local descartável (`MariaDB 12.3.4` + `Next.js 16.5.3` em `127.0.0.1:3108`) com dados 100% fictícios. O laboratório habitual da Hostinger (V93) **não foi tocado**.
2. **Catálogo de CEP/endereços offline (não é cobertura postal nacional):** `src/domain/geo.ts` fornece 27 UFs, lista curada de municípios brasileiros, fallback livre/internacional e CEPs sintéticos de demonstração para operação 100% offline sem custo ou serviço externo. Uma futura integração com base/API real de CEP (ex.: ViaCEP, Correios ou base licenciada local, definindo política de privacidade, SLA e fallback offline) requer **decisão e aprovação específica do operador**.
3. **Homologação humana pendente:** o portão de naturalidade foi exercitado por inspeção visual e jornadas automatizadas em navegador sintético. **Nenhuma homologação humana é declarada neste relatório.**
4. **Upgrade na hospedagem futura:** a migração `202612210013_dual_riders_camarim` é estritamente aditiva (`ALTER TABLE ... ADD COLUMN ... NULL`) e foi verificada via `db:verify-ddl` e `backup-restore-check.mjs` em massa local; sua aplicação no laboratório habitual da Hostinger só deverá ocorrer após revisão independente do ChatGPT e autorização expressa do operador, com backup prévio obrigatório.
5. **Próximo passo recomendado (para revisão independente pelo ChatGPT):** revisar os commits da branch `feature/e7-v96-ux-consolidation`, conferir as 20 evidências em `reviews/evidence/e7-v96-ux-consolidation/` e os resultados dos 118 testes + verificações operacionais, e então deliberar se recomenda ao operador a autorização específica de publicação no laboratório habitual V93 para homologação humana em lote.

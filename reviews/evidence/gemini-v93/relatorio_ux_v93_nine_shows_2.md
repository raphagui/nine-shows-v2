# Relatório Consolidado — Missão V90 / V93 (Nine Shows 2.0)
**Avaliação independente de Produto, UX/UI e experiência operacional**

---

## 1. Metadados e Escopo da Avaliação

- **Data:** 21/12/2026 (BRT)
- **Ambiente avaliado:** `https://stormy-lightgray-antelope-99.hostingersite.com/login` (laboratório habitual V88, checkpoint V93; dados anteriores preservados)
- **Nota de transição V91 → V93:** O endereço inicial da V91 (`civic-darkturquoise-anteater-66.hostingersite.com`) retornou erro de proxy (`upstream connect error or disconnect/reset before headers. reset reason: protocol error`) e foi desativado intencionalmente. Toda a avaliação funcional ocorreu no laboratório consolidado V93.
- **Base funcional informada:** `c18e0a32c5d6d3e8f9e744d59f44962dfd55de92` (adaptação de implantação `ade45d97a81ae364c76b4bd033c2c2f844c2f958`)
- **Massa de ensaio criada (`UX90-ensaio`):**
  - `UX90-ensaio Show Comum` (`Sol da Serra`, `15/04/2027` · `01:00` D+1 `16/04/2027`, R$ 15.000→16.500 cachê + R$ 2.000 logística = R$ 18.500,00; confirmado via sinal comercial de R$ 9.250,00 pelo ADMIN; cliente substituído de `Festival Pedra Clara` para `UX90-ensaio Produtora Aurora`).
  - `UX90-ensaio Pacote Multiartista` (tentativa de 2 artistas como vendedor — apenas `Sol da Serra` disponível; testado cadastro leve e radar de proximidade em `15/04/2027`).
  - `UX90-ensaio Pacote Misto` (`Sol da Serra` [Equipe Nine] + `Maré Alta` [Brisa Produções], criado pelo ADMIN).
  - `UX90-ensaio Produtora Aurora` (novo cliente via cadastro leve) e `UX90-ensaio Arena Serra` (novo local via cadastro leve).
  - Alteração legítima de papel via ADMIN: adicionado papel **`Financeiro`** (`Brisa Produções · Ativo`) a **Mauro Brisa** (`externo@nine.example`), que antes possuía apenas `Gestão`.
- **Credenciais/segredos:** Nenhuma senha ou segredo incluído neste relatório.
- **Homologação:** Este parecer **NÃO** declara homologação humana, **NÃO** altera código, **NÃO** propõe redesign livre e **NÃO** avança E8. Destina-se à crítica independente do ChatGPT.

### Fontes e referências acessadas vs. bloqueadas
- **Lidas integralmente:** `E7_5_UX_GEMINI_V91_PROMPT.md`, `E7_5_UX_GEMINI_V90_MISSION.md`, `E7_5_UX_GEMINI_V93_PROMPT.md`.
- **Bloqueadas para leitura automatizada no ambiente (não afirmada paridade pixel a pixel):**
  - `AGENTS.md`, `docs/RESUME.md`, `docs/INDEX.md`, `docs/design/UX_METHOD.md` e `E7_5_QUALITY_RECOVERY_V89_REVIEW.md` (GitHub blob não indexado para leitura estática no ambiente).
  - Protótipos HTML autônomos em `docs/design/` (`NINE_UX_STUDY_01_A.html`, `02_A_R5_2`, `02_A_HARMONIA`, `02_B_R2`, `02_B_R2_1`, `03_A`, `03_B`, `CONTRACTS_R4`, `04_REPORTS_R3`) — inacessíveis pelo navegador automatizado via GitHub tree (`GOOGLE_EXTENDED_OPT_OUT`). As comparações abaixo se apoiam diretamente nas regras canônicas descritas nas missões V90/V93 e na usabilidade operacional observada ao vivo.

---

## 2. Sumário Executivo

O Nine Shows 2.0 no laboratório V88 **melhorou bastante em estética, limpeza visual, cálculo determinístico e isolamento de privacidade**. A experiência de **Novo Show**, **edição comercial com histórico**, **cadastro leve de cliente/local**, **radar de proximidade**, **troca de cliente**, **privacidade do Artista** e **mascaramento em acordos mistos** funciona de maneira madura e agradável.

Porém, a avaliação ponta a ponta expôs **três problemas estruturais/operacionais graves** que impedem classificar o sistema como pronto para uso fluido sem ajuste focal:

1. **Roteamento pós-confirmação quebrado / "limbo" silencioso (`UX90-01`, Bloqueante):** Após confirmar `UX90-ensaio Show Comum` (`Sol da Serra`, Equipe Nine, sinal de R$ 9.250,00), **o Artista recebeu notificação e viu o show normalmente**, mas **Produção Nine (`Bianca` e `Elisa`) e Financeiro Nine (`Ciro`) NÃO viram o show** em suas listas nem em notificações. O sistema não avisa se falta vínculo de escopo ou atribuição no cadastro do artista.
2. **Financeiro externo completamente zerado para Mauro (`UX90-02`, Bloqueante):** Mesmo com o papel `Financeiro` ativo em `Brisa Produções`, Mauro vê **0 shows** em `/financeiro` — nem o show confirmado `GEM-V71-G05-MISTO` (`R$ 5.000,00`, `Sinal informado`, visível em `Comercial` e `Produção`), nem o repasse real de `R$ 4.500,00` oriundo de `GEM-V71-G02-A`.
3. **Saldo negativo de custódia exposto como "Recebido" (`UX90-03`, Fricção operacional importante):** Tanto em `/inicio` quanto em `/financeiro`, Ciro vê **`Recebido: -R$ 4.000,00`** sem explicação contextual imediata de que isso representa custódia líquida após repasse (`R$ 500,00 - R$ 4.500,00` em `GEM-V71-G02-A`).

Além disso, há fricções de consistência importantes (divergência de contagens entre `Início`, `Agenda` e `Comercial`, exposição de jargões técnicos como `EMAIL_MOCK`, `M01 · Fluxo pela data do fato`, `Fonte canônica em centavos`, perda de filtros ao voltar da ficha, `input type="date"` em formato `mm/dd/yyyy`, ausência de edição/despesa tardia na ficha entregue de Produção e falta de tela de Demonstrativos/Contratos para o Artista).

---

## 3. Cobertura de Contas e Jornadas

| Conta / Papel | Status da avaliação | Observações |
| :--- | :--- | :--- |
| `vendedor@nine.example` (Renato) | **Concluída (parcial no PDF)** | Início, Agenda, Comercial, Novo Show comum, pacote multiartista, cadastro leve, conflito D+1, edição com histórico, substituição de cliente, proteção de rascunho, Contrato (minuta + rider), Relatórios e Artistas testados. Botão `Emitir versão (PDF)` bloqueado pela trava de confirmação do navegador. |
| `admin@nine.example` (Cecília) | **Concluída** | Início, 11 itens de menu, troca de contexto (`Brisa` ↔ Global), Pessoas/Equipes, acúmulo de `Financeiro` em Mauro, inspeção de Elisa/Davi/Luiza, Artistas, criação de `UX90-ensaio Pacote Misto` e confirmação de `UX90-ensaio Show Comum` via sinal. |
| `producao@nine.example` (Bianca) | **Bloqueada por escopo** | 0 artistas, 0 notificações, 0 shows em todas as telas e filtros (`AVAILABLE`, `UNASSIGNED`, etc.). |
| `segunda@nine.example` (Elisa) | **Concluída** | Troca de contexto `Brisa` ↔ `Equipe Nine` validada (esconde/exibe `Comercial` e `+ Novo Show`). Fluxo de Produção inspecionado em `Noite de Pedra Clara` e `GEM-V71-G02-A` (modais de profissional, despesa, comprovante, snapshot e histórico). |
| `financeiro@nine.example` (Ciro) | **Concluída (parcial em fechamento/cancel.)** | Início, Notificações, Financeiro (`Noite de Pedra Clara` e `GEM-V71-G02-A`), modal de pagamento, conferência de sinal, `Taxas de equipes` e Relatórios. Não havia shows fechados nem controles visíveis de cancelamento/devolução/retenção. |
| `externo@nine.example` (Mauro) | **Concluída** | Gestão + Financeiro Brisa validados; isolamento impecável; Financeiro zerado (achado `UX90-02`). |
| `artista@nine.example` (Sol da Serra) | **Concluída** | Início, Notificações, Agenda (com indisponibilidade), Produção (visão restrita sem Pix/valores), Relatórios e Artistas. |
| `sem-escopo@nine.example` (Davi) | **Concluída** | Bloqueio seguro em `/comercial`, `/producao`, `/financeiro` confirmado; falta orientação no `/inicio`. |
| `ext-vendas@nine.example` (Nina) | **Não testada em login próprio** | Inspecionada via ADMIN em `/pessoas` e como vendedora nos registros de `Brisa Produções` (`Encontro das Marés`, `GEM-V71-G06-BRISA`). |
| `gestao@nine.example` (Joana) | **Não testada em login próprio** | Citada nas participações de carreira (`Joana Dias`, 50%). |
| `inativa@nine.example` / `externo-fora@nine.example` | **Não testadas em login próprio** | `Luiza Desativada` inspecionada via ADMIN (conta inativa, porém formulário `Novo vínculo` habilitado); `externo-fora` não listado entre as 14 pessoas de `/pessoas`. |

**Limitação de viewport:** O agente de navegador automatizado não disponibiliza redimensionamento explícito entre `1440`, `1024`, `390` e `320` px; portanto, **nenhuma conclusão de mobile é inferida a partir do desktop**. A verificação fina de responsividade mobile (390/320 px) permanece pendente.

---

## 4. Achados Detalhados (`UX90-NN`)

### Bloqueantes

#### UX90-01 — Show confirmado desaparece da fila de Produção e Financeiro sem explicação
- **Prioridade:** Bloqueante
- **Módulos e perfis afetados:** Produção (`producao@nine.example`, `segunda@nine.example`), Financeiro (`financeiro@nine.example`), ADMIN/Gestão
- **Passos para reprodução:**
  1. Como `vendedor@nine.example`, cadastrar `UX90-ensaio Show Comum` (`Sol da Serra`, Equipe Nine).
  2. Como `admin@nine.example`, confirmar o show informando sinal comercial de R$ 9.250,00.
  3. Acessar como `producao@nine.example` (Bianca), `segunda@nine.example` (Elisa — Equipe Nine) e `financeiro@nine.example` (Ciro).
- **Resultado observado:** O Artista (`Sol da Serra`) recebeu notificação de `Show confirmado` e visualizou o show em Agenda/Relatórios. Porém, **Bianca viu 0 artistas / 0 shows / 0 notificações**; **Elisa não viu `UX90-ensaio Show Comum` em Produção**; **Ciro não viu o show nem o sinal de R$ 9.250,00 a conferir em Financeiro ou Notificações**. Não há nenhum aviso explicando o motivo.
- **Resultado esperado (V90/V93):** Shows confirmados devem cair na fila dos produtores elegíveis e do Financeiro da equipe responsável sem exigir que o vendedor indique produtor nominal, e contas sem vínculo de artista devem explicar claramente o motivo do estado vazio.
- **Impacto operacional:** Risco real de shows confirmados passarem despercebidos, sem produção organizada e sem conferência de sinal.
- **Sugestão focal:** Garantir roteamento/visibilidade automática para Produção e Financeiro da equipe do acordo quando o artista tiver `Prod. / Fin.: A definir` (ou exibir alerta claro na confirmação para o ADMIN). Substituir estados vazios genéricos por mensagem contextual orientando vínculo de escopo.
- **O que preservar:** O vendedor continuar **sem** precisar definir produtor nominal; a notificação imediata ao artista; o isolamento entre equipes.

#### UX90-02 — Módulo Financeiro da equipe externa (Brisa) completamente zerado
- **Prioridade:** Bloqueante
- **Módulo e perfil afetado:** Financeiro e Relatórios (`externo@nine.example` — Mauro Brisa, `Gestão · Financeiro`)
- **Passos para reprodução:**
  1. Via ADMIN, acumular o papel `Financeiro` (`Brisa Produções · Ativo`) em Mauro.
  2. Entrar como `externo@nine.example` e abrir `/financeiro` (filtro `Todas as situações`) e `/relatorios` → aba `Financeiro`.
- **Resultado observado:** Tudo zerado (`R$ 0,00` e `"Nenhuma apresentação confirmada encontrada para os filtros atuais"`). Nem o show confirmado **`GEM-V71-G05-MISTO`** (`R$ 5.000,00`, `Sinal informado` em `Comercial`, listado em `Produção`) nem o repasse real de **`R$ 4.500,00`** (`Equipe Nine → Brisa Produções` em `GEM-V71-G02-A`) aparecem para Mauro.
- **Resultado esperado (V90/V93):** O Financeiro externo deve visualizar e gerir recebimentos, repasses recebidos e saldos das apresentações sob sua responsabilidade, mantendo isolamento dos dados da Nine.
- **Impacto operacional:** Impossibilita operação financeira da equipe externa mesmo após atribuição correta do papel.
- **Sugestão focal:** Verificar o filtro/escopo de exibição de `/financeiro` e da aba `Financeiro` em `/relatorios` para papéis externos acumulados (`Gestão · Financeiro`) e para repasses recebidos entre equipes.
- **O que preservar:** O mascaramento de contratante (`Contratante restrito ao acordo`) e `Valor no seu escopo` em pacotes mistos.

---

### Fricções operacionais importantes

#### UX90-03 — "Recebido: -R$ 4.000,00" negativo sem explicação contextual
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** Início e Financeiro (`financeiro@nine.example`)
- **Observado:** No card `Financeiro · Falta pagar` da Home e no KPI `Recebido` de `/financeiro`, o sistema exibe **`-R$ 4.000,00`**. Só abrindo `GEM-V71-G02-A` descobre-se que são `R$ 500,00` recebidos menos `R$ 4.500,00` repassados à Brisa (`Custódia após repasses: -R$ 4.000,00`).
- **Esperado:** Distinguir claramente **Recebido de contratantes** (`R$ 500,00`) de **Repasses enviados** (`R$ 4.500,00`) e **Saldo em custódia** (`-R$ 4.000,00`), sem rotular um líquido negativo de custódia simplesmente como "Recebido".
- **Impacto:** Gera alarme falso e desconfiança imediata nos números financeiros.
- **O que preservar:** A exatidão em centavos e a rastreabilidade de `Repasses reais entre equipes`.

#### UX90-04 — Vendedor (Renato) vê artistas inconsistentes entre módulos e não consegue montar pacote multiartista
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** `/comercial/novo`, `/artistas` e `/relatorios` (`vendedor@nine.example`)
- **Observado:** Em `/artistas` e no select `Adicionar outro artista` de `/comercial/novo`, apenas `Sol da Serra` aparece (impedindo criar pacote multiartista). Porém, em `/relatorios`, o filtro lista `Banda Horizonte` e o ranking exibe `Maré Alta`.
- **Impacto:** Bloqueia venda multiartista pelo vendedor e confunde o usuário com listas divergentes entre módulos.
- **O que preservar:** O fluxo de bloco independente por artista na seção `03 · Agenda` de `/comercial/novo` (funcionou muito bem para o ADMIN).

#### UX90-05 — Produção não permite adicionar/corrigir despesa tardia após entrega ao Financeiro
- **Prioridade:** Fricção operacional importante
- **Módulo e perfil afetado:** Produção (`segunda@nine.example` — Elisa)
- **Observado:** Na ficha de `GEM-V71-G02-A` (`Entregue`), Elisa consegue ver `Ver entrega original` e `Ver histórico (6)`, mas **não há botão visível para editar ou lançar informação/despesa tardia** (como nota fiscal ou reembolso recebido após entrega).
- **Esperado (V90/UX-02B):** Permitir registrar informação tardia ou correção controlada após entrega, preservando o snapshot original entregue.
- **O que preservar:** O modal `Ver entrega original` imutável com data, hora e autor.

#### UX90-06 — Divergência entre status Comercial e presença em Produção (`Encontro das Marés`)
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** Comercial e Produção (`externo@nine.example`)
- **Observado:** `Encontro das Marés` está **`Em negociação`** em `Comercial`, mas aparece em `Produção` sob o subtítulo *"dos shows confirmados no seu escopo"*.
- **Sugestão focal:** Alinhar critério de entrada em Produção ou sinalizar claramente na ficha que trata-se de pré-produção de show ainda em negociação.

#### UX90-07 — Divergência de contagens sem explicação entre Início, Agenda e Comercial
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** Início, Agenda, Comercial (`vendedor@nine.example`)
- **Observado:** No perfil de Renato: sino = `4` vs. `Ações pendentes` = `3`; KPI `Apresentações em negociação` = `5` vs. card `Negociações em andamento` = `2`; `Comercial` exibe `Em negociação (2)` e `Acordos confirmados (1)` (`3 negociações exibidas`), enquanto `Início` e `Agenda -> Lista` indicam `9` apresentações. Além disso, `Agenda -> Lista` mantém `< Dezembro de 2026 >` no topo enquanto lista shows de dezembro/2026 a fevereiro/2027.
- **Sugestão focal:** Explicar no rótulo a diferença entre **apresentações** e **negociações/acordos** e respeitar (ou ocultar) o seletor de mês na visualização `Lista`.

#### UX90-08 — Perda do filtro de busca ao voltar da ficha comercial
- **Prioridade:** Fricção operacional importante
- **Módulo e perfil afetado:** Comercial (`vendedor@nine.example`)
- **Observado:** Ao buscar `"Festival"` em `/comercial`, abrir um registro e clicar em `‹ Comercial`, o filtro de busca é perdido.
- **Sugestão focal:** Persistir filtros ativos na URL (query string) ou no estado de sessão durante a navegação lista ↔ detalhe.

#### UX90-09 — Preenchimento incompleto do local + formato de data `mm/dd/yyyy`
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** `/comercial/novo` e modal `Informar sinal` (`vendedor@nine.example`, `admin@nine.example`)
- **Observado:** Ao selecionar o local cadastrado `Teatro Vale Verde · Costa Clara`, `Cidade` veio preenchida mas **`Estado / região` ficou vazio** (exigiu digitar `BA`). Os inputs nativos `<input type="date">` exibem `mm/dd/yyyy` (`04/15/2027`, `12/21/2026`), enquanto o resumo e o resto do sistema usam `DD/MM/AAAA`. No horário `01:00`, o checkbox `Madrugada seguinte (D+1)` foi habilitado, mas não marcou automaticamente nem exibiu alerta preventivo.
- **O que preservar:** O excelente banner após marcar `D+1`: *"Noite comercial de 15/04/2027 · apresentação na madrugada seguinte: 16/04/2027 às 01:00."*

#### UX90-10 — Jargão técnico e códigos internos expostos ao usuário final
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** Relatórios e Notificações (todos os perfis, incluindo Artista)
- **Observado:**
  - `Relatórios`: *"Fonte canônica em centavos · 2026"*, *"M01 · Fluxo pela data do fato"*, *"M18 · Recebimentos"*, *"Cobertura parcial (há Shows sem livro interno Nine)"*, *"Sem base neste recorte"*.
  - `Notificações`: botão **`Sincronizar outbox local (mock)`** e banner sobre `EMAIL_MOCK` / `payload simulado` visíveis até para Artista e Produção.
- **Sugestão focal:** Traduzir métricas e subtítulos para linguagem de negócio e ocultar/restringir controles de `outbox mock` ao perfil de administração/ambiente técnico.

#### UX90-11 — Troca de ambiente/contexto escondida em 3 passos e sempre redireciona para `/inicio`
- **Prioridade:** Fricção operacional importante
- **Módulo e perfil afetado:** Navegação global (`admin@nine.example`, `segunda@nine.example`)
- **Observado:** O rótulo `Nine Shows` / `Equipe Nine` no topo é texto estático (não clicável). Trocar de equipe exige abrir `Minha conta` → mudar `<select>` → clicar em `Abrir ambiente` (3 passos) e sempre redireciona de `/producao` para `/inicio`. Além disso, em `/producao`, o popover `Minha conta` sobrepõe parcialmente o filtro `Situação`.
- **O que preservar:** O recálculo correto de menu (`Comercial` / `+ Novo Show` somem em Brisa para Elisa), KPIs e notificações por ambiente.

#### UX90-12 — Artista sem módulo de Demonstrativos/Contratos e com textos de equipe interna
- **Prioridade:** Fricção operacional importante / Dúvida de Produto
- **Módulo e perfil afetado:** Artista (`artista@nine.example`)
- **Observado:** Menu do artista tem `Início`, `Agenda`, `Produção`, `Relatórios` e `Artistas`, mas não oferece área dedicada para **Demonstrativos financeiros** ou **Contratos**. Os *Acessos rápidos* usam textos de equipe interna (*"Organize equipe, despesas e prestação de contas..."*).
- **O que preservar:** A excelente tela restrita de Produção (*"Visão restrita ao artista: apresenta somente a equipe confirmada e os dados do evento, sem despesas, valores ou dados bancários."*).

#### UX90-13 — Falta de orientação na conta sem vínculo e permissão de vínculo em conta inativa
- **Prioridade:** Fricção operacional importante
- **Módulos e perfis afetados:** Início (`sem-escopo@nine.example`) e Pessoas (`admin@nine.example`)
- **Observado:**
  - `sem-escopo@nine.example` vê apenas `Sem equipe ativa` e o card `Relatórios`, sem nenhuma instrução sobre como solicitar acesso.
  - Em `/pessoas`, a conta `Luiza Desativada` (`inativa`) mantém o formulário **`Novo vínculo`** habilitado com `Situação: Ativo` e botão `Salvar vínculo`, sem aviso de que a conta está desativada.

#### UX90-14 — Ausência de comissão do vendedor na tela Início e na Ficha Comercial
- **Prioridade:** Fricção operacional importante / Dúvida de Produto
- **Módulos e perfis afetados:** Início e Ficha Comercial (`vendedor@nine.example`)
- **Observado:** Renato encontra `Ticket cachê` e a aba `Minhas comissões` dentro de `Relatórios`, mas **não há indicador de comissão nem de ticket médio** na tela `Início` nem na ficha do show `UX90-ensaio Show Comum`.

---

### Acabamento visual e consistência

| ID | Onde ocorre | Observado | Sugestão focal |
| :--- | :--- | :--- | :--- |
| **UX90-15** | `Início` (ADMIN / Brisa / Vendedor) | Grade de 6 KPIs quebra em **5 + 1** (`Indisponibilidades ativas` órfão); espaço vazio à direita na visão Vendedor; `Equipe Nine` repetido no topo e abaixo da saudação. | Ajustar grid para 3×2 equilibrado ou 4+2 e remover rótulo redundante. |
| **UX90-16** | `Início` e `Ações pendentes` | Dois cards idênticos de `Parcela vencida em aberto (Urgente)` para `Noite de Pedra Clara` sem data/valor/número da parcela; badge `Urgente` sem cor de alerta semântica. | Exibir número da parcela, vencimento e valor; dar destaque âmbar/vermelho suave ao badge `Urgente`. |
| **UX90-17** | `Relatórios` | Rótulo `Indicador` encosta/sobrepõe levemente a borda do `<select>` (`Indicador[M18 · Recebimentos]`). | Adicionar espaçamento (`gap`/margin) entre rótulo e controle. |
| **UX90-18** | `Comercial` / `Agenda` / `Produção` | Placeholder nativo `-------- ----` no filtro `Mês`; nomes truncados na grade mensal (`Sol da ...`); pluralização rígida `1 apresentação(ões)`; botão `Buscar` ocupa largura total em `Produção` (Brisa); seta colada em `Mais ações▾`. | Ajustes pontuais de copy, truncamento e layout. |
| **UX90-19** | `Pessoas` e `Artistas` (ADMIN) | *Eyebrow* fixo exibe `GESTÃO` até para **Elisa** (que não tem papel de Gestão); cards de `/artistas` não exibem a equipe gestora nem rider/mínimo; `/comercial/novo` não exibe a equipe gestora de cada artista em pacotes mistos. | Refletir papéis reais no *eyebrow* e adicionar badge discreto da equipe gestora nos cards/seleção de artista. |

---

## 5. Pontos Positivos Efetivamente Comprovados

1. **Cadastro leve contextual impecável:** Em `/comercial/novo`, `+ Novo cliente` e `+ Novo local` exigem apenas **1 campo obrigatório** (`Nome`), vêm com `Brasil` pré-preenchido, salvam e selecionam automaticamente sem sair da tela.
2. **Proteção de rascunho em modais:** Editar um campo em `Editar negociação` e clicar em `Cancelar` dispara confirmação (`"Descartar as alterações desta janela?"`), mantendo os dados se cancelado.
3. **Edição comercial inteligente com histórico:** Alterar o cachê de `R$ 15.000` para `R$ 16.500` recalculou o total (`R$ 18.500`), exibiu alerta preventivo sobre as parcelas (`saldo de R$ 1.500,00 ainda não distribuído`) e gravou `v1`/`v2` no histórico com autor e timestamp.
4. **Substituição de cliente simples e auditável:** Ação dedicada `Substituir cliente` manteve o ID da negociação e registrou `v3` no histórico.
5. **Radar de proximidade (não bloqueante) e aviso D+1:** Detectou bidirecionalmente dois shows de `Sol da Serra` na mesma data (`15/04/2027`) sem bloquear o cadastro, e explicou com clareza a madrugada seguinte (`D+1 · 16/04/2027`).
6. **Contratos e Riders inteligentes:** 6 modelos reutilizáveis, aviso não bloqueante de dados cadastrais em aberto (`2` itens de `UX90-ensaio Produtora Aurora`), edição de cláusula refletindo em tempo real na prévia e `Anexo A · Rider técnico` incluído automaticamente.
7. **Isolamento, privacidade e segurança exemplares:** Zero vazamento de dados da Nine para `Brisa` ou `Artista`; `Contratante restrito ao acordo` em pacotes mistos; visão restrita de Produção para Artista; alerta de segurança **`Pix alterado no cadastro`** no Financeiro; bloqueio seguro em `sem-escopo@nine.example`.
8. **Boas práticas no Financeiro e Produção:** Botão `Confirmar sinal` sem relançar (`"Não precisa lançar de novo"`), `Corrigir` e `Desfazer` diretos nos movimentos, busca-ou-cadastro inline de profissional na Produção e snapshot imutável `Ver entrega original`.

---

## 6. Veredito por Módulo / Papel

| Módulo / Papel | Veredito | Síntese |
| :--- | :--- | :--- |
| **Comercial / Novo Show** | **Precisa ajuste focal** | Fluxo moderno, inteligente e agradável. Ajustar estado automático do local, formato de data `DD/MM/AAAA`, persistência de filtro no retorno e visibilidade de artistas para vendedor multiartista. |
| **Agenda** | **Precisa ajuste focal** | Boa navegação geral, mas precisa corrigir seletor de mês na visão `Lista`, truncamento excessivo na grade mensal e pluralização rígida. |
| **ADMIN / Pessoas / Equipes** | **Pronto para revisão humana (com acabamento)** | Boa autonomia, acúmulo de papéis e criação de pacote misto. Ajustar troca de contexto em menos passos, aviso em conta inativa e *eyebrow* de papéis reais. |
| **Produção** | **Bloqueado / Precisa ajuste focal** | Excelentes modais e histórico, mas sofre com `UX90-01` (shows confirmados não chegam à fila de Bianca/Elisa) e ausência de despesa/correção tardia pós-entrega (`UX90-05`). |
| **Financeiro** | **Bloqueado / Precisa ajuste focal** | Estrutura limpa e segura, mas sofre com `UX90-01` (sinal de `UX90-ensaio Show Comum` invisível a Ciro), `UX90-02` (Brisa zerado) e `UX90-03` (`Recebido: -R$ 4.000,00`). |
| **Artistas e Equipes Externas** | **Pronto para revisão humana (com ressalvas)** | Isolamento e privacidade muito sólidos; revisar copy dos *Acessos rápidos* do artista e confirmar escopo de demonstrativos/contratos. |
| **Contratos e Riders** | **Pronto para revisão humana** | Fluxo contextual, inteligente e simples (pendente apenas validação humana do botão `Emitir versão (PDF)` bloqueado pelo ambiente). |
| **Relatórios** | **Precisa ajuste focal** | Ricos em indicadores e exportações CSV; remover jargões técnicos (`M01`, `Fonte canônica em centavos`) e corrigir sobreposição no label `Indicador`. |

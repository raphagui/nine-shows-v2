# Relatório Consolidado — Integração Experimental UX-03B (T01–T06)

> **Natureza da entrega:** Integração operacional experimental em protótipo offline na branch `prototype/e5-ux03b-team-integration`. **Não constitui homologação humana, aceite financeiro definitivo, revisão final do ChatGPT nem autorização de PR, merge, migração, deploy ou alteração da linha 1.x.**

## 1. Identificação e Referências

- **Repositório:** `raphagui/nine-shows-v2`
- **Branch alvo exclusiva:** `prototype/e5-ux03b-team-integration`
- **Base funcional exclusiva:** `0cb8ccd1599577480ecc91ab6ff4aaa25e5d2ff7`
- **Checkpoint documental de fundação (referência somente leitura):** `3d6940da2be68a3e1daebbcef008642d955fc695` (`docs/preproduction-foundation`)
- **Referência visual executável:** `docs/design/NINE_UX_STUDY_03_B.html` (R1)
- **Checkpoints na branch:**
  - **Checkpoint A (`1e5555a`):** T01 (equipes, identidade única, vínculos/acessos, contexto e alçadas) + T02 (generalização financeira N-equipes e resolução PF-R01–R04), 154/154 unitários PASS.
  - **Checkpoint B (commit final desta entrega):** T03 (Taxas de equipes), T04 (integração visual UX-03B), T05 (Riders técnico e de camarim independentes), T06 (jornadas E2E completas, regressão integral, inspeção visual, builds determinísticos 2x e relatório consolidado).
- **Integridade preservada:** `main`, PR #1, `reviews/evidence/p03-r1/` e demais evidências históricas permaneceram intocados.

---

## 2. Matriz de Cobertura T01–T06

| Eixo | Origem / Decisão | Implementação (arquivos / pontos-chave) | Testes executados e resultado real |
| --- | --- | --- | --- |
| **T01 · Equipes independentes e sem usuários** | UX-03B H01–05, contrato T01 | `prototype/src/teams.mjs` (`ensureTeamsAndPeople`, `createTeam`, `updateTeam`, `teamById`, `activeLoginAccounts`); `prototype/src/ux03b-views.mjs` (`teamsIndexView`, `teamDetailView`, `openUx3Dialog`); `prototype/src/ho05-demo.mjs` (Equipe DJ Alexia inicia sem login ativo). | `ux03b-t01-t02.test.mjs` (PASS); `ux03b-integration.browser.test.mjs` T1 e T4 (criação de equipe sem login, confirmação comercial sem pendência artificial na Nine, ativação posterior de Matheus recuperando os mesmos Shows/IDs sem duplicar — PASS). |
| **T01 · Identidade única, múltiplos vínculos, contexto e alçadas** | UX-03B, D01–D03, contrato T01 | `prototype/src/teams.mjs` (`resolveActor`, `canSeeShow`, `canOpenShow`, `canAccessFinanceArea`, `canAccessProductionArea`, `canOpenArtistProfile`, `canSellInContext`, `canManagePeople`, `canGrantAccess`, `canEditShowOperational`, `grantOrUpdateAccess`, `recordAccessAudit`, ocultação de equipe não participante mesmo para ADMIN Nine); `prototype/src/domain.mjs` (`canRead`, `canSee`, `clientsFor`); `prototype/src/app.mjs` (`currentActor()`, guarda de rotas e comandos); `prototype/src/production-views.mjs` (isolamento de Pix para perfil Artista). | `ux03b-t01-t02.test.mjs` (identidade única multifunção, troca de contexto, negativas cruzadas de comandos diretos/links/PDF, revogação preservando fatos, isolamento de vendedor colega — PASS); `ux03b-integration.browser.test.mjs` T1/T3/T4 (PASS); `production.browser.test.mjs` B1/B2/B3/B8 (isolamento de Pix do Artista — PASS); `settlement.browser.test.mjs` (Gestor e Artista — PASS). |
| **T02 · Generalização N-equipes (3 e 5 equipes) + PF-I11** | PF §§16–17, D05.5, D07, contrato T02 | `prototype/src/settlement.mjs` (`dealTeamPosition`, `recordTeamTransfer`, `editTeamTransfer`, `undoTeamTransfer`, `position` com `viewTeamId`, `showClosuresForTeam`, zero regra especial para 2/3/5 equipes); `prototype/src/receipts.mjs` (`holderTeamId`, `splitParts` N-equipes); `prototype/src/r1-finance.mjs` (`teamTransferBlock` com 1 ou N obrigações, trânsito segregado, redação PF-I11 preservada); `prototype/src/settlement-views.mjs` (`team-transfer` com par origem→destino). | `ux03b-t01-t02.test.mjs` (venda conjunta R$ 30.000 em 3 equipes: todos Nine, todos C, separado, múltiplos Shows mesma equipe, externo→externo; generalização para 5 equipes/5 apresentações — PASS); `ux03b-integration.browser.test.mjs` T4 (venda conjunta R$ 30.000 em 3 equipes na UI com repasses parciais para Equipe DJ Alexia e Equipe Litoral C sem duplicar o total comercial — PASS); `pf-team-settlement.browser.test.mjs` (Aimi R$ 2.500 e Jhow/Alexia R$ 20.000 — PASS). |
| **T02 · Resolução PF-R01, PF-R02, PF-R03, PF-R04** | PF §17 (R01–R04) | **R01:** `settlement.mjs` (histórico de custódia/repasses preservado após mudança de gestão ou cancelamento de irmão, fechamento de irmão mantido). **R02:** `settlement.mjs` + `settlement-views.mjs` (`holderDivergent`: titular efetivo divergente NÃO zera saldo pendente). **R03:** obrigações indexadas por `fromTeamId -> toTeamId` com saldos e tetos individuais por contraparte. **R04:** `ho05-demo.mjs` (`HO05_SCHEMA_VERSION = 4`, auditoria retroativa de v2 sem reescrever fatos legítimos, upgrade idempotente v3→v4 com backup único). | `ux03b-t01-t02.test.mjs` (R01, R02, R03, R04 — PASS); `ux03b-integration.browser.test.mjs` T2 (upgrade real v3→v4 com Show legitimamente fechado preservado sem reset — PASS); `pf-guards.browser.test.mjs` (upgrades reais de `0d30cef` e `a9e96c5` — PASS); `pf-team-settlement.browser.test.mjs` (retomada real de `011dc43` e `a9e96c5` — PASS). |
| **T03 · Taxas de equipes (isenta por padrão + herança + duas abas)** | Contrato T03 + complemento 09/12 23h37 BRT | `prototype/src/team-fees.mjs` (`effectiveCacheBase`, `computeTeamFeeDue`, `syncShowTeamFee`, `teamFeeSummary`, `listTeamFees`, `overrideShowTeamFee`, `declareTeamFeePayment`, `confirmTeamFeePayment`, `recordDirectTeamFeeReceipt`, `correctTeamFeeEntry`, `undoTeamFeeEntry`); `prototype/src/domain.mjs` (`captureExternalFeeRuleOnConfirm` respeitando vigência); `prototype/src/r1-artists.mjs` (`Taxa Nine Shows (padrão)` somente ADMIN); `prototype/src/r1-finance.mjs` (duas abas `Fechamentos` \| `Taxas de equipes` com estado vazio `"Nenhuma taxa a receber"`, linha natural `Taxa Nine Shows` nos Pagamentos externos quando devida); `prototype/src/settlement-commands.mjs` e `settlement-views.mjs` (modais `team-fee-*`). **Sem retenção líquida em repasses, sem obrigação R$ 0 para isentos, logística protegida fora da base.** | `ux03b-t03-fees.test.mjs` (isenção inicial zero pendência, padrão fixo/% sobre cachê protegendo logística, não retroatividade, exceção por Show, declaração externa + conferência Nine no mesmo registro sem duplicação, registro direto sem usuário externo, correção/desfazer, bloqueio de autoisenção — PASS); `ux03b-integration.browser.test.mjs` T1 (E2E completo na UI: aba vazia, configuração 5% em DJ Alexia sem retroagir, novo Show 8k+2k gera R$ 400, Matheus informa R$ 200, Nine confere sem duplicar e registra R$ 200 direto, Matheus bloqueado de configurar taxa — PASS). |
| **T04 · Integração visual UX-03B** | `NINE_UX_STUDY_03_B.html` (R1) | `prototype/src/ux03b.css` (identidade R1, `overscroll-behavior: contain` em `<dialog>`, acessibilidade `tablist`/`tab`, responsividade até 320px); `prototype/src/ux03b-views.mjs` (`loginView` com recuperação simulada, `homeView` adaptada com `+ Novo Show` abrindo `#novo` Harmonia/R5.2, `teamsIndexView`, `teamDetailView`, `peopleIndexView`, `personDetailView`, `myShowsView`, `notificationsView` derivada localmente com lida ≠ resolvida); `prototype/src/views.mjs` (`shell` 8 áreas ADMIN, sino + contador, seletor de contexto explícito Nine/equipes, menu de perfil com login/sair e preferências); `prototype/src/app.mjs` (roteamento integrado). | `ux03b-integration.browser.test.mjs` T1/T3/T4 (PASS, 0 violações WCAG 2.1 AA em 1440/1366/1024/390/320); `harmonia.browser.test.mjs` (alinhamento unificado em 1440 e 320px — PASS); `r52.browser.test.mjs` (todos os 8 links da barra visíveis em 320px sem overflow — PASS); `test:a11y` (108 avaliações, 0 violações — PASS). |
| **T05 · Riders técnico e de camarim independentes** | HO05 + contrato T05 | `prototype/src/artist-profile.mjs` (`camarimRider`, `camarimRiderFile`, versionamento independente, sem fallback de camarim ausente para técnico); `prototype/src/r1-artists.mjs` (`Rider técnico padrão` + `Rider de camarim padrão` independentes no perfil do artista e dois `<details>` independentes na ficha comercial); `prototype/src/views.mjs` + `prototype/src/app.mjs` (Novo Show / Condições especiais com botões `open-rider`/`view-rider` e `open-camarim-rider`/`view-camarim-rider`, opção `"Não utilizar neste Show"`); `prototype/src/production-views.mjs` (`productionRidersPanel` com leitura dedicada de ambos os riders). | `ux03b-t05-riders.test.mjs` (independência total, opt-out, anexos, histórico não reescrito, ausência de camarim sem fallback para técnico — PASS); `ux03b-integration.browser.test.mjs` T1 (personalização do camarim no Novo Show mantendo técnico padrão e leitura independente na Produção — PASS); `browser.test.mjs` (43/43), `parity-new-show.browser.test.mjs` e `r1.browser.test.mjs` (100% preservados — PASS). |
| **T06 · Qualidade, regressão, builds e evidências** | Contrato T06 | `prototype/package.json` (`ux03b-t01-t02`, `ux03b-t03-fees`, `ux03b-t05-riders` em `test`; `ux03b-integration.browser.test.mjs` em `test:browser`); `prototype/scripts/build-offline.mjs` (inclusão determinística de `ux03b.css` e isolamento estrito entre edição técnica e HO05); `reviews/evidence/ux03b/` (logs reais, hashes e 15 capturas). | Unit 158/158, Browser 132/132, A11y 108/108 (0 violações), Evidence isolado 92/92 (0 violações), PDF estrutural 3/3, Builds 2x determinísticos idênticos. |

---

## 3. Builds Offline Determinísticos e Isolamento

Executados duas vezes consecutivas (`npm run build:offline` e `npm run build:offline:demo`) com conferência criptográfica registrada em `reviews/evidence/ux03b/hashes-sha256.txt`:

| Artefato | Tamanho (bytes) | SHA-256 (Passagem 1 = Passagem 2) | Determinismo 2x | Isolamento |
| --- | ---: | --- | :---: | --- |
| `prototype/offline/nine-shows-p03-r1.html` | 1.189.807 | `4675385C423CC37C5A6923143D4A879BA7FFD1BF6C5E28FD4FA45DFC8F521D46` | Idêntico (`True`) | 0 tokens HO05 (`DJ Aimi`, `DJ Alexia`, `DJ Keevin`, `Guilherme Duarte`, `Bruno Cardoso`, `Matheus Alves` ausentes) |
| `prototype/offline/nine-shows-demo-ho05.html` | 1.222.582 | `6AEDC2104BB2E8688F770B1EF5C987B40A13E4CA05311B4C1E595E121E895AD6` | Idêntico (`True`) | Armazenamento isolado (`nine-shows-demo-ho05-state-v1`), schema v4 com upgrade v3→v4 sem reset |

---

## 4. Resultados Reais da Regressão Final

Todos os logs completos estão preservados em UTF-8 em `reviews/evidence/ux03b/`:

| Suíte / Verificação | Comando | Resultado real | Log |
| --- | --- | --- | --- |
| **Unitária (20 arquivos)** | `npm test` | **158 / 158 PASS** (0 falhas, 0 pulados, 5,8s) | `reviews/evidence/ux03b/log-unit.txt` |
| **Navegador E2E completa (14 arquivos)** | `npm run test:browser` | **132 / 132 PASS** (0 falhas, 0 pulados, 342,8s) — revalidados `ux03b-integration` (4/4), `harmonia` (5/5) e `r52` (6/6) após polimento CSS final | `reviews/evidence/ux03b/log-browser.txt` |
| **Acessibilidade WCAG 2.1 AA** | `npm run test:a11y` | **108 cenários auditados · 0 violações** (1440, 1024, 390, 320px) | `reviews/evidence/ux03b/log-a11y.txt` |
| **Evidence P03-R1 (diretório isolado)** | `P03_EVIDENCE=<scratch> npm run evidence` | **92 avaliações · 0 violações** (1440, 1024, 390, 320px; `reviews/evidence/p03-r1/` preservado intacto) | `reviews/evidence/ux03b/log-evidence.txt` |
| **PDF Estrutural (nativo PDF 1.4)** | `npm run test:pdf` | **3 / 3 PASS** (`demonstrativo-artista` 1 pág., `demonstrativo-longo` 5 págs., `veredas-r1` 1 pág. — texto, valores, acentos e privacidade verificados) | `reviews/evidence/ux03b/log-pdf.txt` |

### Achados reais detectados e corrigidos durante a regressão

1. **Colisão de seletor entre rider técnico e de camarim (`browser.test.mjs` / `parity-new-show.browser.test.mjs`):** separação explícita em `open-rider`/`view-rider` (técnico) e `open-camarim-rider`/`view-camarim-rider` (camarim), além de dois `<details>` independentes na ficha comercial (`r1-artists.mjs`).
2. **Isolamento de Pix do Artista e permissão de Gestor com objeto `actor`:** `production-views.mjs`, `r1-artists.mjs`, `settlement-views.mjs` e `settlement.mjs` ainda continham verificações `ROLES[role]` / `role === 'manager'` que não resolviam quando `role` era passado como objeto `actor`. Todas foram normalizadas para resolver tanto string quanto objeto `actor`, restaurando o ocultamento estrito da chave Pix na visão de Artista em Produção e o botão `Atribuir preço` do Gestor.
3. **Compatibilidade de redação PF-I11 em repasse único (`r1-finance.mjs`):** preservada a redação `A receber da equipe externa: R$ ...` / `Repasse recebido integralmente` quando há 1 obrigação envolvendo a Nine, mantendo a projeção generalizada `Equipe A → Equipe B` para 2+ obrigações e repasses externo→externo.
4. **Quebra responsiva da barra UX-03B em 320px (`ux03b.css`):** todos os 8 links do cabeçalho ADMIN quebram em 2 linhas legíveis dentro de 320px sem overflow horizontal.

---

## 5. Evidências Visuais e Inspeção Real

Todas as 15 capturas em `reviews/evidence/ux03b/` foram geradas em execução offline real (sem rede, `axe-core` WCAG 2.1 AA = 0 violações, `fits()` = 0 overflow) e inspecionadas visualmente:

- **Login UX-03B:** `ux03b-login-1440.png`, `ux03b-login-390.png`
- **Início adaptado + `+ Novo Show`:** `ux03b-home-admin-1440.png`, `ux03b-home-admin-1366.png` (notebook `1366×680`), `ux03b-home-admin-390.png`, `ux03b-home-admin-320.png`
- **Equipes e Pessoas:** `ux03b-equipes-1440.png`, `ux03b-pessoas-1440.png`
- **Financeiro Nine · Taxas de equipes:** `ux03b-finance-taxas-empty-1440.png` (`"Nenhuma taxa a receber"`), `ux03b-finance-taxas-pending-1440.png`, `ux03b-finance-taxas-pending-1024.png`
- **Financeiro externo · Taxa Nine Shows em Pagamentos:** `ux03b-external-finance-fee-1440.png`
- **Financeiro 3 equipes (R$ 30.000) · Repasses parciais segregados:** `ux03b-3team-transfers-1440.png`
- **Riders independentes (Artistas e Produção):** `ux03b-riders-artist-1440.png`, `ux03b-riders-production-1440.png`

### Ajustes realizados a partir da inspeção visual

1. **Botões `+ Novo Show` e `Agenda` no Início (`ux03b.css`):** estilizados como botões primário (`#d4f477`) e secundário (substituindo o estilo padrão de `<a>` azul sublinhado observado na primeira captura).
2. **Botões `Editar` dos riders em `Artistas` (`ux03b.css`):** adicionado `flex: none; white-space: nowrap` em `.panel .item > button`, corrigindo a quebra vertical letra por letra (`E-d-i-t-a-r`) ao lado do texto extenso dos riders da DJ Alexia.
3. **Cartão de KPIs em 320px (`ux03b.css`):** empilhamento em 1 coluna abaixo de `520px`, eliminando a quebra de palavra `"acompanhamen-to"` em telas ultracompactas.

---

## 6. Métricas de Gestos e Naturalidade Operacional

| Fluxo operacional | Passos / gestos reais na UI | Observação |
| --- | --- | --- |
| Criar nova equipe sem usuários externos | **3 ações** (`Equipes` → `+ Nova equipe` → nome + `Criar equipe`) | Zero exigência de gestor, convite ou credencial |
| Configurar Taxa Nine Shows para novos Shows de artista externo | **4 ações** (`Artistas` → artista → `Configurar taxa` → modalidade/valor/vigência + `Salvar`) | Não retroage para Shows anteriores; logística protegida |
| Conferir pagamento de taxa informado ou registrar recebimento direto | **2 ações** na aba `Financeiro → Taxas de equipes` (`Conferir recebimento` / `Registrar recebimento` → confirmar no modal) | Sem precisar abrir cada Show; mesmo lançamento sem duplicar |
| Informar pagamento de taxa pela equipe externa | **3 ações** (`Financeiro` do Show → aba `Pagamentos` → `Informar pagamento` na linha `Taxa Nine Shows`) | Aparece somente quando aplicável; isentos não veem cobrança R$ 0 |
| Personalizar Rider de camarim sem alterar Rider técnico no Novo Show | **3 ações** (`Personalizar` em Rider de camarim → origem/referência → `Aplicar`) | Técnico e camarim independentes em Artistas, Novo Show, Comercial e Produção |
| Alternar contexto Nine / Equipe externa | **1 ação** no seletor `Ambiente de trabalho` na barra de contexto | Explícito e auditado para ADMIN Nine transversal |
| Abrir Novo Show a partir do Início (usuário autorizado) | **1 ação** (`+ Novo Show` no topo ou card de atalho) | Abre diretamente o formulário Harmonia/R5.2 existente |

---

## 7. Limitações Explícitas e Itens para Portão Global E5/E6

Registrados de forma transparente conforme o contrato T06 (item 5):

1. **Protótipo 100% local/simulado:** não há autenticação real, backend, persistência multiusuário em banco de dados, envio real de e-mails/notificações, integração bancária/Pix ou cobrança automática. Os controles de acesso são client-side (centralizados em `teams.mjs`/`domain.mjs`) e deverão ser reimplementados com autorização server-side na etapa definitiva (E6+).
2. **Sem retenção automática / compensação líquida de taxas em repasses:** conforme determinação expressa do contrato, a Taxa Nine Shows e os repasses entre equipes permanecem obrigações distintas e rastreáveis separadamente; eventual política de abatimento líquido segue em aberto para E5/E6.
3. **Base alternativa de Taxa Nine Shows em aberto:** o protótipo aplica percentual exclusivamente sobre o *cachê original* (protegendo logística); qualquer base alternativa contratual permanece em aberto para decisão de negócio.
4. **Alçadas locais de gestor externo:** o gestor local opera produção, financeiro e dados operacionais autorizados de sua equipe sem acesso ao catálogo de clientes da Nine, concessão de login ou edição da Taxa Nine Shows; granularidades adicionais de delegação local aguardam validação E5/E6.
5. **Fora de escopo preservado:** não foram implementados agrupamento visual de eventos independentes, catálogo amplo de relatórios, recursos expandidos de Artistas, migração de dados da linha 1.x ou definição final de stack/hospedagem.
6. **Validação PDF em host Windows sem Poppler:** `test:pdf` validou os 3 PDFs pelo parser estrutural nativo PDF 1.4 (margens, texto, valores, acentos e privacidade); `pdfinfo`/`pdftoppm` não estavam disponíveis neste host Windows (mesma limitação já documentada anteriormente para ambientes sem Poppler).
7. **Comparação visual pixel-a-pixel (`test:visual`):** o script legado `r1-visual.mjs` depende do utilitário `convert` (ImageMagick), indisponível neste host; a validação visual foi executada por captura real Playwright nos 5 viewports (`1440`, `1366×680`, `1024`, `390`, `320`) + inspeção visual direta + `axe-core` WCAG 2.1 AA + verificação de alinhamento e zero overflow em `harmonia.browser.test.mjs`, `r52.browser.test.mjs` e `ux03b-integration.browser.test.mjs`.

---

## 8. Roteiro Humano Curto de Avaliação (≈ 10 minutos)

Abra offline no navegador o arquivo `prototype/offline/nine-shows-demo-ho05.html`:

1. **Entrada e Início (1 min):** confira a abertura em **Início** (`Olá, Guilherme.`), o botão verde **`+ Novo Show`**, os avisos reais em *Precisa da sua atenção* e o seletor de contexto **Nine Shows / Equipe DJ Alexia**. Clique em **Trocar usuário** para ver o **Login simulado UX-03B** (note que **Matheus Alves** ainda não aparece) e teste *Esqueci minha senha*.
2. **Equipe sem usuários + Financeiro Nine em duas abas (2 min):** abra **Equipes**, verifique **Equipe DJ Alexia** operando com *Sem usuários ativos* e crie uma equipe nova sem usuários. Abra **Financeiro** e clique na aba **Taxas de equipes** — confirme o estado limpo `"Nenhuma taxa a receber"` (isenção inicial sem cobrança R$ 0).
3. **Taxa externa + Riders independentes (3 min):** abra **Artistas → DJ Alexia**; veja **Rider técnico padrão** e **Rider de camarim padrão** separados. Clique em **Configurar taxa**, defina **Percentual 5%** sobre cachê a partir da data atual e salve. Confirme em **Financeiro → Taxas de equipes** que Shows passados continuam sem cobrança retroativa. Clique em **Início → `+ Novo Show`**, crie um Show da **DJ Alexia** com cachê `R$ 8.000` + logística `R$ 2.000`, personalize apenas o **Rider de camarim**, anexe o contrato de exemplo e confirme em **Taxas de equipes** a obrigação única de **R$ 400,00** (logística protegida).
4. **Ativação tardia de usuário externo e pagamento de taxa (2 min):** em **Pessoas → Matheus Alves**, clique em **Conceder acesso** (Gestor + Produção + Financeiro) e entre como **Matheus Alves** pelo Login. Verifique que ele **não vê** `+ Novo Show`, **não vê** shows da DJ Aimi e **não pode** editar a Taxa Nine Shows. Abra a **Produção** do Show criado para ver os dois riders independentes e abra o **Financeiro → Pagamentos** para informar um pagamento parcial de `R$ 200,00` na linha **Taxa Nine Shows**. Volte como **Guilherme Duarte**, confira o recebimento de `R$ 200,00` na aba **Taxas de equipes** (sem duplicar) e registre os `R$ 200,00` restantes diretamente.
5. **Venda conjunta 3 equipes + Fechamentos PF-I11 (2 min):** teste a alternância em **Financeiro → Fechamentos** (Aimi unitário / pacote Jhow + Alexia R$ 20.000) ou crie um pacote com 3 equipes (Nine + Alexia + equipe nova) para confirmar os repasses parciais segregados por equipe sem duplicar o valor comercial. Em **Notificações**, marque avisos como lidos e confirme que as pendências reais continuam abertas até a ação real no módulo.

# Relatório Consolidado de Execução · V97 (R01–R08) + V97.1 (R09–R15)

- **Data:** 21–22/12/2026 BRT
- **Repositório:** `raphagui/nine-shows-v2`
- **Branch exclusiva:** `feature/e7-v96-ux-consolidation`
- **HEAD documental de referência:** `a33145410f3139caf4268c0320c758e233705166`
- **HEAD funcional ancestral (V96.1):** `acbd43a48420b171586cf16eda133ab5a40ebe0`
- **Ambiente de validação:** local sintético (`Node 24.22.3`, `Next.js 16.5.3`, `Prisma 7.10.1`, `MariaDB 12.3.4-MariaDB` em `127.0.0.1:33307`, base `nine_e7_synthetic`)
- **Situação:** **concluído no escopo técnico sintético e pronto para revisão independente pelo ChatGPT** antes de qualquer publicação no laboratório habitual V93 ou homologação humana experimental.

> [!IMPORTANT]
> **Limites estritamente preservados:** nenhum deploy foi executado; o laboratório Hostinger V93 (`ade45d97` / V88), a branch `main` (`9b99f04`), a versão 1.x (`raphagui/nine-music-shows`), os protótipos `docs/design/*.html` e as migrações `0001..0013` permaneceram 100% intocados. Nenhuma conta externa real, dado financeiro real ou ativação de piloto foi realizada; não houve avanço para E8 nem declaração de homologação humana.

---

## 1. Linha de commits (checkpoints incrementais)

| Checkpoint | Commit | Escopo entregue |
|---|---|---|
| Base documental | `a331454` | Documentação de entrada da missão (`E7_5_V97_UX_CONSOLIDATION_REVIEW.md` e `E7_5_V97_1_PRE_E8_COVERAGE.md`) |
| Checkpoint 1 | `c9c1444` | **R01–R05**: ACL estrita no picker de pessoas (`Pix`), bloqueio de data inválida no `DatePickerInput`, ajustes pós-entrega com retiradas e autoria real, remoção intencional de riders e `EMAIL_MOCK` restrito ao ADMIN Nine no servidor |
| Checkpoint 2 | `6877ddf` | **R06–R07**: auto-CEP offline + confirmação de conflito + limpeza de dependentes UF/país + chaves geográficas canônicas em Relatórios; clareza de Recebido × Custódia no Financeiro, contagem real/paginação `pendingResponsibility > 50` e fallback de rota no `ContextSwitcher` |
| Checkpoint 3 | `c2a5e6b` | **Migração aditiva `0014` + R09–R10**: `organization.create`/`update` (S39), provisionamento por link descartável hasheado (`INVITE`/`RESET`), `/definir-senha`, `/perfil`, revogação de sessões, troca da própria senha, último acesso, `/pessoas` com filtros e prévia somente leitura de acessos, `/historico` com filtros e links de origem |
| Checkpoint 4 | `041e6fb` | **R11–R12**: biblioteca transversal `/documentos` + `GET /api/foundation/documents` reutilizando `authorizeDocumentDownload` (zero `storageKey`); duplicidade cega de clientes (`409`) e solicitação cega de acesso + decisão ADMIN (`S66`/`S68`); overrides contextuais de contato/endereço no Show sem mutar `Venue` (`S71`/`S96`); identidade emissora por `Organization` em contratos/PDF com snapshot imutável v1 (`LA07`) |
| Checkpoint 5 | `5cb34f8` | **R13–R14 + R08**: central local de relatos (`LA04`) e comunicados escopados separados das pendências (`LA06`) em `/relatos` e `/notificacoes`; adaptador 100% offline/simulado do Google Agenda com deduplicação, retry e revogação (`LA09`/`S11`); expansão do dry-run `d08-prep-v2`; plano preparatório de piloto com grafia correta **Samir** (`E7_5_V97_1_PILOT_PLAN.md`) e `scripts/seed-pilot.ts` isolado |
| Checkpoint 6 | *(este commit)* | **R15**: integração de `v97-http.test.mjs` e `v97-browser.test.mjs` em `npm run test:web`, 5 ajustes de acabamento visual identificados por inspeção pixel a pixel das telas, script reprodutível `scripts/v97-visual-audit.mjs` (18 PNGs + Axe 0), matriz de cobertura unificada E5 (`E7_5_V97_1_COVERAGE_MATRIX.md`), este relatório e atualização de `CURRENT_STATE.md` / `INDEX.md` |

---

## 2. Síntese das entregas por requisito (R01–R15)

### Bloco V97 · Correções bloqueantes, altas e fechamento de UX (R01–R08)

- **R01 (Bloqueante · Segurança de Pix no seletor remoto):** `GET /api/foundation/picker?kind=person` passou a exigir permissão de escrita em Produção/Financeiro no contexto (`production.write` / `finance.write`) para expor dados de pagamento (`Pix`) e restringiu o retorno ao escopo autorizado; `COMMERCIAL` e `ARTIST` recebem somente dados básicos, nunca chaves Pix de terceiros.
- **R02 (Alto · Validação de data no `DatePickerInput`):** datas malformadas ou impossíveis (ex.: `31/02/2027`) entram em estado de erro explícito, bloqueiam `Enter` e o envio do formulário pai sem persistir silenciosamente o valor anterior e oferecem recuperação clara.
- **R03 (Alto · Ajustes pós-entrega da Produção):** `postDeliveryChanges` passou a contabilizar também retiradas (`production.entry.remove` / `voidedAt`), expor contagem de retirados e atribuir a última alteração ao autor efetivo (`updatedBy`/`actor`) em vez do entregador original.
- **R04 (Alto · Limpeza intencional de riders):** o usuário pode remover explicitamente rider técnico e/ou rider de camarim em Shows e no perfil de Artistas, distinguindo claramente ausência intencional de herança do padrão do artista.
- **R05 (Médio · `EMAIL_MOCK` no servidor):** consulta, sincronização e exibição do outbox simulado (`EMAIL_MOCK`) foram travadas server-side exclusivamente para `ADMIN Nine`, removendo qualquer menção ou controle para papéis operacionais.
- **R06 (Médio · Padronização geográfica e auto-CEP):** o `AddressFields` preenche automaticamente ao completar 8 dígitos (catálogo sintético offline), solicita confirmação antes de sobrescrever endereço preenchido, limpa cidade/UF dependentes ao trocar UF ou país e unifica chaves canônicas (`cidade|uf|país`) em Relatórios preservando homônimos de estados distintos e localidades internacionais.
- **R07 (Médio · Financeiro, paginação e `ContextSwitcher`):** a mesa e a listagem do Financeiro distinguem claramente `Recebido (atribuído ao Show)` de `Custódia na equipe` (após repasses enviados/recebidos); a fila `pendingResponsibility` expõe contagem exata e paginação quando ultrapassa 50 itens; o `ContextSwitcher` sonda a rota atual, tenta o módulo pai em rotas de detalhe e só recorre a `/inicio` com aviso claro quando o novo contexto não possui acesso.
- **R08 (Preparação de piloto e integrações custo zero):** publicado [reviews/E7_5_V97_1_PILOT_PLAN.md](E7_5_V97_1_PILOT_PLAN.md) com estrutura nominal alinhada à operação Nine (grafia correta **Samir**, papéis provisórios a confirmar, dados e credenciais 100% fictícios), pesquisa técnica de integrações a custo zero (CEP, Google Agenda, SMTP/e-mail e R2) e script opcional isolado `scripts/seed-pilot.ts` (exige flag explícita `--confirm-synthetic-pilot` e `E7_PILOT_PASSWORD`, sem ativação).

### Bloco V97.1 · Complementos pré-E8 e facilidades úteis de 1.x (R09–R15)

- **Migração aditiva `202612210014_v97_1_pre_e8_foundations`:** adiciona campos em `Organization` (identidade emissora e `issuerRevision`), `Account` (`lastLoginAt`, `lastSeenAt`, `lastLogoutAt`), `Show` (`contactNameOverride`, `contactPhoneOverride`, `addressOverride`), `ContractTemplate` (`organizationId`) e `ContractDraft`/`ContractVersion` (`issuerSnapshot`), além das novas tabelas `AccountActionToken`, `ClientAccessRequest`, `FeedbackReport`, `LocalAnnouncement` e `CalendarSyncQueueItem`. Portável em MariaDB 10.6–12.x (Linux e Windows), estritamente aditiva e sem alterar migrações `0001..0013`.
- **R09 (Contas, perfil, sessões e organizações · LA01/LA02/LA08/S39):** criação e edição de organizações participantes (`organization.create` / `organization.update`), provisionamento de contas por link descartável hasheado com SHA-256 (`INVITE`/`RESET`, validade limitada, uso único), tela pública `/definir-senha` sem enumeração, página `/perfil` (próprios vínculos, troca de senha com revogação de demais sessões, encerramento de sessões ativas e telemetria de último acesso).
- **R10 (Gestão de pessoas, acessos e histórico · LA03):** `/pessoas` com filtros por busca, equipe, papel, situação da conta e escopo artístico, além de prévia somente leitura das capacidades derivadas da política canônica em `/pessoas/:id`; `/historico` com filtros por texto, autor, entidade, equipe e intervalo de datas, links diretos para o registro de origem e rótulos em português natural sem expor segredos ou chaves Pix.
- **R11 (Biblioteca transversal de documentos · LA05):** rota `/documentos` e endpoint `GET /api/foundation/documents` com filtros por tipo, Show/artista e busca, reutilizando o mesmo guard canônico `authorizeDocumentDownload` do download autenticado, sem nunca vazar `storageKey` ou bytes sem autorização.
- **R12 (Cadastros sem fricção e identidade emissora · S66/S68/S71/S96/LA07):** prevenção de duplicidade cega de clientes (`409` sem revelar dono ou dados de outra carteira) combinada a solicitação cega de acesso à carteira + fila de aprovação/rejeição pelo ADMIN; overrides contextuais de contato e endereço por apresentação sem mutar o `Venue` compartilhado; identidade emissora por `Organization` refletida em minutas e PDFs contratuais com detecção de minuta desatualizada e snapshot imutável por versão emitida (`v1` preservada após alteração da organização).
- **R13 (Relatos locais e comunicados escopados · LA04/LA06):** modal de relato acessível no menu da conta (`feedback.create` com sanitização automática de `routePath` para `/:id`), painel administrativo `/relatos` com triagem de status, e publicação/retirada de comunicados locais escopados exibidos em seção claramente separada das pendências operacionais em `/notificacoes`.
- **R14 (Integração simulada Google Agenda e dry-run D08 · LA09/S11):** adaptador 100% offline em `src/server/calendar-sync.ts` acionado de forma não bloqueante nos eventos de Show (`confirm`/`postpone`/`cancel`), com deduplicação por chave idempotente, simulação de processamento, retry de falha simulada e revogação sem quebrar o fluxo comercial nem fazer chamadas externas; `scripts/d08-prep.mjs` evoluído para `d08-prep-v2` verificando SHA-256 de documentos, sinais validados, conciliação de livro em BigInt e contratos legados somente leitura.
- **R15 (Validação integral, acabamento visual e matriz E5):** integração dos testes `v97-http.test.mjs` e `v97-browser.test.mjs` em `npm run test:web`, auditoria visual automatizada + inspeção real das 18 telas (que revelou e permitiu corrigir 5 defeitos concretos de acabamento abaixo) e elaboração da matriz de delta E5 completa em [reviews/E7_5_V97_1_COVERAGE_MATRIX.md](E7_5_V97_1_COVERAGE_MATRIX.md).

### Ajustes de acabamento visual detectados na inspeção real das telas

1. **Hierarquia tipográfica nos KPIs do Financeiro (`app/styles.css`):** `.metric strong` e `.fin-metric strong` foram restringidos ao filho direto (`> strong`), impedindo que o destaque de `Custódia na equipe` dentro de `<small>` herdasse `24–28px`.
2. **Alinhamento dos cards de Organizações (`app/styles.css`):** `.sub-card.setting-row` passou a explicitar `display: flex; justify-content: space-between;`, corrigindo o esticamento horizontal do botão `Identidade emitente` em cartões com metadados extensos.
3. **Abas do Financeiro em `320px` (`app/styles.css`):** quebra limpa em `@media (max-width: 380px)` para `.fin-desk-single .fin-detail-tabs`, eliminando corte lateral da aba `Pagamentos` em telas ultra-estreitas.
4. **Espaçamento no alerta de conflito de CEP (`src/ui/address-fields.tsx`):** adicionado espaço explícito entre `Substituir endereço atual?` e o texto descritivo do CEP localizado.
5. **Rótulos naturais no Histórico (`src/ui/people-page.tsx`):** adicionados rótulos explícitos em português para `calendar.sync.simulate`, `calendar.sync.retry` e `calendar.sync.revoke`.

---

## 3. Bateria de verificação efetivamente executada

Todos os comandos abaixo foram executados localmente sobre o código final da branch `feature/e7-v96-ux-consolidation` com `Node v24.22.3` e `MariaDB 12.3.4-MariaDB` em `127.0.0.1:33307`:

| Verificação | Comando / Script | Resultado observado |
|---|---|---|
| DDL limpo + CHECKs | `scripts/verify-ddl.mjs` (banco vazio `nine_e7_synthetic`) | **PASS** · 14 migrações aplicadas, paridade DMMF/colunas/FKs confirmada, restrições `CHECK` confirmadas (`errno 4025`) |
| Upgrade real pré-0014 → 0014 | Ensaio isolado (`0001..0013` + registros pré-existentes → `0014`) | **PASS** · 100% dos registros preservados com defaults neutros e sem perda |
| Migração / status / diff | `npm run db:migrate`, `npm run db:status`, `npm run db:diff` | **PASS** · 14/14 aplicadas, `Database schema is up to date!`, `No difference detected.` |
| Seed idempotente (2x) | `npm run db:seed` executado 2 vezes consecutivas | **PASS** · idempotente, preserva correções e revogações |
| Lint | `npm run lint` | **PASS** · 0 erros, 0 avisos |
| Typecheck | `npm run typecheck` | **PASS** · 0 erros (`tsc --noEmit`) |
| Build produção | `npm run build` | **PASS** · Prisma Client `7.10.1` + Next.js `16.5.3` Turbopack |
| Testes unitários | `npm run test:unit` | **59 / 59 PASS** (57 da linha base + 2 novos de R03/R06 + D08 v2) |
| Testes HTTP (6 suítes) | `npm run test:web` (`http`, `e72-http`, `e73-http`, `e74-http`, `e75-http`, `v97-http`) | **53 / 53 PASS** (16 + 10 + 11 + 4 + 3 + 9) |
| Testes Browser + Axe (6 suítes) | `npm run test:web` (`browser`, `e72-browser`, `e73-browser`, `e74-browser`, `e75-browser`, `v97-browser`) | **20 / 20 PASS** (10 + 2 + 3 + 1 + 1 + 3), incluindo 1440/1024/390/320 e Axe WCAG 2.1 AA |
| Smoke pós-reinício | Embutido em `npm run test:web` | **PASS** · sessão opaca, cadastros, Produção, Financeiro e PDFs preservados após restart |
| **Total automatizado** | `test:unit` + `test:web` | **132 / 132 PASS + Smoke pós-reinício PASS** |
| Backup / restore / integridade | `scripts/backup-restore-check.mjs` | **PASS** · 55 tabelas, 2.455 linhas, 24 snapshots de fechamento, 45 docs privados, SHA-256 `6aa4bdecc3e4b4d4074d8689dc033c193e6fe1cd2f4b354d67be18a9939c8c71`, sondas negativas `missingDetected/truncatedDetected/originUntouched: true` |
| Dry-run D08 | `scripts/d08-prep.mjs` (`d08-prep-v2`) | **PASS** · idempotente, 0 escritas DB, 0 segredos, checksum `ce8064af4000ab4686caae2022a1d6a6bca272078bc8255f2c6f09e55086b995` (`documentsVerified: 2`, `signalsValidated: 1`, `ledgerReconciled: 1`, `legacyContractsReadOnly: 1`) |
| Auditoria visual + Axe | `node --env-file=.env.local scripts/v97-visual-audit.mjs` | **PASS** · 18 / 18 telas, **0 violações Axe graves**, **max overflow 0px** (`1440`, `1024`, `390`, `320`) |
| Auditoria de dependências | `npm audit --omit=dev` | **2 alertas `high` upstream** (ver nota de transparência abaixo) |

### Nota de transparência sobre `npm audit --omit=dev`

Durante a verificação final, `npm audit --omit=dev` reportou **2 alertas de severidade `high`** referentes ao pacote transitivo `mysql2 <=3.24.6` (`GHSA-f763-mv98-7rv9`), puxado exclusivamente pela árvore do CLI `prisma@7.10.1 -> mysql2@3.24.4` (confirmado via `npm ls mysql2`).

- O runtime do Nine Shows 2.0 usa exclusivamente `@prisma/adapter-mariadb` com o driver nativo `mariadb@3.5.4` e **não carrega nem executa `mysql2`** em nenhuma rota ou servidor de produção.
- Em conformidade com as restrições da missão (não alterar versões maiores/lockfile sem necessidade de correção do produto nem ocultar avisos), o achado fica registrado explicitamente para atualização futura assim que o pacote upstream `prisma` publicar versão compatível com `mysql2 >=3.24.7`.

---

## 4. Inventário de evidências visuais (`reviews/evidence/v97-1/`)

Todas as 18 capturas foram produzidas de forma 100% reprodutível por `scripts/v97-visual-audit.mjs` sobre base sintética limpa com dados financeiros e de produção preenchidos (Fee 10%, Comissão 10%, Equipe/Despesas com Pix, ajustes pós-entrega com inclusão e retirada, repasse evidenciando Custódia ≠ Recebido, Carreira 60/40, minuta PDF emitida, relato, comunicado e fila Google Agenda simulada) e inspecionadas visualmente uma a uma:

| # | Arquivo | Tela / Foco validado | Viewport | Overflow | Axe graves |
|---|---|---|---|---|---|
| 01 | `01-financeiro-preenchido-recebimentos-1440.png` | Financeiro preenchido · Recebimentos, repasses, Custódia × Recebido e banner pós-entrega R03 | 1440×900 | 0px | 0 |
| 02 | `02-financeiro-preenchido-pagamentos-1440.png` | Financeiro preenchido · Mesa `UX-01-A` (`FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`) | 1440×900 | 0px | 0 |
| 03 | `03-financeiro-preenchido-pagamentos-390.png` | Financeiro preenchido · Pagamentos responsivo mobile | 390×844 | 0px | 0 |
| 04 | `04-financeiro-lista-custodia-1440.png` | Financeiro listagem · KPIs Recebido × Custódia líquida | 1440×900 | 0px | 0 |
| 05 | `05-producao-preenchida-pos-entrega-1440.png` | Produção preenchida (`UX-02B-R2`) · Entrega + ajustes pós-entrega com retirada e autoria real (R03) | 1440×900 | 0px | 0 |
| 06 | `06-producao-preenchida-390.png` | Produção preenchida · Mobile | 390×844 | 0px | 0 |
| 07 | `07-artista-duplo-rider-carreira-1440.png` | Artista · Duplo rider independente (Técnico + Camarim) e Carreira `UX-01-A` | 1440×900 | 0px | 0 |
| 08 | `08-novo-show-calendario-madrugada-1440.png` | Novo Show · Calendário pt-BR, madrugada D+1 discreta (`01:30`) e limpeza intencional de rider | 1440×900 | 0px | 0 |
| 09 | `09-cliente-cep-auto-conflito-1440.png` | Novo Cliente · Auto-CEP com confirmação de conflito e painel cego `S66/S68` | 1440×900 | 0px | 0 |
| 10 | `10-perfil-acessos-google-offline-1440.png` | `/perfil` · Acessos, sessões ativas, senha própria e status Google Agenda offline | 1440×900 | 0px | 0 |
| 11 | `11-pessoas-filtros-previa-1440.png` | `/pessoas/:id` · Provisionamento, último acesso e prévia somente leitura de capacidades | 1440×900 | 0px | 0 |
| 12 | `12-historico-filtros-origem-1440.png` | `/historico` · Filtros avançados, links de origem e rótulos em português natural | 1440×900 | 0px | 0 |
| 13 | `13-documentos-biblioteca-1440.png` | `/documentos` · Biblioteca transversal autorizada (PDFs e comprovantes) | 1440×900 | 0px | 0 |
| 14 | `14-relatos-comunicados-agenda-1440.png` | `/relatos?tab=agenda` · Relatos, comunicados e fila simulada offline Google Agenda | 1440×1400 | 0px | 0 |
| 15 | `15-notificacoes-comunicados-1440.png` | `/notificacoes` · Comunicados locais separados das pendências derivadas + aviso `EMAIL_MOCK` (ADMIN) | 1440×1400 | 0px | 0 |
| 16 | `16-equipes-organizacoes-emissora-1440.png` | `/equipes` · Equipes, organizações participantes (`S39`) e identidade emitente (`LA07`) | 1440×900 | 0px | 0 |
| 17 | `17-mobile-390-gestao-perfil.png` | Mobile 390 · Menu `Gestão ▾` aberto com os 6 atalhos administrativos | 390×844 | 0px | 0 |
| 18 | `18-mobile-320-financeiro.png` | Mobile 320 · Financeiro ultra-estreito com abas íntegras e mesa legível | 320×740 | 0px | 0 |

Resumo estruturado também gravado em `reviews/evidence/v97-1/audit-summary.json`. Adicionalmente, o viewport `1024×768` do Financeiro foi verificado dentro do mesmo script (`0px` overflow) e nas suítes Playwright.

---

## 5. Documentos complementares e referências cruzadas

- **Matriz de cobertura unificada E5:** [reviews/E7_5_V97_1_COVERAGE_MATRIX.md](E7_5_V97_1_COVERAGE_MATRIX.md) — reconciliação item a item de PM, D01–D09, S01–S102, C01–C59 (com C48 explicitamente ausente), ADV-01–12, RF-01–04, ADV01–17, RP01–06, G01–08, H94-01–09, UX90-01–19, LA01–10 e R01–R15.
- **Plano de piloto e pesquisa de integrações custo zero:** [reviews/E7_5_V97_1_PILOT_PLAN.md](E7_5_V97_1_PILOT_PLAN.md) — estrutura nominal preparatória (grafia **Samir**), papéis a confirmar, roteiro por perfil, pesquisa de CEP / Google Agenda / SMTP / R2 a custo zero e critérios de entrada no piloto.
- **Reprodução da auditoria visual:** `scripts/v97-visual-audit.mjs`.
- **Seed preparatório isolado (não ativado):** `scripts/seed-pilot.ts`.

---

## 6. Limitações conhecidas e decisões abertas para avaliação humana

1. **Ambiente sintético apenas:** todas as provas foram executadas em ambiente local sintético. Esta entrega **não constitui homologação humana** e não autoriza publicação automática nem avanço para E8.
2. **Integrações externas pendentes de decisão:** catálogo de CEP/municípios permanece local/sintético; Google Agenda e `EMAIL_MOCK` operam estritamente offline/simulados; armazenamento privado segue local (R2/SMTP/Google/CEP reais dependem de aprovação de negócio e provisionamento dedicado na etapa apropriada).
3. **Confirmação nominal do piloto:** papéis exatos dos operadores do piloto (ex.: **Samir**, Bruno e demais integrantes) e a decisão de quando publicar a candidata no laboratório habitual V93 dependem de revisão independente do ChatGPT e autorização expressa.
4. **Cobertura jurídica e de capacidade em produção:** revisão jurídica das cláusulas contratuais, segurança de infraestrutura real, carga em produção e migração real da base 1.x permanecem fora deste recorte (E8 / pós-piloto).
5. **Dependência transitiva `mysql2` no CLI do Prisma:** monitorar atualização do `prisma` para zerar os 2 alertas `high` em `npm audit --omit=dev` (sem impacto no runtime atual baseado em `mariadb@3.5.4`).

# V97.1 + Delta V98 · Matriz Única de Cobertura e Delta sobre a E5 Congelada (Nine Shows 2.0)

**Data:** 22/12/2026 BRT · **Branch:** `feature/e7-v96-ux-consolidation` · **Base documental de referência:** `a33145410f3139caf4268c0320c758e233705166` (V97.1) e `b3e3618e2f8ccbda4608c6e1072e9eba84aff541` (revisão independente V98) · **HEAD funcional V98:** `dbc45e3822091c9ac8a72a7b03c5db4108e840d3` · **Oráculo de origem:** matriz E5 congelada (`a0988a7476b79258f860e2dbfc9d9d91e385c158`), reconciliada com decisões posteriores vigentes (`D06.5`, `D05.5`, `V54`, `V55`, `G08`, `V81`, `H94-01–09`, `UX90-01–19` originais da fonte Gemini/ChatGPT, `LA01–LA10`, `V97 R01–R08`, `V97.1 R09–R15` e **`V98 R01–R06`**).

> [!IMPORTANT]
> **Separação obrigatória entre verificação técnica local e homologação humana:**
> Toda evidência de teste citada nesta matriz refere-se exclusivamente a execução em **ambiente local sintético** (`MariaDB 12.3.4` + `Node 24.22.3` + `Next.js 16.5.3` + Playwright/Axe). **Nenhum item é declarado homologado pelo operador, implantado na Hostinger ou promovido a E8.**

---

## 1. Legenda de Estados de Cobertura

| Estado | Significado objetivo |
|---|---|
| **`testado`** | Implementado no Nine Shows 2.0 **e** verificado por teste automatizado efetivamente executado nesta entrega (unitário, HTTP, Playwright/Axe, DDL ou auditoria reproduzível). |
| **`implementado`** | Implementado no código 2.0 e acessível na UI/API, porém sem teste isolado exclusivo para cada subdetalhe específico ou dependente de inspeção humana/piloto. |
| **`parcial`** | Núcleo implementado e testado em ambiente local sintético, mas com lacuna explícita conhecida (ex.: integração externa real futura, decisão de negócio aberta ou dependência de validação humana em piloto). |
| **`ausente`** | Não implementado na 2.0 (ex.: migração real 1.x→2.0 em E8 ou `C48` inexistente na fundação documental). |
| **`rejeitado`** | Expressamente rejeitado/retificado por decisão humana posterior (ex.: `S03` base bruta, `S47`/`C47` rateio inter-Show, `R5.1` excesso de escolhas) — **preservado como não-implementação intencional**. |
| **`pendente de decisão`** | Requer deliberação explícita de negócio/operador antes de virar regra fechada ou integração real (ex.: `M14`/`M30`, `RF-04`, `ADV17` política definitiva de devolução/multa, jurídico de contratos, CEP/Google/SMTP/R2 reais, PDF gerencial opcional, ativação piloto R08, corte E8). |

---

## 2. Reconciliação Fiel: Apontamentos Humanos (`H94-01–09`), Gemini Originais (`UX90-01–19`), Legado (`LA01–LA10`) e Missão (`R01–R15`)

### 2.1 Apontamentos Humanos (`H94-01` a `H94-09`)

| ID | Requisito original (`E7_5_V94_HUMAN_UX_FEEDBACK.md`) | Destino no código 2.0 | Evidência de teste / visual | Estado |
|---|---|---|---|---|
| **H94-01** | Artistas padrão `UX-01-A` + edição de Regra de participação de carreira (soma 100%, vigência) | `src/ui/people-page.tsx`, `src/ui/career-rule-panel.tsx`, `src/server/finance.ts` | `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs`, `reviews/evidence/v97-1/07-artista-duplo-rider-carreira-1440.png` | **testado** (aguarda aceite humano) |
| **H94-02** | Dois riders independentes: **Técnico (`Anexo A`)** e **Camarim (`Anexo B`)** com herança, override e limpeza explícita (`R04`) | Migration `0013`, `src/server/commercial.ts`, `src/server/contracts.ts`, `src/server/contract-pdf.ts`, `src/ui/deal-detail.tsx`, `src/ui/new-show-form.tsx` | `tests/contracts.test.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R04`), `07-artista-duplo-rider-carreira-1440.png` | **testado** |
| **H94-03** | Calendário visual pt-BR moderno sem `<input type="date">` e com bloqueio de data inválida (`R02`) | `src/ui/date-picker.tsx`, `src/ui/new-show-form.tsx`, `src/ui/deal-detail.tsx`, `src/ui/finance-detail.tsx`, `src/ui/documents-filter-bar.tsx`, `src/ui/audit-filters.tsx` | `tests/v97-browser.test.mjs` (`R02`), `08-novo-show-calendario-madrugada-1440.png` | **testado** |
| **H94-04** | Aviso discreto opt-in de madrugada D+1 (`00:00..06:59`) sem auto-marcar | `src/ui/new-show-form.tsx`, `src/ui/deal-detail.tsx`, `src/domain/commercial.ts` | `tests/commercial.test.ts`, `08-novo-show-calendario-madrugada-1440.png` | **testado** |
| **H94-05** | Mesa Financeira `UX-01-A` (prioridade máxima): `FEE E COMISSÃO → EQUIPE E DESPESAS → DIVISÃO DA CARREIRA`, Pix, `%` inline, recebimento × custódia claros (`R07`) | `src/ui/finance-detail.tsx`, `src/ui/finance-list.tsx`, `src/server/finance.ts` | `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs`, `tests/v97-http.test.mjs` (`R07`), `01/02/03/04/18*.png` | **testado** (aguarda aceite humano) |
| **H94-06** | Produção `UX-02B-R2` compacta com entrega e ajuste pós-entrega incluindo remoções (`R03`) | `src/ui/production-detail.tsx`, `src/server/production.ts`, `src/domain/production.ts` | `tests/production.test.ts`, `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs`, `tests/v97-http.test.mjs` (`R03`), `05/06*.png` | **testado** (aguarda aceite humano) |
| **H94-07** | Busca digitável de destinatário (600+ pessoas) com ACL estrita sem vazamento de Pix (`R01`) | `src/ui/person-search-picker.tsx`, `src/server/production.ts` (`searchAuthorizedPeople`), `app/api/foundation/[[...path]]/route.ts` | `tests/v97-http.test.mjs` (`R01`), `tests/e72-http.test.mjs`, `05-producao-preenchida-pos-entrega-1440.png` | **testado** |
| **H94-08** | Endereços assistidos (Brasil/27 UFs/municípios/auto-CEP offline com confirmação de conflito + limpeza de dependentes + exterior + Relatórios homônimos) (`R06`) | `src/domain/geo.ts`, `src/ui/address-fields.tsx`, `src/domain/reports.ts`, `src/server/reports.ts` | `tests/reports.test.ts`, `tests/v97-browser.test.mjs` (`R06`), `09-cliente-cep-auto-conflito-1440.png` | **parcial** (offline testado; base postal nacional externa é **pendente de decisão**) |
| **H94-09** | Menu superior ADMIN agrupado em `Gestão ▾` + troca direta de contexto `Trocar ▾` com fallback seguro (`R07`) | `src/ui/shell.tsx`, `src/ui/nav-menus.tsx` | `tests/v97-browser.test.mjs` (`R07`), `17-mobile-390-gestao-perfil.png` | **testado** |

### 2.2 Reconciliação Fiel dos 19 Achados Originais Gemini (`UX90-01` a `UX90-19` — Fonte: `E7_5_V96_GEMINI_REVIEW.md`)

> [!NOTE]
> A tabela abaixo corrige explicitamente o deslocamento de IDs observado pelo ChatGPT na V96.1 (`UX90-04/06/09/14/15/17/19`), restabelecendo **1-para-1** o enunciado original da triagem em `reviews/E7_5_V96_GEMINI_REVIEW.md`.

| ID | Enunciado ORIGINAL (`E7_5_V96_GEMINI_REVIEW.md`) | Destino real no código 2.0 | Prova / Evidência | Estado |
|---|---|---|---|---|
| **UX90-01** | Responsabilidade pendente após confirmação (`UNASSIGNED` ≠ `NONE`), padrão por artista + fila acionável paginada (`>50`) para ADMIN/gestor sem incumbir vendedor | `src/server/responsibilities.ts`, `src/server/finance.ts`, `src/server/production.ts`, `src/ui/finance-list.tsx` | `tests/e75-http.test.mjs`, `tests/v97-http.test.mjs` (`R07` fila >50 com total exato e paginação) | **testado** |
| **UX90-02** | Papel `PRODUCER`/`FINANCE` ativo sem artistas vinculados (`[]`): não ampliar ACL; orientar configuração em Pessoas/Vínculos e resolução de pendentes | `src/domain/policy.ts`, `src/ui/people-page.tsx`, `src/server/accounts.ts` (`computeAccessPreview`), `src/ui/finance-list.tsx` | `tests/e75-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R10`), `11-pessoas-filtros-previa-1440.png` | **testado** |
| **UX90-03** | Incoerência semântica entre recebido atribuído do cliente e saldo sob custódia após repasse (evitar leitura enganosa de "Recebido negativo") | `src/server/finance.ts`, `src/ui/finance-detail.tsx`, `src/ui/finance-list.tsx` | `tests/e73-http.test.mjs`, `tests/e75-http.test.mjs`, `01/04*.png` (com repasse real `R$ 1.500` evidenciando Custódia ≠ Recebido) | **testado** |
| **UX90-04** | *(Original corrigido)* Escopo de artistas do vendedor (ex.: Renato só tem Sol autorizado): **não ampliar acesso**, explicar artistas disponíveis, manter coerência de filtros e histórico próprio em Relatórios | `src/domain/policy.ts`, `src/server/commercial.ts`, `src/server/reports.ts`, `src/ui/new-show-form.tsx` | `tests/e71/http.test.mjs`, `tests/e74-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R10`) | **testado** |
| **UX90-05** | Autonomia de ajuste pós-entrega na Produção (inclusão, edição e remoção auditadas com trilha, autoria real e alerta financeiro, sem sobrescrever v1) | `src/server/production.ts`, `src/domain/production.ts`, `src/server/finance.ts`, `src/server/notifications.ts` | `tests/production.test.ts`, `tests/v97-http.test.mjs` (`R03`), `05-producao-preenchida-pos-entrega-1440.png` | **testado** |
| **UX90-06** | *(Original corrigido)* Visibilidade de pré-produção externa legítima ao gestor autorizado: corrigir filtros/status/subtítulos verdadeiros sem impor bloqueio universal | `src/server/production.ts`, `src/ui/production-list.tsx`, `src/ui/production-detail.tsx` | `tests/e72-http.test.mjs`, `tests/e72-browser.test.mjs` | **testado** |
| **UX90-07** | Contagens com unidades/recortes distintos (notificações, acordos, apresentações, mês vs todos na Agenda Lista): rotular unidade/recorte explicitamente | `src/ui/agenda-workspace.tsx`, `src/ui/home.tsx`, `src/ui/commercial-list.tsx`, `src/ui/notifications-page.tsx` | `tests/browser.test.mjs`, `tests/e75-browser.test.mjs` | **testado** |
| **UX90-08** | Preservar busca, filtros, página, contexto e rascunho na ida/volta | `src/ui/commercial-list.tsx`, `src/ui/finance-list.tsx`, `src/ui/agenda-workspace.tsx`, `src/ui/draft-link.tsx` | `tests/browser.test.mjs` | **testado** |
| **UX90-09** | *(Original corrigido)* H94-03/04/08: local/UF somente se conhecido, calendário pt-BR aprovado com bloqueio de inválido (`R02`), D+1 explícito sem auto-marcar | `src/ui/date-picker.tsx`, `src/ui/address-fields.tsx`, `src/ui/new-show-form.tsx` | `tests/v97-browser.test.mjs` (`R02`, `R06`), `08/09*.png` | **testado** |
| **UX90-10** | Retirar jargões técnicos (`Mxx`, enums crus) da operação comum; restringir `EMAIL_MOCK` ao ADMIN Nine **também no servidor** (`R05`) | `src/server/notifications.ts`, `src/ui/notification-actions.tsx`, `src/ui/reports-workspace.tsx`, `src/ui/people-page.tsx` | `tests/v97-http.test.mjs` (`R05`), `12/15*.png` | **testado** |
| **UX90-11** | Contexto visível, troca direta mantendo rota autorizada ou fallback contextual explicado (`?contexto=ajustado`) em detalhe (`R07`) + `Gestão ▾` (`H94-09`) | `src/ui/nav-menus.tsx`, `src/ui/shell.tsx`, `app/[section]/[[...record]]/page.tsx` | `tests/v97-browser.test.mjs` (`R07`), `17-mobile-390-gestao-perfil.png` | **testado** |
| **UX90-12** | Documentos e demonstrativos próprios do Artista descobríveis com estado vazio claro + biblioteca transversal autorizada (`R11`) sem expor contratos/Pix alheios | `src/ui/home.tsx`, `src/server/documents.ts`, `src/ui/documents-page.tsx` | `tests/e73-browser.test.mjs`, `tests/v97-http.test.mjs` (`R11`), `13-documentos-biblioteca-1440.png` | **testado** |
| **UX90-13** | Orientação clara para usuário sem vínculo; diferenciar preparação de vínculo da ativação de conta; conta inativa retorna `401` e não reativa via reset (`R09`) | `src/ui/home.tsx`, `src/server/auth.ts`, `src/server/accounts.ts`, `src/ui/people-page.tsx` | `tests/e75-http.test.mjs`, `tests/v97-http.test.mjs` (`R09`), `10/11*.png` | **testado** |
| **UX90-14** | *(Original corrigido)* D07 em Relatórios: facilitar descoberta de ticket e "Minhas comissões" contextualmente sem poluir ficha nem expor dados alheios | `src/ui/home.tsx` (atalho `Minhas comissões`), `src/ui/reports-workspace.tsx`, `src/server/reports.ts` | `tests/e74-http.test.mjs`, `tests/e74-browser.test.mjs` | **testado** |
| **UX90-15** | *(Original corrigido)* Grid responsivo equilibrado no Início/telas sem identificação repetida nem KPIs supérfluos | `src/ui/home.tsx`, `app/globals.css` | `tests/e75-browser.test.mjs`, `tests/v97-browser.test.mjs` | **testado** |
| **UX90-16** | Parcela distinta com número, vencimento, valor e urgência sem duplicação | `src/ui/deal-detail.tsx`, `src/ui/notifications-page.tsx`, `src/server/notifications.ts` | `tests/e75-http.test.mjs`, `tests/e75-browser.test.mjs`, `15-notificacoes-comunicados-1440.png` | **testado** |
| **UX90-17** | *(Original corrigido)* Espaçamento de filtros/labels e consistência visual entre telas | `app/globals.css`, `src/ui/documents-filter-bar.tsx`, `src/ui/audit-filters.tsx`, `src/ui/people-page.tsx` | `tests/v97-browser.test.mjs`, `11/12/13/14*.png` | **testado** |
| **UX90-18** | Mês legível, truncamento acessível, pluralização pt-BR, botões compactos, menu e responsividade 1440/1024/390/320 | `src/ui/reports-workspace.tsx`, `src/ui/nav-menus.tsx`, `app/globals.css` | `tests/v97-browser.test.mjs`, `scripts/v97-visual-audit.mjs` (`03/06/17/18*.png`) | **testado** |
| **UX90-19** | *(Original corrigido)* Artistas e Pessoas: distinguir equipe gestora, comercialização e responsabilidades por ação com texto por papel; mínimo/riders só onde autorizado | `src/ui/people-page.tsx`, `src/server/accounts.ts`, `src/server/catalog.ts`, `src/ui/career-rule-panel.tsx` | `tests/v97-http.test.mjs` (`R10`), `07/11/16*.png` | **testado** |

### 2.3 Lista Histórica Legada Seletiva (`LA01`–`LA10`) e Missão Integrada (`V97 R01`–`R08` + `V97.1 R09`–`R15`)

| ID | Tema | Implementação 2.0 | Evidência / Teste | Estado |
|---|---|---|---|---|
| **LA01 / R09-R10** | Status real da conta, `lastLoginAt`, `lastSeenAt`, `lastLogoutAt`, distinção "Nunca acessou" vs histórico pré-0014, filtros em `/pessoas` | Migration `0014`, `src/server/auth.ts`, `src/server/catalog.ts`, `src/ui/people-page.tsx`, `src/ui/profile-page.tsx` | `tests/v97-http.test.mjs` (`R09/R10`), `10/11*.png` | **testado** |
| **LA02 / R10** | Prévia somente leitura de acessos efetivos por pessoa (policy canônica, sem impersonar, sem vazar Pix/carteira) | `src/server/accounts.ts` (`computeAccessPreview`), `src/ui/people-page.tsx`, `src/ui/profile-page.tsx` | `tests/v97-http.test.mjs` (`R09/R10`), `10/11*.png` | **testado** |
| **LA03 / R10** | `/historico` com filtros (ator, período, tipo, equipe, busca), rótulos legíveis pt-BR e links autorizados para origem (zero segredos) | `src/server/catalog.ts` (`audit`), `src/ui/audit-filters.tsx`, `src/ui/people-page.tsx` | `tests/v97-http.test.mjs` (`R10`), `12-historico-filtros-origem-1440.png` | **testado** |
| **LA04 / R13** | Relatos locais ("Relatar problema / sugestão"), rota saneada (`/:id`, sem query), fila ADMIN (`/relatos`), acompanhamento próprio em `/perfil` | Migration `0014` (`FeedbackReport`), `src/server/local-ops.ts`, `src/ui/feedback-dialog.tsx`, `src/ui/ops-center-panel.tsx` | `tests/v97-http.test.mjs` (`R13`), `10/14*.png` | **testado** |
| **LA05 / R11 / V98 R03** | Biblioteca transversal `/documentos` + `GET /api/foundation/documents` reutilizando `evaluateDocumentAuthorization` canônico sem teto `take: 500`, sem corte de pacotes (`take: 3`/`shows[0]`), sem N+1 e zero `storageKey` | `src/server/commercial.ts`, `src/server/documents.ts`, `app/api/foundation/documents/route.ts`, `src/ui/documents-page.tsx`, `src/ui/documents-filter-bar.tsx` | `tests/v97-http.test.mjs` (`R11`), `tests/v98-http.test.mjs` (`V98 R03` 505 docs externos + pacote 4 shows + contagem de queries), `13-documentos-biblioteca-1440.png` | **testado** |
| **LA06 / R13** | Comunicados internos locais direcionados por equipe/perfil, publicação/retirada auditadas (somente ADMIN), exibição separada em `/notificacoes` | Migration `0014` (`Announcement`), `src/server/local-ops.ts`, `src/ui/ops-center-panel.tsx`, `src/ui/notifications-page.tsx` | `tests/v97-http.test.mjs` (`R13`), `14/15*.png` | **testado** |
| **LA07 / R09-R12 / V98 R01** | Gestão de organizações participantes (`organization.create`/`update`), identidade Nine estável (`Organization.systemKey = 'NINE'`) independente do nome editável, emissor configurável em contratos/PDF, snapshots v1 imutáveis e seletor de organização em `/modelos-contrato` | Migrations `0014`+`0015`, `src/server/accounts.ts`, `src/server/contracts.ts`, `src/server/contract-pdf.ts`, `src/ui/organization-admin-panel.tsx`, `src/ui/contract-templates-workspace.tsx` | `tests/v97-http.test.mjs` (`R09`, `R12`), `tests/production.test.ts` (`V98 R01`), `tests/v98-http.test.mjs` (`V98 R01` rename + externa `"Nine"` + dois livros centavos), `16-equipes-organizacoes-emissora-1440.png` | **testado** (revisão jurídica contratual é **pendente de decisão**) |
| **LA08 / R09 / V98 R02** | Ciclo explícito de contas (`PENDING_INVITE`/`ACTIVE`/`DISABLED`), convite/reset descartável SHA-256 (`/definir-senha`) com pré-validação antes de `scrypt`, teto global + por prefixo, guarda concorrente atômica, revogação de links em `changeOwnPassword` e bloqueio de reset para conta `DISABLED` (inclusive legadas) | Migrations `0014`+`0015`, `src/server/accounts.ts`, `src/server/auth.ts`, `app/definir-senha/page.tsx`, `src/ui/account-admin-panel.tsx`, `src/ui/profile-page.tsx` | `tests/v97-http.test.mjs` (`R09`), `tests/v98-http.test.mjs` (`V98 R02` bloqueio legado, revogação, corrida disable/consume, rate limit global), `v98-probes.mjs` (`PROBE 1A`), `10/11*.png` | **testado** (entrega real via SMTP é **pendente de decisão**) |
| **LA09 / R14 / V98 R05** | Projeção e fila local simulada Google Agenda (`CalendarSyncItem`) com `sourceRevision`/`supersededAt`, `A→B→A` sem regressão, `CANCEL`/retry sem ressurreição, payload mínimo, não bloqueante e rótulo `"Não conectada · simulação local"` | Migrations `0014`+`0015`, `src/server/calendar-sync.ts`, `src/server/commercial.ts`, `src/ui/ops-center-panel.tsx`, `src/ui/profile-page.tsx` | `tests/v97-http.test.mjs` (`R14`), `tests/v98-http.test.mjs` (`V98 R05` `A→B→A`, `CANCEL`/retry e payload mínimo), `10/14*.png` | **parcial** (simulação offline testada; OAuth/API Google real é **pendente de decisão**) |
| **LA10 / R07-R10** | Diagnóstico operacional contextual nos módulos (pendentes >50 com total exato e paginação real, vínculos sem artistas em Pessoas, links diretos) sem centro paralelo 1.x | `src/server/finance.ts`, `src/server/production.ts`, `src/ui/finance-list.tsx`, `src/ui/people-page.tsx` | `tests/v97-http.test.mjs` (`R07`, `R10`) | **testado** |
| **V97 R01** | Remoção do fallback genérico de `picker?kind=person`; isolamento estrito por `showId`/`artistId` e negação de Pix indevido | `src/server/production.ts`, `app/api/foundation/[[...path]]/route.ts` | `tests/v97-http.test.mjs` (`R01` 9 perfis + IDs conflitantes) | **testado** |
| **V97 R02** | `DatePickerInput` bloqueia submit e Enter com data inválida sem gravar valor anterior silenciosamente; eliminação de `<input type="date">` residual | `src/ui/date-picker.tsx`, `src/ui/new-show-form.tsx`, `src/ui/deal-detail.tsx`, `src/ui/finance-detail.tsx` | `tests/v97-browser.test.mjs` (`R02`) | **testado** |
| **V97 R03** | Alterações pós-entrega na Produção incluindo remoções contabilizadas com autoria real em Produção, Financeiro e Notificações | `src/domain/production.ts`, `src/server/production.ts`, `src/server/finance.ts`, `src/server/notifications.ts` | `tests/production.test.ts`, `tests/v97-http.test.mjs` (`R03`), `05*.png` | **testado** |
| **V97 R04** | Limpeza intencional de rider técnico e/ou camarim sem re-herdar padrão automaticamente, com reflexo em Contratos/PDF | `src/server/commercial.ts`, `src/domain/input.ts`, `src/ui/deal-detail.tsx`, `src/ui/new-show-form.tsx` | `tests/v97-http.test.mjs` (`R04`) | **testado** |
| **V97 R05** | `notification.syncMock` e `notification.retryMock` restritos a ADMIN Nine + `E7_SYNTHETIC=yes` também no servidor | `src/server/notifications.ts`, `src/ui/notification-actions.tsx` | `tests/v97-http.test.mjs` (`R05`), `tests/e75-http.test.mjs` | **testado** |
| **V97 R06** | Auto-CEP offline com confirmação de conflito, limpeza de dependentes UF/país e identidade canônica de cidade em Relatórios | `src/domain/geo.ts`, `src/ui/address-fields.tsx`, `src/domain/reports.ts`, `src/server/reports.ts` | `tests/reports.test.ts`, `tests/v97-browser.test.mjs` (`R06`), `09*.png` | **parcial** (base postal nacional externa é **pendente de decisão**) |
| **V97 R07** | Clareza de Recebido × Custódia no detalhe financeiro, fila >50 paginada, fallback de `ContextSwitcher` em detalhe e auditoria visual preenchida | `src/ui/finance-detail.tsx`, `src/ui/finance-list.tsx`, `src/ui/nav-menus.tsx`, `scripts/v97-visual-audit.mjs` | `tests/v97-http.test.mjs` (`R07`), `tests/v97-browser.test.mjs` (`R07`), `reviews/evidence/v97-1/*` | **testado** |
| **V97 R08 / V98 R06** | Plano preparatório de piloto com **Samir** (grafia correta com `i`), reconciliação `PRODUCT_MASTER-CONTEXTO` vs `HO05` + `scripts/seed-pilot.ts` com reutilização da Nine canônica, credenciais/convites individuais fora do repo e datas móveis | `reviews/E7_5_V97_1_PILOT_PLAN.md`, `scripts/seed-pilot.ts` | `v98-probes.mjs` (`PROBE 2` 2x idempotente em DB descartável, zero stdout leak, 2 ADMINs + 12 convites) + `typecheck`/`lint` (não ativado no laboratório) | **testado em DB descartável** (ativação e confirmação humana de nomes/papéis são **pendentes de decisão**) |
| **V97.1 R12 / V98 R04** | Duplicidade cega de cliente na mesma equipe (`S66`/`S68`) + solicitação/aprovação ADMIN com revalidação ao vivo de permissões, invalidação automática na revogação, guarda cross-team `403`, corrida `[200, 409]` e paginação real `>50`, override local de Show (`S71`/`S96`) e emissor `LA07` | Migrations `0014`+`0015`, `src/server/client-access.ts`, `src/server/commands.ts`, `src/server/commercial.ts`, `src/server/production.ts`, `src/ui/client-access-panel.tsx`, `src/ui/deal-detail.tsx` | `tests/v97-http.test.mjs` (`R12`), `tests/v98-http.test.mjs` (`V98 R04` revalidação, invalidação, `403` cross-team, corrida `[200, 409]`, 55 registros paginados) | **testado** |
| **V97.1 R15 / V98 R06** | Portão de cobertura, matriz única de delta E5, bateria integral (`138` testes + smoke), DDL/upgrade `0001..0015`, `npm audit` = `0`, backup/restore, D08 ampliado, auditoria visual reproduzível e relatórios consolidados V97.1 + V98 | `reviews/E7_5_V97_1_COVERAGE_MATRIX.md`, `reviews/E7_5_V97_1_EXECUTION_REPORT.md`, `reviews/E7_5_V98_EXECUTION_REPORT.md`, `scripts/test-web.mjs`, `scripts/v97-visual-audit.mjs` | Bateria integral 138/138 + smoke + probes `0014→0015` + piloto descartável executados em 22/12/2026 | **testado** (revisão ChatGPT e homologação humana pendentes) |

### 2.4 Delta Focal V98 (`R01`–`R06` — Parecer ChatGPT `b3e3618`)

| ID | Critério da revisão V98 (`E7_5_V98_INDEPENDENT_REVIEW.md`) | Evidência técnica concreta (ambiente sintético local) | Estado |
|---|---|---|---|
| **V98 R01** | Identidade institucional Nine estável (`systemKey = 'NINE'`) independente de nome editável; bloqueio de usurpação por externa `"Nine"`; migração aborta em ambiguidade | `c77232e`; `tests/production.test.ts` (`V98 R01`); `tests/v98-http.test.mjs` (`V98 R01`); `v98-probes.mjs` (`PROBE 1A`/`1B`); `16-equipes-organizacoes-emissora-1440.png` | **testado** |
| **V98 R02** | Ciclo explícito `PENDING_INVITE`/`ACTIVE`/`DISABLED`; conta inativa legada bloqueada para `INVITE`/`RESET`; revogação na troca de senha; pré-validação antes de `scrypt`; teto global + por prefixo; corrida atômica | `f03bb53`; `tests/v98-http.test.mjs` (`V98 R02`); `v98-probes.mjs` (`PROBE 1A`) | **testado** |
| **V98 R03** | Biblioteca `/documentos` sem `take: 500` pré-ACL, sem corte de pacotes (`take: 3`/`shows[0]`), sem N+1, equivalência exata com `authorizeDocumentDownload`, zero `storageKey` | `5ad8065`; `tests/v98-http.test.mjs` (`V98 R03` 505 docs externos + pacote 4 shows + `dbQueries` controlado); `13-documentos-biblioteca-1440.png` | **testado** |
| **V98 R04** | Revalidação ao vivo na aprovação de `ClientAccessRequest`, invalidação automática em desativação/revogação `SELLER`, guarda cross-team `403`, atomicidade `[200, 409]`, CHECK `INVALIDATED` na `0015` e paginação real `>50` | `50f422d` + `dbc45e3`; `tests/v98-http.test.mjs` (`V98 R04`); `scripts/verify-ddl.mjs` | **testado** |
| **V98 R05** | Fila offline Google Agenda com `sourceRevision`/`supersededAt`, `A→B→A` sem regressão, `CANCEL`/retry sem ressurreição, CHECK `SUPERSEDED` na `0015`, payload mínimo + `mysql2@3.25.0` (`0` vulnerabilidades) | `91cbe6d` + `dbc45e3`; `tests/v98-http.test.mjs` (`V98 R05`); `npm ls mysql2`; `npm audit --omit=dev` e `npm audit` = `0` | **parcial** (fila local e segurança `mysql2` **testados**; OAuth Google real é **pendente de decisão**) |
| **V98 R06** | `scripts/seed-pilot.ts` reutilizando Nine canônica, sem senha compartilhada, credenciais/convites só fora do repo, datas móveis, 2x idempotente em DB descartável, reconciliação `PRODUCT_MASTER` vs `HO05`, regressão integral `138/138` + smoke + backup/restore + D08 + relatórios | `dbc45e3`; `v98-probes.mjs` (`PROBE 2`); `npm run test:unit` (60/60); `npm run test:web` (58 HTTP + 20 Playwright/Axe + smoke); `backup-restore-check.mjs`; `d08-prep.mjs`; `v97-visual-audit.mjs` (18/18, Axe 0) | **testado em sintético** (ativação piloto, V93 e homologação humana são **pendentes de decisão**) |

---

## 3. Cobertura Estrutural: `PRODUCT_MASTER` (§0–§9 + Agenda) e `DECISIONS` (`D01`–`D09`)

| ID | Tema | Implementação 2.0 | Evidência / Teste | Estado |
|---|---|---|---|---|
| **PM-§0/§1** | Propósito, tese e separação estrita da 1.x | Arquitetura isolada, `src/server/synthetic-db.mjs` | Zero alteração em `nine-music-shows` | **testado** |
| **PM-§2** | Domínios separados (Comercial, Produção, Financeiro, Artistas, Equipes, Relatórios) | `src/domain/*`, `src/server/*`, `src/ui/*` | `test:unit` + `test:web` | **testado** |
| **PM-§3** | Comercial (negociação, pacote, parcelas, confirmação, cancelamento, origem externa acompanhada) | `src/domain/commercial.ts`, `src/server/commercial.ts`, `src/ui/deal-detail.tsx`, `src/ui/new-show-form.tsx` | `tests/commercial.test.ts`, `tests/http.test.mjs`, `tests/browser.test.mjs`, `tests/v97-*.test.mjs` | **testado** |
| **PM-§4** | Produção (equipe, despesas, comprovante opcional, entrega, pós-entrega, isolamento `nineCost`) | `src/domain/production.ts`, `src/server/production.ts`, `src/ui/production-detail.tsx` | `tests/production.test.ts`, `tests/e72-*.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R03`) | **testado** |
| **PM-§5** | Financeiro (entradas, titularidade, livros independentes, Fee/comissão, carreira, taxa externa, fechamento/PDF) | `src/domain/finance.ts`, `src/server/finance.ts`, `src/ui/finance-detail.tsx` | `tests/finance.test.ts`, `tests/e73-*.test.mjs`, `tests/v97-http.test.mjs` (`R07`) | **parcial** (política definitiva `RF-04` e devolução/multa `ADV17` são **pendentes de decisão**) |
| **PM-§6** | Relatórios gerenciais e operacionais (D07 + UX-04 R3 + CSV seguro) | `src/domain/reports.ts`, `src/server/reports.ts`, `src/ui/reports-workspace.tsx` | `tests/reports.test.ts`, `tests/e74-*.test.mjs` | **parcial** (`M14`/`M30` propostas e PDF gerencial opcional **pendentes de decisão**) |
| **PM-§7** | Experiência, shell, mobile 320/390, acessibilidade WCAG 2.1 AA, notificações | `src/ui/shell.tsx`, `app/globals.css`, `src/ui/notifications-page.tsx` | `tests/*browser.test.mjs`, `scripts/v97-visual-audit.mjs` (Axe 0 graves, 0px overflow) | **testado** |
| **PM-§8/§9** | Infraestrutura, segurança server-side, integrações externas e transição | Auth opaca, RBAC server-side, storage privado + backups locais; integrações externas offline/simuladas | `tests/http.test.mjs`, `scripts/backup-restore-check.mjs`, `scripts/d08-prep.mjs` | **parcial** (segurança base/storage **testados**; integrações reais e cutover E8 **pendentes de decisão**) |
| **PM-Agenda** | Agenda compartilhada, radar não bloqueante, madrugada D+1, indisponibilidade expressa | `src/server/commercial.ts`, `src/ui/agenda-workspace.tsx` | `tests/commercial.test.ts`, `tests/http.test.mjs`, `tests/browser.test.mjs` | **testado** |
| **D01** | Confirmação exclusiva por sinal informado ou contrato assinado; radar não bloqueante | `src/server/commercial.ts` (`recordSignalEvidence`, `recordContractEvidence`) | `tests/commercial.test.ts`, `tests/http.test.mjs` | **testado** |
| **D01-CONDICOES-ESPECIAIS** | Exclusividade, passagem/ensaio, dois riders independentes (Técnico/Camarim), gerador de contratos opcional | `src/server/commercial.ts`, `src/server/contracts.ts`, `src/server/contract-pdf.ts` | `tests/contracts.test.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R04`, `R12`) | **testado** |
| **D01-DISPONIBILIDADE** | Indisponibilidade expressa por Artista/ADMIN governada pela data comercial (V54); fila simulada Google | `src/server/commercial.ts`, `src/server/calendar-sync.ts` | `tests/commercial.test.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R14`) | **parcial** (agenda interna **testada**; Google Agenda real **pendente de decisão**) |
| **D01-VALOR-MINIMO-ARTISTA** | Cachê mínimo de referência: aviso não bloqueante + ciência ADMIN | `src/domain/commercial.ts`, `src/server/commercial.ts`, `src/server/notifications.ts` | `tests/commercial.test.ts`, `tests/e75-http.test.mjs` | **testado** |
| **D02** | Acordo vs Apresentação, pacotes global/individual, cancelamento/fechamento independente | `src/server/commercial.ts`, `src/server/finance.ts` | `tests/commercial.test.ts`, `tests/http.test.mjs`, `tests/e73-http.test.mjs` | **testado** |
| **D03** | Identidade única, papéis, equipes sem login (`S39`), escopo AND artista×equipe, revogação + `G08` + transferência | `src/domain/policy.ts`, `src/server/access.ts`, `src/server/accounts.ts`, `src/server/commands.ts` | `tests/policy.test.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R09`, `R10`) | **testado** (delegação histórica fina pós-transferência **pendente de decisão**) |
| **D04** | Base original cachê vs logística, sobra/déficit, BigInt centavos/maior resto, participação versionada | `src/domain/finance.ts`, `src/server/finance.ts` | `tests/finance.test.ts`, `tests/e73-http.test.mjs` | **testado** (`RF-04` negativo definitivo **pendente de decisão**) |
| **D05** | Recebimentos por titular/livro, baixa, acerto próprio, revisão v1→v2, PDF Artista imutável | `src/server/finance.ts`, `src/server/artist-statement-pdf.ts` | `tests/finance.test.ts`, `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` | **parcial** (política definitiva de devolução/multa `ADV17` **pendente de decisão**) |
| **D05.5** | Taxa Nine Shows externa (isenção inicial, conferência Nine, "não localizado" sem reabrir v1) | `src/domain/finance.ts`, `src/server/finance.ts` | `tests/finance.test.ts`, `tests/e73-http.test.mjs` | **testado** |
| **D06 / D06.5** | Produção centrada em equipe efetiva, comprovante opcional, sem alocação inter-Show (`S47` retificado), responsabilidade flexível (`V81`) | `src/server/production.ts`, `src/server/responsibilities.ts` | `tests/production.test.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R03`) | **testado** |
| **D07.1–D07.6** | Relatórios por escopo/livro, datas/previsão, cancelamentos, tickets/cobertura, conversão, visões pessoais, ranking privado e "Minhas comissões" | `src/domain/reports.ts`, `src/server/reports.ts`, `src/ui/reports-workspace.tsx` | `tests/reports.test.ts`, `tests/e74-http.test.mjs`, `tests/e74-browser.test.mjs` | **parcial** (`M14`/`M30` propostas e compartilhamento de ranking **pendentes de decisão**) |
| **D08** | Preparação lógica dry-run 1.x→2.0, `LegacyIdentity`, backup/restore 2.0 | `scripts/d08-prep.mjs`, `scripts/backup-restore-check.mjs`, `prisma/schema.prisma` | `d08-prep.mjs` + `backup-restore-check.mjs` | **parcial** (dry-run e backup 2.0 **testados**; exportador 1.x e cutover E8 **ausentes/pendentes de decisão**) |
| **D09.1–D09.8 / NT01–05** | UX responsiva, cadastros, ações contextuais, notificações derivadas (`lida != resolvida`), `EMAIL_MOCK` restrito ao ADMIN | `src/server/notifications.ts`, `src/ui/*` | `tests/notifications.test.ts`, `tests/e75-*.test.mjs`, `tests/v97-http.test.mjs` (`R05`) | **parcial** (central local **testada**; canais SMTP/push/WhatsApp reais **pendentes de decisão**) |

---

## 4. Cobertura Individual Completa: `SCENARIOS` (`S01`–`S102`)

> Todos os **102 cenários originais da matriz E5** estão listados individualmente abaixo com status atualizado na aplicação 2.0 (V97 + V97.1).

| ID | Cenário original | Implementação / Evidência na 2.0 | Estado |
|---|---|---|---|
| **S01** | Pacote Nine 12k (7k/5k), recebimento único, fechamento independente | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S02** | Pacote misto 12k (Nine + parceiro), custódia e repasse entre livros | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S03** | Base bruta histórica para Fee/comissão (retificada por D04 → base cachê original) | `src/domain/finance.ts` (impõe base cachê original) | **rejeitado** |
| **S04** | Erro de baixa (1.500 vs 150) corrigido auditavelmente (`void` / ajuste) | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S05** | Sinal declarado "não localizado": preserva Show e evidência com aviso | `src/server/finance.ts`, `src/server/notifications.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S06** | Mudança de data e horário em pacote pós-confirmação | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S07** | Cancelamento parcial pós-pagamento com multa/reembolso como fato separado | `src/server/commercial.ts`, `src/server/finance.ts` (`REFUND`/`FINE_RECEIVED`/`FINE_PAID`), `tests/e73-http.test.mjs` | **testado** (política definitiva `ADV17` **pendente de decisão**) |
| **S08** | Custo tardio após carreira paga: revisão v2 sem apagar histórico v1 | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs`, `tests/v97-http.test.mjs` (`R03`) | **testado** |
| **S09** | Editores simultâneos, otimismo `revision`, `AuthorityGate` e `requestId` idempotente | `src/server/authority.ts`, `src/server/commands.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R09`, `R12`) | **testado** |
| **S10** | Isolamento multiempresa / vendedor em duas organizações | `src/domain/policy.ts`, `src/server/access.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R11`, `R12`) | **testado** |
| **S11** | Falha de Google Agenda / e-mail não bloqueia venda | `src/server/calendar-sync.ts` (`safeEnqueueCalendarSync`), `src/server/notifications.ts`, `tests/v97-http.test.mjs` (`R14`) | **parcial** (resiliência local **testada**; integrações reais **pendentes de decisão**) |
| **S12** | Pacote global sem valor individual: operar sem rateio fictício | `src/domain/commercial.ts`, `src/server/finance.ts`, `tests/commercial.test.ts` | **testado** |
| **S13** | Arredondamento determinístico em centavos (34/33/33, maior resto) | `src/domain/finance.ts`, `tests/finance.test.ts` | **testado** |
| **S14** | Custo manual errado com zero pago: corrigir/remover com auditoria | `src/server/production.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R03`) | **testado** |
| **S15** | Migração de acordo 1.x com produção/custo rateado | Escopo E8 (`scripts/d08-prep.mjs` apenas dry-run sintético) | **ausente** (E8 **pendente de decisão**) |
| **S16** | Falha durante cutover / rollback transição 1.x→2.0 | Escopo E8 (`scripts/backup-restore-check.mjs` valida 2.0) | **ausente** (E8 **pendente de decisão**) |
| **S17** | Contrato negociado sem assinatura (retificado por D01: rascunho não confirma) | `src/server/contracts.ts`, `src/server/commercial.ts`, `tests/e72-http.test.mjs` | **rejeitado** (retificado por D01; bloqueio **testado**) |
| **S18** | Pagamento parcial (200 + 300 = 500) antes/depois | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S19** | Venda comum sem obrigar Fee/comissão no Comercial | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S20** | Confirmação por sinal informado exige valor e data, sem gerar caixa | `src/server/commercial.ts`, `tests/commercial.test.ts`, `tests/http.test.mjs` | **testado** |
| **S21** | Promessa verbal sem sinal nem contrato assinado não confirma Show | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S22** | Múltiplas oportunidades no mesmo artista/dia; radar não bloqueia | `src/domain/commercial.ts`, `tests/commercial.test.ts` | **testado** |
| **S23** | Sinal divergente da 1ª parcela não reescreve parcelas nem duplica | `src/server/commercial.ts`, `src/server/finance.ts`, `tests/http.test.mjs` | **testado** |
| **S24** | Minuta/rascunho não confirma; anexo assinado confirma | `src/server/commercial.ts`, `src/server/contracts.ts`, `tests/e72-http.test.mjs` | **testado** |
| **S25** | Contrato anexado após confirmação por sinal preserva confirmação original | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S26** | Confirmar com horário indefinido; alerta informativo no radar | `src/domain/commercial.ts`, `tests/commercial.test.ts` | **testado** |
| **S27** | Negociação não confirmada vencida (D+7) expira automaticamente e é recuperável | `src/domain/commercial.ts` (`resolveEffectiveShowPhase`), `src/server/commercial.ts`, `tests/commercial.test.ts` | **testado** |
| **S28** | Pacote de múltiplas apresentações no mesmo acordo e contratante | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S29** | Sinal de escopo parcial + ampliação posterior sem duplicar valor | `src/server/commercial.ts` (`extendSignalEvidence`), `tests/http.test.mjs` | **testado** |
| **S30** | Cancelamento localizado em pacote preserva irmãs sem rateio | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S31** | Relação artística vs gestão externa vs intermediação Nine | `src/domain/policy.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S32** | Seis papéis (`ADMIN`, `MANAGER`, `SELLER`, `PRODUCER`, `FINANCE`, `ARTIST`) e separação de alçadas | `src/domain/policy.ts`, `tests/policy.test.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` | **testado** |
| **S33** | Acúmulo de papéis na mesma identidade sem duplicação de fatos | `src/domain/policy.ts`, `src/server/notifications.ts`, `tests/policy.test.ts`, `tests/e75-http.test.mjs` | **testado** |
| **S34** | Show fechado gera demonstrativo PDF; revisão gera v2 preservando v1 imutável | `src/server/finance.ts`, `src/server/artist-statement-pdf.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S35** | Produtor entrega custos; ajustes tardios chegam ao Financeiro sem reabrir silenciosamente | `src/server/production.ts`, `src/server/finance.ts`, `tests/v97-http.test.mjs` (`R03`) | **testado** |
| **S36** | Artista vê própria Agenda/demonstrativo sem custos internos ou carteira | `src/server/commercial.ts`, `src/server/production.ts`, `src/server/documents.ts`, `tests/v97-http.test.mjs` (`R01`, `R11`) | **testado** |
| **S37** | Mudança de gestão/responsabilidade após confirmação preserva fatos e livros anteriores | `src/server/responsibilities.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs`, `tests/e75-http.test.mjs` | **testado** (delegação histórica fina **pendente de decisão**) |
| **S38** | Show externo acompanhado (`EXTERNAL_TEAM`) sem gestão financeira Nine | `src/server/commercial.ts`, `src/server/reports.ts`, `tests/e74-http.test.mjs` | **testado** |
| **S39** | Equipe externa + organização criadas pela UI sem usuários ativos, ativando contas depois | `src/server/accounts.ts` (`organization.create`, `account.provision`), `src/ui/organization-admin-panel.tsx`, `tests/v97-http.test.mjs` (`R09`) | **testado** |
| **S40** | Bruto 10k, cachê 7k, logística 3k: Fee/comissão sobre cachê original | `src/domain/finance.ts`, `tests/finance.test.ts` | **testado** |
| **S41** | Alteração de percentual Fee/comissão após variação de logística | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S42** | Sobra de logística entra na carreira (padrão) | `src/domain/finance.ts`, `tests/finance.test.ts` | **testado** |
| **S43** | Déficit / custo acima da logística / logística do contratante | `src/domain/finance.ts`, `tests/finance.test.ts` | **testado** |
| **S44** | Divisão da carreira recalculada automaticamente para múltiplos beneficiários | `src/domain/finance.ts`, `src/server/finance.ts`, `tests/finance.test.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S45** | Participação versionada por vigência; Shows anteriores não mudam retroativamente | `src/server/finance.ts` (`ArtistCareerRule`), `tests/e73-http.test.mjs` | **testado** |
| **S46** | Reutilização de Pix/destino de profissionais e beneficiários com snapshot pago | `src/server/production.ts`, `src/server/finance.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`) | **testado** |
| **S47** | Alocação inter-Show de custo compartilhado (**retificado/rejeitado por D06.5**) | Bloqueado intencionalmente na 2.0 | **rejeitado** |
| **S48** | Fechamento independente de apresentações A e B com C pendente no pacote | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S49** | Pacote sem cachê individual → atribuição posterior, depósito único, dois fechamentos e PDFs | `src/server/finance.ts` (`DealShowPriceAttribution`), `tests/e73-http.test.mjs` | **testado** |
| **S50** | Maior resto determinístico em centavos e estabilidade de permutação | `src/domain/finance.ts`, `tests/finance.test.ts` | **testado** |
| **S51** | Pagamento antecipado de custo antes de receber do contratante | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S52** | Parcelas negociadas vs recebimentos reais parciais/fragmentados | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S53** | Erro de digitação/anotação corrigido auditavelmente | `src/server/production.ts`, `src/server/finance.ts`, `tests/e72-http.test.mjs`, `tests/e73-http.test.mjs` | **testado** |
| **S54** | Custo/alteração posterior em Show fechado (com retificação D05.5 para taxa externa) | `src/server/finance.ts`, `src/server/closure-guard.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S55** | Ciclo completo até fechamento e emissão de demonstrativo PDF | `src/server/finance.ts`, `tests/e73-http.test.mjs`, `tests/e73-browser.test.mjs` | **testado** |
| **S56** | Show local sem verba logística: produtor lança equipe/despesas sem bloqueio | `src/server/production.ts`, `tests/e72-http.test.mjs` | **testado** |
| **S57** | Equipe efetiva + despesas + comprovante opcional + ressarcimento sem duplicação | `src/server/production.ts`, `tests/e72-http.test.mjs` | **testado** |
| **S58** | Reaproveitamento parcial de equipe de Show anterior (valores opt-in) | `src/server/production.ts` (`importProductionTeam`), `tests/e72-http.test.mjs` | **testado** |
| **S59** | Passagem paga pela Nine + reembolso produtor + recurso/adiantamento fora do custo | `src/server/production.ts` (`ProductionResource`), `tests/e72-http.test.mjs` | **testado** |
| **S60** | Relatórios D07.1: full Nine, externa intermediada, externa acompanhada e remuneração própria | `src/domain/reports.ts`, `src/server/reports.ts`, `tests/reports.test.ts`, `tests/e74-http.test.mjs` | **testado** |
| **S61** | Relatórios D07.2: venda vs previsão futura de parcelas vs recebimento efetivo | `src/domain/reports.ts`, `tests/reports.test.ts`, `tests/e74-http.test.mjs` | **testado** |
| **S62** | Relatórios D07.3: vigente vs cancelado, sinal preservado e devolução na data real | `src/domain/reports.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs`, `tests/e74-http.test.mjs` | **parcial** (política definitiva `ADV17` de distrato/multa **pendente de decisão**) |
| **S63** | Relatórios D07.4: tickets cachê vs bruto, pacote sem rateio e cobertura populacional | `src/domain/reports.ts`, `tests/reports.test.ts`, `tests/e74-http.test.mjs` | **testado** |
| **S64** | Relatórios D07.5: conversão sem exigir CRM/sondagem (`M14` proposta) | `src/domain/reports.ts`, `tests/reports.test.ts`, `tests/e74-http.test.mjs` | **parcial** (implementado/testado; fórmula final `M14` **pendente de decisão**) |
| **S65** | Relatórios D07.6: ranking privado ADMIN + visões pessoais isoladas por papel | `src/server/reports.ts`, `tests/e74-http.test.mjs`, `tests/e74-browser.test.mjs` | **testado** (compartilhamento opcional de ranking **pendente de decisão**) |
| **S66** | Carteira isolada por vendedor + bloqueio cego de documento duplicado na mesma equipe sem vazamento | `src/server/client-access.ts`, `src/server/commands.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R12`) | **testado** |
| **S67** | Continuidade Comercial → Produção → Financeiro → Relatórios → Notificações no mesmo Show | Rotas integradas e `tests/e72..e75` + `scripts/v97-visual-audit.mjs` | **testado** |
| **S68** | Catálogo comum de locais + carteira própria + solicitação cega de acesso aprovada por ADMIN Nine | `src/server/client-access.ts`, `src/ui/client-access-panel.tsx`, `tests/v97-http.test.mjs` (`R12`) | **testado** |
| **S69** | Início por papel com pendências contextuais, próximos Shows e atalhos autorizados | `src/ui/home.tsx`, `tests/e75-browser.test.mjs` | **testado** |
| **S70** | Consulta na Agenda e resumo contextual por papel sem vazar carteira | `src/server/commercial.ts`, `src/ui/agenda-workspace.tsx`, `tests/http.test.mjs`, `tests/browser.test.mjs` | **testado** |
| **S71** | Edição contextual local (contato/telefone/endereço do Show) sem alterar `Venue` compartilhado | Migration `0014`, `src/server/commercial.ts`, `src/server/production.ts`, `src/ui/deal-detail.tsx`, `tests/v97-http.test.mjs` (`R12`) | **testado** |
| **S72** | Jornada mobile completa (390px e 320px sem overflow) | `app/globals.css`, `tests/*browser.test.mjs`, `scripts/v97-visual-audit.mjs` (`03/06/17/18*.png`) | **testado** |
| **S73** | Consistência visual entre setores (desktop e mobile) | Tokens unificados em `app/globals.css`, `reviews/evidence/v97-1/*` | **testado** (aguarda aceite humano) |
| **S74** | Validação operacional humana por tarefas reais (`HO06` / piloto) | Plano preparado em `reviews/E7_5_V97_1_PILOT_PLAN.md` | **pendente de decisão** (homologação humana não iniciada) |
| **S75** | Pacote com sinal parcial, expirada recuperável, sem data e cancelamento | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S76** | Equipe externa recebe e paga no próprio livro + acompanhamento/taxa Nine | `src/server/finance.ts`, `tests/e73-http.test.mjs` | **testado** |
| **S77** | Despesa comum + correção + revisão pós-fechamento (sem novo rateio inter-Show D06.5) | `src/server/production.ts`, `src/server/finance.ts`, `tests/e72/e73-http.test.mjs` | **testado** |
| **S78** | Isolamento vendedor A vs vendedor-produtor B + Agenda/Relatórios | `src/domain/policy.ts`, `tests/http.test.mjs`, `tests/e74-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`) | **testado** |
| **S79** | Show fechado em arquivo consultável + upgrade aditivo 2.0 (migração 1.x = E8) | `scripts/verify-ddl.mjs`, upgrade probe `0001..0013→0014`, `scripts/backup-restore-check.mjs` | **parcial** (upgrade 2.0 **testado**; migração 1.x **ausente/E8**) |
| **S80** | Madrugada D+1: sugestão discreta `00:00..06:59`, virada de mês/ano, opt-in explícito | `src/domain/commercial.ts`, `src/ui/new-show-form.tsx`, `tests/commercial.test.ts`, `08*.png` | **testado** |
| **S81** | Radar entre datas adjacentes, D+1, duração desconhecida e artistas distintos | `src/domain/commercial.ts`, `tests/commercial.test.ts` | **testado** |
| **S82** | Indisponibilidade expressa do artista governada pela data comercial (`V54`) | `src/server/commercial.ts`, `tests/commercial.test.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R14`) | **testado** |
| **S83** | Exclusividade negociada (escopo, início, fim, observação) | `src/server/commercial.ts`, `src/ui/deal-detail.tsx`, `tests/http.test.mjs` | **testado** |
| **S84** | Riders padrão reutilizados, personalizados ou limpos por Show sem alterar cadastro do artista (`R04`) | `src/server/commercial.ts`, `tests/v97-http.test.mjs` (`R04`) | **testado** |
| **S85** | Confirmar por sinal sem contrato ou condições opcionais preenchidas | `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S86** | Cliente obrigatório no cadastro/confirmação; rascunho sem cliente bloqueado | `src/domain/input.ts`, `src/server/commercial.ts`, `tests/http.test.mjs` | **testado** |
| **S87** | Troca de cliente antes/após confirmação preserva identidade, fatos e histórico | `src/server/commercial.ts` (`replaceDealClient`), `tests/http.test.mjs` | **testado** |
| **S88** | Dados internacionais de cliente/local, telefone, zeros à esquerda e fallback livre | `src/domain/geo.ts`, `src/ui/address-fields.tsx`, `tests/v97-browser.test.mjs` (`R06`) | **testado** |
| **S89** | Calendário por teclado, bloqueio de data pt-BR inválida (`R02`), hora inteligente e D+1 | `src/ui/date-picker.tsx`, `tests/v97-browser.test.mjs` (`R02`) | **testado** |
| **S90** | Resumo na Agenda preservando dia, filtro, scroll e foco | `src/ui/agenda-workspace.tsx`, `tests/browser.test.mjs` | **testado** |
| **S91** | Pacote em grupos por artista sem perda de foco ou dados | `src/ui/new-show-form.tsx`, `tests/browser.test.mjs` | **testado** |
| **S92** | Cachê mínimo por artista: abaixo/igual/acima/desconhecido + ciência ADMIN | `src/domain/commercial.ts`, `src/server/notifications.ts`, `tests/commercial.test.ts` | **testado** |
| **S93** | Adiar e reagendar preservando ID, evidências e D+1 | `src/server/commercial.ts` (`setShowPhase`), `tests/http.test.mjs` | **testado** |
| **S94** | Ordem contextual, rider, hoje distinto de seleção, sem input solto indevido | `src/ui/new-show-form.tsx`, `src/ui/date-picker.tsx`, `tests/browser.test.mjs` | **testado** |
| **S95** | Modal de cliente/local preservando rascunho e carteira sem duplicar | `src/ui/new-show-form.tsx`, `tests/browser.test.mjs` | **testado** |
| **S96** | Reutilizar contatos pertinentes sem obrigar recadastro nem poluir abertura comercial (`R12`) | `src/ui/deal-detail.tsx` (`<details>` colapsado no modal Local), `src/server/production.ts`, `tests/v97-http.test.mjs` (`R12`) | **testado** |
| **S97** | Parcelas numeradas, cálculo bidirecional valor/%, teto exato em centavos | `src/domain/commercial.ts`, `src/ui/deal-detail.tsx`, `tests/commercial.test.ts`, `tests/v97-browser.test.mjs` | **testado** |
| **S98** | Entradas numéricas pt-BR, duração, telefone sem corromper colagem inválida | `src/domain/commercial.ts`, `src/ui/format.ts`, `tests/commercial.test.ts` | **testado** |
| **S99** | Composição adaptativa (`GLOBAL`, `FEE`, `BREAKDOWN`, `CLIENT_LOGISTICS`) | `src/domain/commercial.ts`, `src/ui/new-show-form.tsx`, `tests/commercial.test.ts` | **testado** |
| **S100** | Hierarquia enxuta Novo Show sem wizard burocrático | `src/ui/new-show-form.tsx`, `08-novo-show-calendario-madrugada-1440.png` | **testado** |
| **S101** | Auto-CEP offline assistido com confirmação de conflito, fallback manual/internacional (`R06`) | `src/domain/geo.ts`, `src/ui/address-fields.tsx`, `tests/v97-browser.test.mjs` (`R06`), `09*.png` | **parcial** (base postal nacional externa **pendente de decisão**) |
| **S102** | Rótulos naturais pt-BR, artista antes do evento, 320px sem overflow e alçadas | `src/ui/*`, `scripts/v97-visual-audit.mjs` (`18-mobile-320-financeiro.png`) | **testado** |

---

## 5. Cobertura Individual Completa: `CONFLICT_MATRIX` (`C01`–`C59`; `C48` ausente na fundação)

> **Confirmação documental:** `C48` não existe na matriz original da fundação (`CONFLICT_MATRIX-C40-C50.md` salta de `C47` para `C49`); registrado explicitamente como ausente sem inventar requisito.

| ID | Invariante de conflito | Estado | Evidência 2.0 |
|---|---|---|---|
| **C01** | Consulta incompleta / rascunho protegido sem perder dados | **testado** | `src/ui/draft-link.tsx`, `tests/browser.test.mjs` |
| **C02** | Múltiplas negociações compatíveis no mesmo dia (radar não bloqueante) | **testado** | `src/domain/commercial.ts`, `tests/commercial.test.ts` |
| **C03** | Confirmação exclusiva por sinal ou contrato assinado | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs` |
| **C04** | Sinal aguardando conferência ou não localizado preserva Show/histórico | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C05** | Gerar/anexar contrato sem bloquear campos sem impacto | **testado** | `src/server/contracts.ts`, `tests/e72-http.test.mjs` |
| **C06** | Definir horário pendente ou alterar data/local pós-confirmação | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R12`) |
| **C07** | Alterar valor vendido após recebimento preserva caixa real | **testado** | `src/server/commercial.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C08** | Definir executor interno/externo sem gate universal | **testado** | `src/server/responsibilities.ts`, `tests/e72-http.test.mjs` |
| **C09** | Receber caixa em duas ou mais equipes sem duplicar comercial | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C10** | Produzir e lançar custo sem acesso financeiro amplo | **testado** | `src/server/production.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`) |
| **C11** | Compartilhar acordo sem obrigar agrupar Produção/fechamento (D06.5) | **testado** | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C12** | Simular/calcular Fee, comissão, carreira e logística sem travar venda | **testado** | `src/domain/finance.ts`, `tests/finance.test.ts` |
| **C13** | Pagar despesa antes de receber do contratante | **testado** | `src/server/production.ts`, `tests/e73-http.test.mjs` |
| **C14** | Corrigir baixa por erro auditavelmente (`void` com motivo) | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C15** | Corrigir/remover custo equivocado sem burocracia excessiva | **testado** | `src/server/production.ts`, `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R03`) |
| **C16** | Fechar apresentação com irmã pendente no pacote | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C17** | Cancelamento parcial pós-pagamento preserva irmãs e histórico | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs` |
| **C18** | Erro/novo custo pós-fechamento preserva PDF v1 e versiona v2 | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs`, `tests/v97-http.test.mjs` (`R03`) |
| **C19** | Concorrência e idempotência (`AuthorityGate`, `revision`, `requestId`, `CommandIntent`) | **testado** | `src/server/authority.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R09`, `R12`) |
| **C20** | Parceiro/vendedor multiempresa sem vazamento cross-team | **testado** | `src/domain/policy.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R11`, `R12`, `R13`) |
| **C21** | Falha Google/e-mail/storage não bloqueia venda/produção/pagamento | **parcial** | Resiliência offline **testada** (`R14`, `R11` 404 limpo); serviços reais **pendentes de decisão** |
| **C22** | Relatórios separam venda, caixa, custódia e agenda pós-cancelamento/revisão | **parcial** | `tests/e74-http.test.mjs` (**testado**; política `M19`/`ADV17` **pendente de decisão**) |
| **C23** | Migrar Show 1.x preservando irmãs/custos | **ausente** | Escopo E8 (`scripts/d08-prep.mjs` apenas dry-run) |
| **C24** | Demonstrativo definitivo só após fechamento; prévia interna separada | **testado** | `src/server/finance.ts`, `src/server/documents.ts`, `tests/e73-http.test.mjs`, `tests/v97-http.test.mjs` (`R11`) |
| **C25** | Avançar venda sem travar Comercial por parâmetros econômicos | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs` |
| **C26** | Sinal parcial/fragmentado ou recebimentos divergentes das parcelas | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C27** | Negociação expirada sem perda e recuperação direta | **testado** | `src/server/commercial.ts`, `tests/commercial.test.ts` |
| **C28** | Múltiplas apresentações no acordo sem acoplar Produções/fechamentos | **testado** | `src/server/production.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C29** | Sinal parcial de escopo (confirma apenas apresentações abrangidas) | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs` |
| **C30** | Cancelamento localizado em pacote preserva demais apresentações | **testado** | `src/server/commercial.ts`, `tests/http.test.mjs` |
| **C31** | Relação artística ≠ gestão ≠ titularidade de caixa | **testado** | `src/domain/policy.ts`, `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C32** | Papéis, vínculos e escopo sem vazar áreas alheias | **testado** | `tests/policy.test.ts`, `tests/http.test.mjs`, `tests/v97-http.test.mjs` |
| **C33** | Acúmulo de papéis na mesma identidade sem duplicar fatos | **testado** | `tests/policy.test.ts`, `tests/e75-http.test.mjs` |
| **C34** | Pendências de fechamento sem ocultar prévia ou histórico | **testado** | `src/server/finance.ts`, `tests/e73-http.test.mjs` |
| **C35** | Produção independente do Financeiro; custo tardio sem bloquear | **testado** | `src/server/production.ts`, `tests/v97-http.test.mjs` (`R03`) |
| **C36** | Artista consulta Agenda/demonstrativo próprios sem custos/carteira alheia | **testado** | `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R01`, `R11`) |
| **C37** | Mudança de responsabilidade pós-confirmação preserva histórico | **testado** | `tests/e73-http.test.mjs`, `tests/e75-http.test.mjs` |
| **C38** | Confirmar sinal externo, assumir gestão ou acompanhar terceiro | **testado** | `tests/e73-http.test.mjs`, `tests/e74-http.test.mjs` |
| **C39** | Cadastrar equipe externa + organização sem login e provisionar conta depois | **testado** | `tests/v97-http.test.mjs` (`R09`) |
| **C40** | Venda global/discriminada e diferença de logística sem divisão artificial | **testado** | `tests/commercial.test.ts`, `tests/finance.test.ts` |
| **C41** | Alterar percentual Fee/comissão após variação de logística | **testado** | `tests/e73-http.test.mjs` |
| **C42** | Sobra de logística e classificação contextual de custos | **testado** | `tests/finance.test.ts`, `tests/e73-http.test.mjs` |
| **C43** | Déficit / resultado negativo sem travar registro de custos reais | **testado** | `tests/finance.test.ts`, `tests/e73-http.test.mjs` (`RF-04` aberto) |
| **C44** | Prévia automática de divisão da carreira sem etapa obrigatória | **testado** | `src/domain/finance.ts`, `tests/e73-http.test.mjs` |
| **C45** | Alteração de regra de carreira não reescreve Shows anteriores nem fechados | **testado** | `tests/e73-http.test.mjs` |
| **C46** | Reutilizar/atualizar Pix autorizado sem travar venda ou custo | **testado** | `tests/e72-http.test.mjs`, `tests/v97-http.test.mjs` (`R01`) |
| **C47** | Despesa compartilhada inter-Show (**retificado por D06.5**) | **rejeitado** | Bloqueado conforme D06.5 |
| **C48** | *ID inexistente na fundação documental original (`CONFLICT_MATRIX-C40-C50.md`)* | **ausente** | Não inventado (registrado por rastreabilidade) |
| **C49** | Completar cachê/logística ou atribuir preço global pós-venda | **testado** | `tests/http.test.mjs`, `tests/e73-http.test.mjs` |
| **C50** | Conciliar centavos automaticamente sem ajuste manual de resíduo | **testado** | `tests/commercial.test.ts`, `tests/finance.test.ts` |
| **C51** | Carteira isolada + ranking sem revelar clientes alheios | **testado** | `tests/e74-http.test.mjs`, `tests/v97-http.test.mjs` (`R12`) |
| **C52** | Navegar e corrigir mesmo Show entre setores distintos | **testado** | `tests/e72..e75-browser.test.mjs`, `scripts/v97-visual-audit.mjs` |
| **C53** | Catálogo comum de locais reutilizável | **testado** | `tests/http.test.mjs`, `tests/v97-http.test.mjs` (`R12` override sem alterar Venue) |
| **C54** | Início por função com ações reais e atalhos autorizados | **testado** | `tests/e75-browser.test.mjs` |
| **C55** | Agenda com campos mínimos por papel sem vazar dados alheios | **testado** | `tests/http.test.mjs`, `tests/browser.test.mjs` |
| **C56** | Edição contextual local sem reenviar formulário inteiro | **testado** | `src/ui/deal-detail.tsx`, `tests/v97-http.test.mjs` (`R12`) |
| **C57** | Tarefas autorizadas no celular (390/320px) e desktop sem overflow | **testado** | `tests/*browser.test.mjs`, `scripts/v97-visual-audit.mjs` |
| **C58** | Identidade visual consistente nos setores | **testado** | `reviews/evidence/v97-1/*` (aguarda aceite humano) |
| **C59** | Validação por tarefas reais (teste técnico ≠ homologação humana) | **pendente de decisão** | Homologação humana em lote (`HO06`/piloto) ainda não realizada |

---

## 6. Rastreabilidade de Auditorias Anteriores (`ADV-01`–`12`, `ADV01`–`17`, `RP01`–`06`, `G01`–`08`, `RF-01`–`04`)

| Família / IDs | Resumo & Evidência na 2.0 | Estado |
|---|---|---|
| **ADV-01 / RF-04** | Exibição clara de déficit/resultado negativo sem pagar carreira; política definitiva de compensação/conta corrente segue aberta | **parcial** (**pendente de decisão**) |
| **ADV-02, 03, 04 (retif.), 05, 09, 10, 11, 12 / RF-01..03** | Projeção mínima Agenda, pagamento imutável vs obrigação, radar não bloqueante, pacote sem rateio, fricção proporcional, escopo enxuto, expiradas recuperáveis, confirmação exclusiva | **testado** (`tests/commercial.test.ts`, `tests/finance.test.ts`, `tests/http.test.mjs`, `tests/e73-http.test.mjs`) |
| **ADV-06** | Custo compartilhado inter-Show (superado por D06.5) | **rejeitado** |
| **ADV-07** | Autorização server-side por recurso/arquivo privado (zero `storageKey` público, `authorizeDocumentDownload` canônico em download e em `/documentos`) | **testado** (`tests/e72/e73-http.test.mjs`, `tests/v97-http.test.mjs` `R11`) |
| **ADV-08** | Coorte de migração e convivência 1.x→2.0 | **ausente** (E8 **pendente de decisão**) |
| **ADV01–ADV16 & RP01–RP06** | Isolamento externo (`ADV01`, `ADV10`), escopo vazio `[]` (`ADV02`), autor≠credor≠recebedor (`ADV03`/`RP06`), pacote global sem `shows[0]` (`ADV04`/`RP01`), atribuição invariante (`ADV05`/`RP02`), fatos históricos pagos (`ADV06`/`RP03`), snapshot v1 vs revisão aberta (`ADV07`), identidade canônica de beneficiários (`ADV08`), cobertura populacional (`ADV09`/`RP04`), origem externa acompanhada (`ADV11`), parcelas individuais por ID em notificações (`ADV12`), ranking filtrado (`ADV13`/`RP05`), horizonte temporal (`ADV14`), arredondamento half-up único (`ADV15`), expiração determinística (`ADV16`) | **testado** (`tests/reports.test.ts`, `tests/finance.test.ts`, `tests/notifications.test.ts`, `tests/e73/e74/e75-http.test.mjs`, `tests/v97-http.test.mjs`) |
| **ADV17** | Política operacional definitiva de devolução/retenção/multa pós-cancelamento (`D05` / `S62` / `M19`) | **parcial** (`REFUND`/`FINE_*` existem no livro financeiro 2.0, porém política definitiva de distrato/multa é **pendente de decisão**) |
| **G01–G07** | Proteção de escrita comercial em pacote misto, ciência de impacto financeiro, fechamento/taxa externa por equipe, competência, teclado 390px, comissão Nine em externa, destinatário explícito | **testado** (`tests/e73/e74/e75-http.test.mjs`, `tests/e73/e74-browser.test.mjs`) |
| **G08** | Preservação de histórico comercial e comissões próprias após revogação de equipe enquanto conta permanece ativa (`getOwnCommercialHistory`, `getOwnCommissionHistory`) | **testado** (`tests/http.test.mjs`, `tests/e73-http.test.mjs`, `tests/e74-http.test.mjs`, `src/ui/home.tsx`) |

---

## 7. Resumo Executivo de Pendências Reais para Decisão Humana (NÃO Inventadas na V97.1)

1. **Métricas analíticas propostas `M14` (conversão) e `M30` (recorrência/concentração) + PDF gerencial opcional + compartilhamento opcional de ranking (`D07.6`):** fórmulas atuais prontas para avaliação no piloto; oficialização depende de decisão da Gestão.
2. **Política definitiva de resultado negativo (`RF-04`) e distrato/devolução/multa (`ADV17`/`S62`):** motor 2.0 exibe negativo sem pagar carreira e suporta lançamentos explícitos de devolução/multa sem inventar retenção automática; política comercial/contábil definitiva depende de deliberação humana.
3. **Delegação histórica fina pós-transferência de artista (`S37`/`R15`):** mantido bloqueio estrito de acesso retroativo pela nova equipe.
4. **Revisão jurídica dos 6 modelos contratuais (`LA07`):** infraestrutura, versionamento, identidade emissora e Anexos A/B prontos; cláusulas requerem validação jurídica independente antes de uso comercial real.
5. **Integrações externas reais (`R06`, `R14`, `LA09`):** base postal/CEP nacional, OAuth Google Agenda, SMTP institucional e storage S3/R2 estão mapeados com alternativas sem custo novo em [E7_5_V97_1_PILOT_PLAN.md](E7_5_V97_1_PILOT_PLAN.md) — nenhuma conexão real foi ativada.
6. **Ativação do piloto (`R08`), atualização do laboratório `V93` e transição/cutover `1.x → 2.0` (`E8`):** condicionados à revisão independente ChatGPT e autorização expressa do operador.

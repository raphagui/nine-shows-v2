# Nine Shows 2.0 | Relatório da Missão Corretiva UX-03B (R01–R04 / H06–H12)

> **Estado:** Execução experimental corretiva concluída nos Checkpoints A e B na branch isolada `prototype/e5-ux03b-refinement`. **Não constitui homologação humana nem autorização de produção ou avanço para E6.** Entrega preparada para revisão independente pelo ChatGPT e posterior avaliação humana focal pelo operador.

---

## 1. Identificação da Execução e Rastreabilidade

| Campo | Referência verificada |
|---|---|
| **Repositório** | `raphagui/nine-shows-v2` |
| **Contrato da missão** | `reviews/PROTOTYPE_UX_03B_REFINEMENT_MISSION.md` (fundação `docs/preproduction-foundation`, commit `56d7e6e09c129c20cfe10494d99646ec4aab34bf`) |
| **Base funcional exclusiva** | `e5e88dee23b77577ec5cbd35881fedfea44c3bed` (branch `prototype/e5-ux03b-team-integration`) |
| **Branch alvo de execução** | `prototype/e5-ux03b-refinement` (criada exclusivamente a partir de `e5e88dee23b77577ec5cbd35881fedfea44c3bed`, sem merge da fundação ou de outras branches) |
| **Checkpoint A (commit publicado)** | `46fb4921ab103867afb1193cea799dc132e54f70` — `feat(ux03b-refinement): checkpoint A - R01..R04 financial integrity/upgrade, H07 simplified costs, H08 cross-transfer fix` |
| **Checkpoint B (commit final)** | Publicado no commit que inclui este relatório, código B1–B5, HTMLs offline finais e evidências em `reviews/evidence/ux03b-refinement/` |
| **Limites preservados** | Sem alteração em `main`, `docs/preproduction-foundation`, versão 1.x ou artefatos históricos (`reviews/evidence/p03-r1/` e `reviews/evidence/ux03b/` preservados intactos); sem PR, merge, release, deploy, autenticação real, e-mail real, integração bancária ou retenção líquida de taxa em repasse. |

---

## 2. Prova de Reprodução Pré-Correção e Causa Raiz (Checkpoint A)

Antes de qualquer alteração no código funcional da base `e5e88dee23b77577ec5cbd35881fedfea44c3bed`, foi escrita e executada a suíte `prototype/tests/ux03b-refinement-a.test.mjs`, capturando 6 falhas reais em [`reviews/evidence/ux03b-refinement/log-repro-before-fix.txt`](evidence/ux03b-refinement/log-repro-before-fix.txt):

| ID | Comportamento reproduzido antes do fix (`e5e88de`) | Causa raiz confirmada no código |
|---|---|---|
| **R01** | Em Show externo de cachê R$ 10.000,00 com Taxa Nine de R$ 1.000,00 (sem custos), o resultado da carreira externa permanecia em R$ 10.000,00 (`6.000 / 4.000`) em vez de R$ 9.000,00 (`5.400 / 3.600`), e o fechamento/PDF externo ignorava a Taxa Nine devida e não paga. | `economic()` (`economics.mjs`) não importava nem deduzia `teamFeeSummary().due` no cálculo da carreira externa; `position()` (`settlement.mjs`) não incluía bloqueio D05.5 para taxa externa pendente nem gravava `teamFee*` no snapshot; `artist-pdf.mjs` não exibia a linha `Taxa Nine Shows`. |
| **R02** | `confirmTeamFeePayment` e `recordDirectTeamFeeReceipt` aceitavam titular externo (`org-team-alexia`) como quitação válida da Taxa Nine e o somavam na receita confirmada Nine. | `team-fees.mjs` não validava a elegibilidade do titular recebedor Nine (`isAuthorizedNineFeeHolder`), e `financialContextMetrics` somava entradas confirmadas sem distinguir titulares divergentes. |
| **R03** | O teste anterior de upgrade usava seed v4 amputado em vez do artefato HTML HO05 v3 efetivamente publicado em `0cb8ccd1599577480ecc91ab6ff4aaa25e5d2ff7`. | Ausência de ensaio browser offline carregando o blob real publicado em `0cb8ccd1` (`982.328 bytes`, SHA-256 `08EA3F89698D3D9F161C292D97EAB70B92FDD05A97506AE4747DA9CE632B3858`), operando Show novo, pagamento e fechamento/PDF na v3 e trocando para o novo HTML v4 na mesma origem sem limpar `localStorage`. |
| **R04** | Em Show histórico externo sem evidência de equipe (artista não-Alexia com `financeScope: 'external'`), `upgradeHo05State` / `showFinanceTeamId` caíam em fallback silencioso para `team-nine` (ou inferiam por nome `'DJ Alexia'`). | Fallback explícito para `NINE_TEAM_ID` e heurística nominal em `ho05-demo.mjs` e `teams.mjs`. |
| **H07** | Novo Show com composição `4.000` cachê / `1.000` logística bloqueava o fechamento exigindo `Definir tipo` (`needsClassification === true`) nos custos e oferecia `"Pago diretamente pelo contratante"` em novos lançamentos. | `hasLogisticsBudget` / `needsClassification` em `economics.mjs`, default `'unknown'` em `production.mjs`, dropdown `costCategory` em `production-views.mjs` e botão `Definir tipo` em `r1-finance.mjs`. |
| **H08** | No pacote misto de R$ 20.000 (Jhow R$ 5.000 Nine / DJ Alexia R$ 15.000 Externa), após receber R$ 5.000 + R$ 15.000 inicialmente como externos, definir preços `5k / 15k` e corrigir o destino do depósito de R$ 5.000 de Externa → Nine, a tela passava a pedir **repasses cruzados simultâneos de R$ 5.000 (saída Nine → Externa) e R$ 5.000 (entrada Externa → Nine)**, apesar de a Nine já deter R$ 5.000 e a Externa R$ 15.000. | **Causa raiz exata comprovada:** `saveReceipt` (`receipts.mjs`) alterava `book`/`holderTeamId` preservando intactas as `entry.attributions` automáticas geradas sob a custódia anterior (`5k` agora na Nine continuava atribuído a `alexia`, enquanto `15k` na Externa continuava atribuído `10k alexia + 5k jhow`). |

---

## 3. Matriz Consolidada por ID (R01–R04 / H06–H12)

| ID | Solução implementada (domínio + UI) | Arquivos principais | Testes dedicados | Evidência / Estado |
|---|---|---|---|---|
| **A1 / R01** | Obrigação única compartilhada `Taxa Nine Shows`; dedução única do valor pactuado devido na carreira externa (`gross - cost - fee - commission - teamFeeDue`, independente do pagamento); travas D05.5 em `position()` (bloqueia fechamento se `remainingToInform > 0`, `excess > 0` ou `divergentConfirmed > 0`); snapshot e `artist-pdf.mjs` exibem `Taxa Nine Shows` apenas quando `teamFeeDue > 0` (PDFs internos Nine preservados); revisão de fechamento externo sinalizada se taxa mudar após fechamento; composição visual e `balances()` atualizados; sem retenção líquida em repasse. | `economics.mjs`, `settlement.mjs`, `artist-pdf.mjs`, `r1-finance.mjs`, `team-fees.mjs` | `ux03b-refinement-a.test.mjs` (A1 + bordas) | `log-unit.txt`, `log-pdf.txt` — **Concluído (política de fechamento com pagamento declarado ainda não conferido explicitada na Seção 8)** |
| **A2 / R02** | `isAuthorizedNineFeeHolder(state, holderId)` valida titular recebedor Nine em confirmação, registro direto e correções; rejeita titulares externos/inválidos por padrão; suporte a registro explícito de titular divergente (`allowDivergentHolder: true` + `reason`) preservando o fato real sem quitar saldo nem somar em receita confirmada Nine; `financialContextMetrics` contabiliza exclusivamente `confirmedPaid` em titular Nine válido. | `team-fees.mjs`, `settlement.mjs`, `settlement-views.mjs`, `settlement-commands.mjs` | `ux03b-refinement-a.test.mjs` (A2 + bordas) | `log-unit.txt` — **Concluído** |
| **A3 / R03** | Ensaio browser offline real do artefato HO05 v3 publicado em `0cb8ccd1` (`982.328 B`, SHA-256 `08EA3F89...`) → novo v4 sem reset: cria Show novo na v3, registra depósito parcial, fecha Keevin até `%PDF-`, troca para novo v4 na mesma origem via carregamento real de documento (`?v=4#inicio`), valida upgrade `3 → 4`, backup pré-upgrade único, preservação integral de Show novo/aberto/fechado/IDs/PDF e reabertura idempotente; também validada reabertura idempotente a partir do v4 publicado em `e5e88de`. | `ho05-demo.mjs`, `ux03b-refinement-a.browser.test.mjs` | `ux03b-refinement-a.browser.test.mjs` (2 testes reais v3→v4 e v4→v4) | `log-browser.txt`, `log-checkpoint-a.txt` — **Concluído** |
| **A3 / R04** | Removida inferência nominal (`'DJ Alexia'`) e fallback silencioso `external → team-nine` em `upgradeHo05State` (`ho05-demo.mjs`) e `showFinanceTeamId` (`teams.mjs`); Shows externos sem evidência válida permanecem com vínculo indeterminado (`null`), sem gerar pendência, caixa, receita Nine ou isenção falsa. | `ho05-demo.mjs`, `teams.mjs`, `team-fees.mjs` | `ux03b-refinement-a.test.mjs` (A3), `ux03b-refinement-b.test.mjs` (B2 desconhecido) | `log-unit.txt` — **Concluído** |
| **A4 / H07** | Removidos `Definir tipo`, bloqueio por categoria em carreira/fechamento, carimbo `'unknown'` em novas despesas e opção de novo lançamento `"Pago diretamente pelo contratante"` em Produção/Financeiro; preservada integralmente a exclusão histórica de custos legados `category: 'external'`; jornada completa Aimi `5.000` (`4.000` cachê / `1.000` logística), custos `2.692,56`, Fee `400`, Comissão `400`, Carreira `1.507,44` (`904,46 / 602,98`) até `%PDF-` validada em unitário e UI offline. | `economics.mjs`, `production.mjs`, `production-views.mjs`, `r1-finance.mjs`, `settlement-views.mjs` | `ux03b-refinement-a.test.mjs` (A4 + bordas), `ux03b-refinement-a.browser.test.mjs` (A4 UI) | `log-unit.txt`, `log-browser.txt` — **Concluído** |
| **A5 / H08** | Criado `isAutoAttribution` e `refreshAutoAttributions` em 2 fases (Fase 1 cobre apresentações da própria equipe custodiante antes de qualquer transbordo na Fase 2) em `receipts.mjs` e `distributeDealReceipts` (`settlement.mjs`); disparado em correção de destino/valor, lote de origens e desfazer anotação; **preserva integralmente** atribuições manuais legítimas (`auto: false`), deals fechados e deals com `teamTransfers` ativos (sem compensação líquida artificial). | `receipts.mjs`, `settlement.mjs` | `ux03b-refinement-a.test.mjs` (A5 + bordas), `ux03b-refinement-a.browser.test.mjs` (A5 UI) | `log-unit.txt`, `log-browser.txt` — **Concluído** |
| **B1 / H06 & H08** | Componente unificado de abas secundárias segmentadas (`.r-segmented-tabs`, fundo verde-cinza suave `#e8ede2`, aba ativa `#ffffff` com borda sutil e indicador inferior acessível WCAG 1.4.1, alvo ≥ 40px, distinta da navegação global verde-lima) aplicado em `Fechamentos \| Taxas de equipes`, `Recebimentos \| Pagamentos` e abas de equipe; bloco de repasses redesenhado com linha por contraparte/sentido, seta diagonal ascendente vermelha `↗` (`Saída para ...` + `"Registrar saída realizada"`) e descendente verde `↘` (`Entrada de ...` + `"Registrar entrada recebida"`), `Devido / Registrado / Saldo`, anotação desfeita discreta acessível (`.is-voided` sem violação de contraste) e nota discreta sem rito (`data-team-distributed-note`) quando distribuído sem repasse pendente. | `ux03b.css`, `r1-finance.mjs`, `ux03b-views.mjs` | `ux03b-refinement-b.test.mjs` (B1), `ux03b-refinement-b.browser.test.mjs` (B1 + axe) | [`b1-segmented-tabs-and-transfers-1440.png`](evidence/ux03b-refinement/b1-segmented-tabs-and-transfers-1440.png) — **Concluído** |
| **B2 / H09** | Central compacta `Taxas de equipes` evoluída em `listTeamFees` + `teamFeesPanel` + diálogo `team-fee-override`: lista **todos** os Shows externos participantes (isentos, equipes sem login, ativos, base a definir, externo sob financeiro Nine como `"Não aplicável"` sem duplicar Fee, desconhecido como `"Equipe a identificar"`, e negociações/cancelados via filtro ou busca sem criar cobrança prévia); resumo enxuto (apresentações externas, isentas, previsto/informado, recebido confirmado, saldo a receber; contadores de pendências/avisos **excluem isentos**); filtros de busca, equipe, período e situação; linha clicável com **`Editar taxa`** direto para ADMIN Nine (inclusive em isentos e sem login); modal contextual com campos condicionais Fixo/Percentual, base de cachê original, prévia em tempo real e alerta explícito de consequência (ex.: reduzir/isentar após R$ 600 confirmados preserva R$ 600 e sinaliza `Conferir excedente`). | `team-fees.mjs`, `r1-finance.mjs`, `settlement-views.mjs`, `app.mjs`, `ux03b.css` | `ux03b-refinement-b.test.mjs` (B2), `ux03b-refinement-b.browser.test.mjs` (B2 + axe) | [`b2-taxas-central-1440.png`](evidence/ux03b-refinement/b2-taxas-central-1440.png), [`b2-taxas-edit-modal-1440.png`](evidence/ux03b-refinement/b2-taxas-edit-modal-1440.png) — **Concluído** |
| **B3 / H10** | Separação formal no domínio e na UI entre **acesso/leitura comercial** (`canAccessCommercialArea`, `canRead`, `canReadShow`), **edição local de apresentação** (`canEditShowLocal`: horário, local/contato, título, riders/condições próprias) e **venda/edição contratual do acordo** (`canSellInContext`, `canManageAgreement`). ADMIN Nine em contexto externo e gestor/ADMIN externo acessam `Comercial` com dados completos da própria venda (independentemente de autoria Nine ou externa), sem ganhar venda universal, carteira geral (`clientsFor === []`) ou edição de Taxa Nine. Pacotes mistos exibem projeção estritamente própria (valor individual próprio, cliente do acordo, documentos que abrangem a apresentação), bloqueando irmãos, preços/comissões alheios, documentos privativos, URL direta `#show/<irmao>` e comandos diretos. Corrigida também paridade de artista externo em `summaryView`/`agendaView` (eliminação de lookup inseguro `ROLES[ui.role].artist`) e ocultação completa de equipes não participantes por `financeTeamId`/`productionTeamId`. | `domain.mjs`, `teams.mjs`, `views.mjs`, `app.mjs`, `ux03b-views.mjs` | `ux03b-refinement-b.test.mjs` (B3 matriz completa de papéis/negativos), `ux03b-refinement-b.browser.test.mjs` (B3 + axe) | [`b3-comercial-externo-1440.png`](evidence/ux03b-refinement/b3-comercial-externo-1440.png), [`b3-comercial-externo-ficha-1440.png`](evidence/ux03b-refinement/b3-comercial-externo-ficha-1440.png) — **Concluído** |
| **B4 / H11** | Harmonização do shell comum em todas as 9 rotas (`Início`, `Agenda`, `Comercial`, `Produção`, `Financeiro`, `Artistas`, `Equipes`, `Pessoas`, `Notificações`) e fichas: `html { scrollbar-gutter: stable; }`, regras unificadas em `body.r1-shell` para `.topbar`, `.brand`, `.top-nav`, `.nav-link`, `#main.wrap` e faixa única `.ux3-shell-lab` (com seletor de contexto, `Trocar usuário` e `Reiniciar demonstração` consistentes em todas as rotas), preservando o conteúdo e a densidade aprovada de cada setor. Medição programática confirmou deslocamento ≤ 2px em todas as 9 rotas em `1440×900`, `1366×680`, `390×844` e `320×640`, sem overflow horizontal. | `ux03b.css`, `app.mjs` | `ux03b-refinement-b.browser.test.mjs` (B4 9 rotas × 4 viewports) | [`b4-shell-agenda-1440.png`](evidence/ux03b-refinement/b4-shell-agenda-1440.png), [`b4-shell-financeiro-1440.png`](evidence/ux03b-refinement/b4-shell-financeiro-1440.png), [`b4-shell-mobile-390.png`](evidence/ux03b-refinement/b4-shell-mobile-390.png) — **Concluído** |
| **B5 / H12** | Hierarquia visual explícita na Central de Avisos (`#notificacoes`): não lidas (`.is-unread` com ponto, barra lateral verde, título mais forte e fundo `#f4f9ec`), lidas ainda pendentes (`.is-read.is-pending` com superfície suave `#fafbf8`, tag `Lida`, badge `Pendente` e CTA contextual evidente `.ux3-notice-cta` apontando ao registro canônico) e lidas informativas/resolvidas (`.is-read.is-quiet` discreto `#f6f7f4` com contraste WCAG AA). Marcar todas como lidas zera `não lidas` sem alterar `pendências` nem mutar o domínio; resolver o fato real (ex.: confirmar sinal ou entregar produção) atualiza automaticamente a contagem na central e no Início. Também filtrado o escopo de sinais de irmãos em pacotes mistos nas notificações externas. | `ux03b-views.mjs`, `ux03b.css` | `ux03b-refinement-b.test.mjs` (B5), `ux03b-refinement-b.browser.test.mjs` (B5 + axe) | [`b5-notificacoes-lidas-pendentes-1440.png`](evidence/ux03b-refinement/b5-notificacoes-lidas-pendentes-1440.png) — **Concluído** |

---

## 4. Artefatos Offline Determinísticos (2x) e Isolamento

Gerados pelos scripts oficiais `npm run build:offline` e `npm run build:offline:demo` em duas execuções consecutivas sobre o código final (registro completo em [`reviews/evidence/ux03b-refinement/hashes-sha256.txt`](evidence/ux03b-refinement/hashes-sha256.txt)):

| Artefato | Tamanho | SHA-256 (Rodada 1 = Rodada 2) | Determinístico 2x | Isolamento & Abertura Offline |
|---|---|---|---|---|
| `prototype/offline/nine-shows-p03-r1.html` (técnico) | `1.249.836 bytes` | `B2CD6AB3810AC6ABC9AB7D8778AE4BC6B7C2F4B05803A15B72EE59CFC0D9CD0A` | **Sim (match exato)** | Verificado: zero referências externas, zero tokens HO05 (`DJ Aimi`, `DJ Alexia`, `DJ Keevin`, `Guilherme Duarte`, `Baile Horizonte`, etc.), abertura offline 100% operacional. |
| `prototype/offline/nine-shows-demo-ho05.html` (HO05) | `1.283.754 bytes` | `4DFE8A63CCA011B7B3805BE3CD9031B022FE3057C39118055283335AB17A24B5` | **Sim (match exato)** | Verificado: armazenamento isolado (`HO05_STORAGE`), upgrade v3 (`0cb8ccd1`) → v4 e v4 (`e5e88de`) → v4 sem reset, abertura offline 100% operacional. |

---

## 5. Resultados Reais Executados (Regressão Completa Final)

**Ambiente de execução:** `Microsoft Windows NT 10.0.22631.0` · `Node.js v22.23.5` · `npm 10.9.9` · `Playwright 1.58.2` (Chromium offline) · `axe-core 4.11.1` · `esbuild 0.28.2`.

| Comando executado (`prototype/`) | Resultado | Contagem real | Duração | Log UTF-8 |
|---|---|---|---|---|
| `npm run build:offline` + `npm run build:offline:demo` (2x) | **PASS (`0`)** | 2/2 builds determinísticos (hashes idênticos) | ~2s | [`hashes-sha256.txt`](evidence/ux03b-refinement/hashes-sha256.txt) |
| `npm test` | **PASS (`0`)** | **169 / 169 PASS** (0 fail, 0 skipped; +11 sobre baseline 158) | `9.91s` | [`log-unit.txt`](evidence/ux03b-refinement/log-unit.txt) |
| `npm run test:browser` | **PASS (`0`)** | **141 / 141 PASS** (0 fail, 0 skipped; +9 sobre baseline 132) | `452.36s` | [`log-browser.txt`](evidence/ux03b-refinement/log-browser.txt) |
| `npm run test:a11y` | **PASS (`0`)** | **108 / 108 visões PASS · 0 violações WCAG 2.1 AA** | incluído na rodada | [`log-a11y.txt`](evidence/ux03b-refinement/log-a11y.txt) |
| `P03_EVIDENCE=<scratch> npm run evidence` | **PASS (`0`)** | **92 / 92 avaliações PASS · 0 violações** | incluído na rodada | [`log-evidence.txt`](evidence/ux03b-refinement/log-evidence.txt) |
| `npm run test:pdf` | **PASS (`0`)** | **3 / 3 PDFs PASS** (`demonstrativo-artista` 1 pág. 4139 B, `demonstrativo-longo` 5 pág. 24007 B, `veredas-r1` 1 pág. 4560 B) | incluído na rodada | [`log-pdf.txt`](evidence/ux03b-refinement/log-pdf.txt) |

**Evidências adicionais preservadas no diretório próprio `reviews/evidence/ux03b-refinement/`:**
- [`log-repro-before-fix.txt`](evidence/ux03b-refinement/log-repro-before-fix.txt) (reprodução pré-correção na base `e5e88de` com 6 falhas comprovadas)
- [`log-checkpoint-a.txt`](evidence/ux03b-refinement/log-checkpoint-a.txt) (evidência focal publicada no Checkpoint A)
- 9 screenshots representativas de B1–B5 (desktop `1440×900` e mobile `390×844`), todas inspecionadas visualmente antes do encerramento.

---

## 6. Ajustes Justificados em Asserções Legadas

Nenhuma cobertura financeira, de segurança ou de histórico foi removida. Os ajustes em testes existentes limitaram-se estritamente aos comportamentos substituídos por aceites explícitos do operador (14/12/2026):

| Arquivo de teste | Alteração realizada | Justificativa contratual |
|---|---|---|
| `pf.test.mjs`, `pf-fix.test.mjs`, `pf-integrated.test.mjs`, `pf-fix.browser.test.mjs` | Removidas asserções que exigiam classificação manual (`Definir tipo` / `'unknown'`) ou criação de novo custo com `costCategory: 'external'` em fluxo ordinário; preservadas integralmente todas as asserções de exclusão histórica de terceiros, cálculos centavo a centavo, pagamentos e fechamento/PDF. | **A4 / H07** (remoção de `Definir tipo`, classificação obrigatória e novo custo pago pelo contratante). |
| `pf-team-settlement.browser.test.mjs`, `ux03b-integration.browser.test.mjs` | Atualizados seletores de rótulo dos botões de repasse de `"Confirmar repasse recebido"` / `"Registrar repasse realizado"` / `"Repassar para ..."` para os rótulos explícitos `"Registrar entrada recebida"` e `"Registrar saída realizada"` (mantendo 100% das asserções de saldos, parciais, D05.5 e total comercial). | **B1 / H06 & H08** (rótulos direcionais explícitos aprovados). |
| `ux03b-t03-fees.test.mjs`, `ux03b-integration.browser.test.mjs` | Atualizada a asserção de lista inicial da aba `Taxas de equipes`: em vez de ocultar isentos para ficar vazia, agora valida que isentos aparecem com status `Isento`, `totals.openCount === 0`, `totals.due === 0n` e filtro `Em aberto` vazio. | **B2 / H09** (central compacta listando todos os Shows externos participantes, inclusive isentos). |

---

## 7. Inspeção Visual e Ajustes Aplicados

Todas as 9 capturas em `reviews/evidence/ux03b-refinement/` foram inspecionadas diretamente. A auditoria visual + `axe-core` identificou e corrigiu 3 refinamentos concretos antes da rodada final:
1. **Contraste WCAG AA em repasse desfeito (`.r-transfer-row.is-voided`):** `axe-core` sinalizou contraste insuficiente com `opacity: 0.7`; substituído por cor sólida `#4f594d` em superfície `#f6f7f4` com tachado apenas no valor (`.r-transfer-amt`), zerando violações WCAG 2.1 AA.
2. **Alinhamento superior da primeira linha na central de taxas:** removida a margem superior herdada de `.item:first-of-type` dentro de `[data-team-fees-panel]` para eliminar o vão/filete superior sobressalente.
3. **Alinhamento do shell global em 9 rotas × 4 viewports:** inspeção comparativa de `b4-shell-agenda-1440.png`, `b4-shell-financeiro-1440.png`, `b2-taxas-central-1440.png`, `b5-notificacoes-lidas-pendentes-1440.png` e `b4-shell-mobile-390.png` confirmou posição idêntica (≤ 2px) da marca, menu, sino, perfil, barra de contexto e ações em todos os setores.

---

## 8. Limitações Explícitas, Recortes Não Homologados e Próximos Passos

1. **Política de fechamento externo com Taxa Nine declarada e ainda não conferida pela Nine (D05.5 / R01):**
   - Taxa Nine em aberto (`remainingToInform > 0`), excedente (`excess > 0`) ou titular divergente (`divergentConfirmed > 0`) bloqueiam o fechamento externo.
   - Quando a equipe externa já declarou o pagamento integral ocorrido (`remainingToInform === 0`, `declaredPending > 0`, aguardando conferência pela Nine), o protótipo **não inventa trava universal de aprovação prévia da Nine nem rotula como `"Quitado/Confirmado"`**: registra explicitamente `teamFeeAwaitingNineConfirmation` e `teamFeeStatus: 'declared'` no estado/snapshot. A decisão normativa sobre se esse estado deve ou não impedir o fechamento externo permanece **recorte não homologado** para avaliação humana.
2. **Renderização raster de PDF no host Windows:**
   - Poppler (`pdfinfo` / `pdftoppm`) não está instalado neste host Windows (`test:pdf` validou 100% da estrutura PDF 1.4, contagem de páginas, margens, centavos, acentuação PT-BR e privacidade via parser estrutural nativo; rasterização visual de PDF em PNG não foi executada por ausência da ferramenta no host).
3. **Escopo de laboratório preservado:**
   - Login, seleção de perfis/contextos, armazenamento local isolado, comprovantes sintéticos e preferências de avisos permanecem 100% simulados (sem autenticação real, envio de e-mail/WhatsApp ou integração bancária).
4. **Próximos passos previstos pelo contrato:**
   - Revisão independente desta entrega pelo ChatGPT e atualização documental na fundação (não alterada por esta branch).
   - Avaliação humana focal por papéis (ADMIN Nine, Financeiro Nine, Gestor externo, Produtor, Artista, Vendedor Nine), estudo D07/NT remanescentes e reconciliação global de E5 antes de qualquer discussão de E6.

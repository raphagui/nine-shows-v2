# Relatório Integrado — Missão V69 (`E0` + `E7.5`)

**Data:** 18/12/2026 BRT · **Branch:** `feature/e7-integrated` · **Base exclusiva:** `4fc9550a984a728eab941e8e7603258cb9744ed1`  
**Referência documental (read-only):** `origin/docs/preproduction-foundation` @ `5615c125f8dd2fe62d00ae715b0dd444b5714f14`  
**Checkpoint `E0`:** `104a299d679eec692162905e8df1fc80355a5c33`  
**Código congelado `E7.5` testado:** `1bcd4c4745ec70444481cd9a50b247c6abefddc1`

> [!IMPORTANT]
> Todos os ensaios ocorreram exclusivamente em **ambiente local sintético** (Node `24.22.3` + MariaDB `12.3.4` descartável). Não houve merge, PR, deploy, acesso à Hostinger, SSH, DNS, R2, SMTP real, Google Agenda, dados reais ou alteração na versão 1.0 (`raphagui/nine-music-shows`). **Homologação humana (`R2.1`, `HO06`), revisão jurídica e certificação de produção continuam pendentes.**

---

## 1. Portão Corretivo `E0` (aprovado antes de iniciar `E7.5`)

| Achado | Causa corrigida | Prova executada |
|---|---|---|
| **E74-R01** (paridade posição e regra vigente) | Extraídos helpers puros canônicos em `src/domain/finance.ts` (`resolveShowEconomicRuleDate`, `resolveShowReceiptAndTransferInputs`), reutilizados por `src/server/finance.ts` e `src/server/reports.ts`. Eliminados fallback `economicTerms[0]` de outro livro, mistura de custos/pagamentos entre equipes e entradas vazias em `computeShowFinancePosition`. Removido `include` desnecessário de campos Pix/notas em `reports.ts`. **Bug real adicional pego pelo teste E0:** `feeDueEntries`/`feeOpenEntries`/`commDueEntries`/`commEstEntries` em `src/domain/reports.ts` usavam `soldActive` e omitiam cancelados com retenção confirmada; corrigidos para `confirmedInSale` (incluindo cancelado somente quando obrigação > 0). | `tests/reports.test.ts` (retenção `1500` de `2000 - 500`, `1050` resolvido) e `tests/e74-http.test.mjs` (`Financeiro ↔ Relatórios ↔ CSV`, `soldDate ≠ showDate`, override explícito `careerRuleId`, zero Pix no payload). |
| **E74-R02** (atribuições e filtros em pacotes) | `src/server/reports.ts` passou a emitir fatias explícitas individualmente (`600` em A, `400` em B, residual sem atribuição em grupo separado, ordem independente por `sort`), e parcelas globais/saldos sem data (`src/domain/reports.ts`) deixaram de ser imputados ao primeiro Show (`showId/artistId = null`, `groupKey = pacote:global`). | `tests/reports.test.ts` (ordem direta e invertida) e `tests/e74-http.test.mjs` (pacote `600/400`, `REFUND` `600/400`, `FINE_RECEIVED` `300` pendente, parcela global `5000` sem artista). |
| **E74-R03** (escopo restrito em pacote misto) | Substituída filtragem `team` permissiva por capacidades distintas (`hasShowFinanceScope`, `hasShowCommercialScope`, `hasShowProductionScope`, `hasFullDealFinanceScope`, `hasFullDealReadScope`). Recebimentos `INTERNAL` da Nine, fatias alheias, parcelas globais e `dealTotalCents` ficam ocultos sem escopo integral/custódia. Ranking `V55` e `G08` preservados. | `tests/e74-http.test.mjs` (`externo` não enxerga Show A, parcela global nem recebimentos `INTERNAL`), `e0-gate.log` (**7/7** `e73-http` + **4/4** `e74-http`). |

---

## 2. Entregas `E7.5`

### 2.1 Notificações internas contextuais (`NT01–05` / `D09.2` / `UX-03B R1`)
- **Migration aditiva `202612180009_e7_5_notifications`** (SHA-256 `ea6f8aa8d606b28565a43e284533ce97082883911e82b54b74b83587496c6e86`; `0001..0008` intocadas bit-a-bit): tabelas `NotificationRead` e `NotificationDelivery` (`EMAIL_MOCK`, `CHECK attempts >= 0`).
- **Domínio e servidor** (`src/domain/notifications.ts`, `src/server/notifications.ts`): derivação ao vivo sob escopo/papéis atuais (sem lembrete de negativo anterior `V55`), dedup multipapel por `eventKey`, separação estrita `lida ≠ resolvida`, resolução real automática ao conferir sinal/entregar/fechar, sanitização do payload `EMAIL_MOCK` (remove valores em `R$`, e-mails, Pix, CPF/CNPJ, tokens), sincronização/retentativa idempotente e transição `SKIPPED_REVOKED` quando acesso é revogado antes do reenvio.
- **Interface** (`src/ui/shell.tsx`, `src/ui/home.tsx`, `src/ui/notifications-page.tsx`, `src/ui/notification-actions.tsx`): sino com contador no cabeçalho, faixa `Ações pendentes` no `/inicio`, página `/notificacoes` com filtros por estado/setor/busca, aviso explícito de modo `EMAIL_MOCK` e responsividade `1440/1024/390/320`.
- **Ajuste responsivo pego na regressão:** `.topbar-right` compactado em `<= 740px` e `<= 360px` para preservar `E70-H01` e zero overflow em `390px`/`320px`.

### 2.2 Preparação sintética `D08` (`scripts/d08-prep.mjs`)
- Pacote lógico versionado `d08-prep-v1` estritamente separado do backup 2.0 e sem qualquer acesso/alteração na 1.x real.
- Dry-run **não mutante e idempotente** (`checksumSha256: 311a770d7eb20beea5098df8198fb257c5fdbaa139b13f4b2b349cd4ad8c50e5`, `dbWritesPerformed: 0`, `forbiddenHits: 0`).
- Detecta `DUPLICATE_EMAIL` (bloqueia ambos os convites), `AMBIGUOUS_ROLE`, homônimos (`Produtora Alfa` x2 sem mescla automática), vínculos ausentes (`Festival Órfão`, `leg-v-999`), preserva conta bloqueada inativa e inventaria dependências de Shows futuros sem impor migração de 2027.

### 2.3 Backup lógico, restauração, storage privado e candidato local
- **`scripts/backup-restore-check.mjs`** (`e75-d08-and-backup.log`): dump SQL lógico (`771.771` bytes, `sha256: 8f84b0674b81bf4e6bdbf201978335c9c3f8f4d6cd55089875a45291a28f90c6`), restauração em banco descartável separado `nine_e7_restore_check` (removido ao final), validação exata de **`49` tabelas / `1.496` linhas**, **`14` snapshots `v1/v2`** (`ShowFinancialClosure`), **`30` anexos privados** (`PRODUCTION_PROOF`: 5, `CONTRACT_SIGNED`: 5, `ARTIST_STATEMENT_PDF`: 14, `SIGNAL_PROOF`: 2, `CONTRACT_DRAFT_PDF`: 4) com SHA-256, e provas negativas `missingDetected: true`, `truncatedDetected: true`, `originUntouched: true`.
- **`scripts/build-candidate.mjs`** (`candidate-manifest.json`): ZIP local reprodutível `nine-shows-v2-e7-5-candidate.zip` (mantido fora do Git, em scratch local) sobre o commit `1bcd4c4745ec70444481cd9a50b247c6abefddc1` — `262` arquivos, `1.774.264` bytes, `archiveSha256: 21acfbd0181587f2f6cee4ce1c5616223e6e67537197f60f37e2a8890dbb53b9`, `contentTreeSha256: ce1dda2c93c75dccb43944957ac6637384511ac3e7638823064efa7eb4564612` (exclui `.env*`, segredos, storage, `node_modules`, `.next`, testes e evidências pesadas).
- **Preflight V48 e rollback ancorado V61:** [E7_5_PREFLIGHT_V61.md](E7_5_PREFLIGHT_V61.md).

---

## 3. Regressão consolidada final (`e75-regressao-final.log`)

- **Banco & DDL (`e75-ddl-and-upgrade.log`):** `db:verify-ddl` x2 (`0001..0009`), sentinela de upgrade `0001..0008 → 0009`, `db:migrate`, `db:status` (`up to date`), `db:diff` (`No difference detected.`), `db:seed` x2.
- **Checks estáticos & build:** `lint` (0 erros/0 warnings), `typecheck` (0 erros), `build` OK (Next.js `16.5.3` Turbopack / Prisma `7.10.1`), `npm audit --omit=dev` (`0 vulnerabilities`).
- **Suítes automatizadas — `95/95` aprovados (`fail=0`):**
  - `test:unit`: **46/46** (incl. `NT01–NT04`, `D08`, `E0` e escala de `1.200` apresentações em `91,2 ms` / `97,8 ms` — motor puro local, não certificação de carga).
  - HTTP: `http.test.mjs` **16/16** + `e72-http` **9/9** + `e73-http` **7/7** + `e74-http` **4/4** + `e75-http` **2/2** = **38/38**.
  - Playwright + Axe WCAG 2.1 AA (`1440/1024/390/320`, 0 violações graves, 0 overflow): `browser` **6/6** + `e72-browser` **2/2** + `e73-browser` **1/1** + `e74-browser` **1/1** + `e75-browser` **1/1** = **11/11**.
  - **Restart Smoke:** sessão opaca, cadastros, Produção, Financeiro, `PRODUCTION_PROOF`, `CONTRACT_DRAFT_PDF` e `ARTIST_STATEMENT_PDF` preservados após reinício.
- **Inspeção visual:** `E75-inicio-financeiro-1440.png`, `E75-notificacoes-1440.png`, `E75-notificacoes-390.png` e `E75-notificacoes-admin-1440.png` abertas e revisadas — paleta Nine preservada (`#f3f4ef`, `#202820`, `#d4f477`, `#315c40`, `#eaf2e6`), sino/badge legíveis e zero defeitos visuais. (Volume de 72 itens na listagem decorre do acúmulo sintético das 5 suítes HTTP no mesmo banco.)

---

## 4. Matriz de transferência e delta `E7.0 → E7.5`

| Ciclo | Escopo entregue | Migration | Estado técnico | Pendência humana / E8 |
|---|---|---|---|---|
| **E7.0** | Identidade, RBAC, carteiras, revogação, auditoria, `G08` | `0001..0003` | Verde (`16/16` + `6/6`) | Homologação agrupada `HO06` |
| **E7.1** | Agenda, Comercial, Novo Show, pacotes, sinal/contrato, D+7/D+8, `S82` | `0004` | Verde (HTTP/Browser) | `HO06` + `R2.1` |
| **E7.2 + B-fix** | Produção R2, comprovantes privados por `ownerTeamId`, Contratos R4/PDF | `0005..0006` | Verde (`9/9` + `2/2`) | Revisão jurídica contratos + `HO06` |
| **E7.3 + C-fix + D0** | Financeiro, `D04`, `PF-H12`, `ADV17`, `RF-04`, `T03`, `v1→v2`, PDF Artista | `0007..0008` | Verde (`7/7` + `1/1`) | `HO06` Financeiro |
| **E7.4 + E0** | Relatórios `UX-04 R3` (`M01–M32`), `V55`, paridade canônica, fatias `600/400`, escopo restrito | — | Verde (`4/4` + `1/1` + unit) | Propostas `M14`/`M30`; PDF gerencial fora do escopo |
| **E7.5** | Notificações `NT01–05` (`EMAIL_MOCK`), `D08` dry-run, backup/restore/storage, candidato ZIP, preflight `V61` | `0009` | Verde (`2/2` + `1/1` + D08 + restore) | `SMTP`/R2 reais, `D08` gestão, `V48`/`V61` E8 |

---

## 5. Roteiro humano agrupado por papel (estilo `HO06`, base sintética separada)

> Usar base de demonstração sintética separada e reversível, sem dados reais (credenciais apenas por canal local seguro, nunca no repositório). Marcar cada tarefa como **Concluído / Com ajuda / Não concluído** + observação livre (desktop e celular).

| Papel | Tarefa / Objetivo | Resultado esperado |
|---|---|---|
| **ADMIN Nine** | Criar artista/equipe, revisar catálogo de modelos de contrato, conferir `/relatorios` (`full` vs `all`), testar `/notificacoes` e revisar um relatório `D08` sintético. | Enxerga visão institucional, homônimos/duplicidades sinalizados sem mescla automática e zero vazamento de Pix em relatórios. |
| **Vendedor** | Criar negociação nova (e pacote), registrar sinal/contrato, consultar ranking `V55` e `Minhas comissões` em `/relatorios` e conferir sino `/notificacoes`. | Vê apenas carteira própria, ranking agregado sem clientes/IDs alheios e consegue chegar à ficha pelo sino. |
| **Produtor** | Abrir Show atribuído, lançar custo/equipe com comprovante opcional e entregar prestação. | Não vê valores comerciais/comissões/Fee; entrega gera ação pendente ao Financeiro. |
| **Financeiro** | Conferir sinal, receber parcela, pagar custo/Pix (observando divergência se houver), fechar v1 e abrir revisão v2; testar `Marcar lida` vs resolver fato em `/notificacoes`. | Marcar lida não encerra pendência; resolver o fato encerra; PDF v1 preservado na revisão v2. |
| **Artista** | Verificar `/agenda`, informar/remover indisponibilidade própria e baixar demonstrativo fechado PDF em `/inicio` ou `/notificacoes`. | Vê apenas próprios Shows e participação; não acessa Comercial, Financeiro ou clientes. |
| **Equipe externa** | Operar Show próprio em `/comercial` ou `/financeiro`, informar Taxa Nine e validar bloqueio em Show/pacote da Nine. | Autonomia na própria operação; bloqueio de auto-isenção de taxa e de leitura de pacotes/recibos internos da Nine. |

---

## 6. Dúvidas materiais e decisões abertas agrupadas (para decisão futura)

1. **Política de notificações e e-mail real (`NT02–NT03`):** destinatários exatos por papel, frequência/resumo diário, preferências por usuário, fornecedor SMTP (SPF/DKIM) e política de retenção — hoje apenas `EMAIL_MOCK` local conservador.
2. **Contrato de migração `D08` com gestão:** corte único vs piloto gradual, seleção eventual de Shows de 2027, compatibilidade segura de hash de senha vs convite pós-aprovação ADMIN, acervo histórico read-only, autorização de exportador read-only na 1.x e plano de transição de `shows.ninemusic.com.br`.
3. **Homologação e jurídico:** execução do roteiro `HO06` com colegas por setor, validação pendente `R2.1`, revisão jurídica das 21 cláusulas/6 modelos contratuais e avaliação formal das propostas `M14`/`M30` nos Relatórios.
4. **Infraestrutura experimental `E8` (`V48`/`V61`):** aprovação específica para provisionar ambiente isolado HTTPS na Hostinger, banco MariaDB exclusivo, storage privado/R2, backup automatizado, segurança/LGPD e teste real de carga antes de qualquer dado real.
5. **UX fina observada:** paginação/agrupamento visual em `/notificacoes` caso acumule dezenas de avisos (na suíte de laboratório há 72 registros sintéticos); avaliação ergonômica mobile de rolagem interna de tabelas nos Relatórios.

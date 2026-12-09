# Relatório de Entrega — Missão PF01–06 (Produção R2/R2.1, Financeiro UX-01-A, HARM-H01 e Demonstração Interna HO05)

## 1. Identificação, Linha de Base e Governança

| Campo | Valor |
|---|---|
| Repositório | `raphagui/nine-shows-v2` |
| Fundação documental | `docs/preproduction-foundation` @ `abb9c361734f9df54556dc74cea6d31ce8dc00a8` |
| Base funcional exclusiva | `0ba68f7e4aaea3d9262d4b3cefa0633f2272cd50` (`prototype/e5-ux02a-harmonia-fix`) |
| Branch alvo | `prototype/e5-ux02b-production-finance` |
| Status | **Evidências técnicas e visuais concluídas — pendente de homologação humana** |

**Escopo e limites respeitados:**
- Reutilização direta dos componentes HTML/CSS aprovados de Produção R2 (`NINE_UX_STUDY_02_B_R2.html`), R2.1 (`NINE_UX_STUDY_02_B_R2_1.html`) e Financeiro UX-01-A (`NINE_UX_STUDY_01_A.html`), sem redesign livre.
- Preservação integral da Harmonia Comercial, Novo Show, Agenda, Financeiro e suítes de regressão P01–P03-R1.
- Nenhum PR, merge, deploy, acesso à 1.x (`raphagui/nine-music-shows`), importação de dados produtivos ou antecipação de UX-03B.
- Padrões de diálogo nativo (`<dialog>` com contenção de rolagem), cópia acessível com fallback e semântica de modais alinhados às orientações do Modern Web Guidance.

---

## 2. Artefatos Offline Determinísticos

Ambos os artefatos utilizam o mesmo motor e os mesmos componentes de UI, diferindo apenas no modo de ambiente (`data-demo="ho05"`), dados iniciais, rótulo visível e chaves isoladas de armazenamento (`localStorage`/`sessionStorage`).

| Edição | Caminho | SHA-256 (2 execuções consecutivas idênticas) | CR (`\r`) | Refs. externas |
|---|---|---|---|---|
| Técnica P03-R1 | `prototype/offline/nine-shows-p03-r1.html` | `C67423CE5118D8FCC6D8BE07FEFE7651CD1EDA455C1F13137F265E2FE07877EB` | `0` | `0` |
| Demonstração interna HO05 | `prototype/offline/nine-shows-demo-ho05.html` | `DE11E8D4E6AD50DB1B9DCCA58B8F2A9EE6ADA6BA8758A1A69D8ECC2D485837DE` | `0` | `0` |

Log determinístico: `reviews/evidence/ux02b-pf/logs/build-offline.log`.

---

## 3. Matriz Consolidada de Cobertura e Rastreabilidade

| Item | Antes (base `0ba68f7`) | Depois (`prototype/e5-ux02b-production-finance`) | Arquivos principais | Testes executados | Limites conhecidos |
|---|---|---|---|---|---|
| **PF01** — Produção R2 (lista, detalhe, navegação, acesso e cabeçalho Harmonia) | Lista tabular legada P02, formulários inline `<details>`, sem cabeçalho unificado `.r1-page` em Produção | Lista e detalhe R2 completos (3 métricas, filtros, linhas clicáveis `.p-showrow`, layout 2 colunas com lateral sticky, transição Harmonia e controle de acesso por papel) | `prototype/src/production-views.mjs`, `prototype/src/ux01.css`, `prototype/src/app.mjs` | `pf.test.mjs` (TPF01), `pf.browser.test.mjs` (TPF01–04), `harmonia.browser.test.mjs` (HARM-01), `production.browser.test.mjs` | — |
| **PF02** — Modais compartilhados de profissional/despesa, busca com homônimos e criação atômica | Popup secundário separado de cadastro (`Cadastrar novo profissional`) que gravava perfil antes de salvar o lançamento | Modal único R2 compartilhado entre Produção e Financeiro; busca sem resultados falsos com desambiguação de homônimos (`É outra pessoa com esse nome`), criação atômica + idempotência por `requestId` (zero órfãos em erro/cancelamento); despesa avulsa sem cadastro obrigatório + opção `Salvar destinatário para reutilizar` | `prototype/src/production.mjs`, `prototype/src/production-views.mjs`, `prototype/src/app.mjs` | `pf.test.mjs` (TPF02), `pf.browser.test.mjs`, `production.browser.test.mjs` (A4/A5, B1–B3, B10) | — |
| **PF03** — Pix, terceiro recebedor, divergência e comprovantes | Sem distinção explícita entre ajuste pontual e atualização cadastral; sem alerta de divergência no Financeiro; comprovante oculto em bloco secundário | Terceiro recebedor sem alterar o Pix do profissional; ajuste pontual vs `Atualizar também o cadastro para próximos Shows`; alerta de divergência em Produção e no Financeiro (`No lançamento` vs `Cadastro atual` com botões de cópia separados e fallback de seleção); comprovante visível (`.p-proof-input`), opcional e sem vazamento para artista | `prototype/src/production.mjs`, `prototype/src/production-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs` | `pf.test.mjs` (TPF03), `pf.browser.test.mjs`, `production.browser.test.mjs` (S72, A6, B1–B8) | — |
| **PF04** — Custos, branco vs zero, preservação de classificação, reaproveitamento e entrega imutável | Classificação técnica exposta ou perdida em edição; entrega inline simples | `Finalidade no Show` removida da Produção preservando `classifications` prévias; novas despesas entram como `unknown`; branco (`null`) distinto de `0`; reaproveitamento parcial sem/com valores; entrega imutável com complemento pelo Financeiro sem reabrir Produção | `prototype/src/production.mjs`, `prototype/src/production-views.mjs` | `pf.test.mjs` (TPF04), `pf.browser.test.mjs`, `production.browser.test.mjs` (S67, B10) | — |
| **R2.1 B-H07** — Histórico ordenado por timestamp | Ordenação dependente da ordem de inserção entre Comercial e Produção | Ordenação autoritativa por `Date.parse(at)` no modal `Consultar histórico` e na visão de histórico | `prototype/src/production-views.mjs` | `pf.browser.test.mjs` (TPF01–04) | — |
| **R2.1 B-H08** — Estado amigável de reaproveitamento esgotado | Modal deixava botão de adicionar ativo ou sem orientação clara quando todos já estavam na equipe | Mensagem explícita quando todos os profissionais do Show anterior já constam na equipe + apenas ação `Fechar` | `prototype/src/production-views.mjs` | `pf.browser.test.mjs` (TPF01–04) | — |
| **R2.1 B-H09** — Conferência positiva pré-entrega sem bloqueio | Entrega direta sem resumo prévio de itens sem pagamento/comprovante | Modal `Entregar ao Financeiro` exibe resumo e bloco `Vale conferir antes de entregar` (dados de pagamento/comprovantes faltantes) sem bloquear `Confirmar entrega` | `prototype/src/production-views.mjs` | `pf.browser.test.mjs` (TPF01–04) | — |
| **PF05** — Fee Nine Shows e Comissão do Vendedor Responsável (UX-01-A `changePct`) | Modal `rate` oferecia seletor livre de credor (`select[name="creditor"]`) e não mostrava cálculo prévio em R$ | Removido seletor livre de credor; rejeição defensiva de `input.creditor` em `reviseSection('rate')`; resolução canônica (`nine-organization` para Fee; `roleBeneficiaries`/`ROLES[owner].beneficiaryId` para Comissão); preservação de credor histórico já registrado; prévia ao vivo `<output data-rate-preview>` sobre base original de cachê; `0%` distinto de vazio; externo sem obrigação presumida | `prototype/src/domain.mjs`, `prototype/src/production.mjs`, `prototype/src/r1-agreement.mjs`, `prototype/src/settlement-views.mjs`, `prototype/src/r1-finance.mjs`, `prototype/src/app.mjs` | `pf.test.mjs` (TPF05), `pf.browser.test.mjs` (TPF05), `settlement.test.mjs`, `r1.test.mjs` | Política de taxa externa e nomenclatura final seguem abertas (U3-H07/H09) |
| **PF06** — Regressão integral P01–P03-R1 / Harmonia / Financeiro UX-01-A | Baseline `0ba68f7` | Todas as suítes unitárias, de navegador, acessibilidade e evidência preservadas com zero regressões | Todos os módulos e suítes em `prototype/tests/` | `npm test`, `npm run test:browser`, `npm run test:a11y`, `npm run evidence` | `pdfinfo` ausente no host Windows (seção 5) |
| **HARM-H01** — Aviso contextual e atalho para reajuste de parcelas em `Editar negociação` | Alterar valor total com parcelas existentes não destacava saldo sem parcela nem oferecia atalho junto ao total | Aviso contextual junto ao total revisado indicando saldo sem previsão (R$) ou excesso (âmbar), com botão `Revisar parcelas nesta edição` que abre o bloco preservando o rascunho sem redistribuir automaticamente nem bloquear planos parciais | `prototype/src/views.mjs`, `prototype/src/styles.css`, `prototype/src/app.mjs` | `pf.browser.test.mjs` (HARM-H01), `harmonia.browser.test.mjs` | — |
| **PF-D01** — Demonstração interna HO05 | Inexistente (apenas fixtures técnicas sintéticas) | Artefato offline dedicado `prototype/offline/nine-shows-demo-ho05.html` usando o mesmo motor/componentes, com artistas/carreiras/mínimos/papéis nominais autorizados HO05, pacote `Jhow + DJ Aimi` R$ 13.000 D+1 (18/12/2026), clientes/locais/Pix fictícios, rótulo visível `Demonstração interna — dados de ensaio` e armazenamento/reset isolados (`nine-shows-demo-ho05-state-v1`) | `prototype/src/ho05-demo.mjs`, `prototype/src/domain.mjs`, `prototype/src/views.mjs`, `prototype/src/app.mjs`, `prototype/scripts/build-offline.mjs`, `prototype/package.json` | `pf.test.mjs` (PF-D01), `pf.browser.test.mjs` (PF-D01) | Rider de camarim mantido separado apenas como dado de referência (`camarimRider`); Matheus Alves sem login (UX-03B) |

---

## 4. Logs Reais de Testes e Verificações

Todos os logs completos estão persistidos em `reviews/evidence/ux02b-pf/logs/`:

| Verificação | Comando | Resultado | Log real |
|---|---|---|---|
| Builds determinísticos (2× técnico + 2× HO05) | `npm run build:offline` / `npm run build:offline:demo` | **PASS** (hashes idênticos, 0 CR, 0 refs externas) | `reviews/evidence/ux02b-pf/logs/build-offline.log` |
| Suíte unitária completa (13 arquivos, incl. `pf.test.mjs`) | `npm test` | **121/121 PASS** (0 falhas) | `reviews/evidence/ux02b-pf/logs/unit-test.log` |
| Suíte de navegador completa (9 arquivos, incl. `pf.browser.test.mjs`) | `npm run test:browser` | **106/106 PASS** (0 falhas) | `reviews/evidence/ux02b-pf/logs/browser-test.log` |
| Auditoria de acessibilidade (axe-core, 4 viewports: 1440/1024/390/320 px) | `npm run test:a11y` | **PASS — 0 violações** (`incomplete` registrados no log) | `reviews/evidence/ux02b-pf/logs/a11y-test.log` |
| Evidência de acerto financeiro (92 avaliações, 4 viewports) | `npm run evidence` | **PASS — 92 avaliações, 0 violações** | `reviews/evidence/ux02b-pf/logs/evidence.log` |
| Checagem de layout e overflow (técnico + HO05, 1440/1024/390/320 px) | `capture-ux02b-pf-evidence.mjs` | **12/12 PASS (`overflow=0`)** | `reviews/evidence/ux02b-pf/logs/visual-layout-check.log` |
| Inspeção externa de PDF (`pdfinfo`) | `npm run test:pdf` | **LIMITAÇÃO DE AMBIENTE** (`spawnSync pdfinfo ENOENT`) | `reviews/evidence/ux02b-pf/logs/pdf-test.log` |

---

## 5. Evidências Visuais Comparativas

Capturas focais inspecionadas visualmente em `reviews/evidence/ux02b-pf/`:

- **Produção R2/R2.1 (desktop 1440 px e mobile 390 px):**
  - `01-producao-lista-1440.png`, `01-producao-lista-390.png` — Lista R2, métricas, filtros, horários D+1 e cabeçalho unificado.
  - `02-producao-detalhe-1440.png`, `02-producao-detalhe-390.png` — Detalhe R2 2 colunas, equipe com aviso de divergência cadastral, despesas e bloco de prestação.
  - `03-modal-profissional-busca-1440.png` — Modal R2 de profissional com busca e opção explícita de cadastro novo.
  - `04-modal-despesa-producao-1440.png` — Modal R2 de despesa em Produção (sem `Finalidade no Show`, comprovante visível).
  - `05-modal-entrega-bh09-1440.png` — Modal R2.1 B-H09 com conferência positiva pré-entrega sem bloqueio.
- **Financeiro UX-01-A preservado + divergência Pix + taxas:**
  - `06-financeiro-divergencia-pix-1440.png` — Ficha financeira com bloco `No lançamento` vs `Cadastro atual`, alerta e botões de cópia separados.
  - `07-financeiro-taxa-ux01a-1440.png` — Modal `Ajustar Fee` sem credor livre, exibindo `Nine Shows` e cálculo ao vivo em R$.
- **HARM-H01:**
  - `08-harm-h01-aviso-parcelas-1440.png` — Aviso contextual junto ao total revisado (`R$ 11.000,00`, saldo sem previsão `R$ 1.500,00`) + atalho `Revisar parcelas nesta edição`.
- **PF-D01 Demonstração interna HO05:**
  - `09-demo-ho05-producao-1440.png`, `10-demo-ho05-producao-390.png` — Ficha `Baile Horizonte (Ensaio)` · `DJ Aimi` sob o perfil `Pizza`, com rótulo `Demonstração interna — dados de ensaio` e `Reiniciar demonstração`.
  - `10-demo-ho05-artistas-1440.png` — Catálogo de artistas HO05 (`DJ Aimi`, `DJ Alexia`, `Jhow`, `DJ Keevin`) sob o perfil `Guilherme Duarte · ADMIN Nine`.

---

## 6. Limites Conhecidos e Lacunas Registradas

1. **Rider Técnico vs Rider de Camarim (HO04/HO05):** nos dados da demonstração HO05, `rider` (técnico) e `camarimRider` (camarim) são armazenados de forma estritamente independente, sem fusão de conteúdo. A UI/domínio dedicada ao rider de camarim (visualização, edição contextual e histórico próprio em Novo Show, ficha e Produção) não foi ampliada nesta missão e permanece registrada como lacuna para ciclo autorizado posterior.
2. **Permissões externas e multi-papel (UX-03B):** não foram criados logins ou permissões para gestores externos; `Matheus Alves` figura apenas como referência de gestão/produção/financeiro externo de `DJ Alexia` nos dados e notas do ensaio. Políticas em aberto (U3-H07/H09, RF-04, C5 e correção definitiva de G1) seguem preservadas fora desta rodada.
3. **Utilitário `pdfinfo` no ambiente Windows:** `npm run test:pdf` falhou exclusivamente por ausência do binário `pdfinfo` no host (`ENOENT`), registrado em `reviews/evidence/ux02b-pf/logs/pdf-test.log`. A geração dos bytes do PDF e o download no navegador permanecem validados em `settlement.test.mjs` e `settlement.browser.test.mjs`.
4. **Itens `incomplete` do axe-core:** a auditoria obteve **0 violações** em todos os viewports, mantendo apenas alertas `incomplete` conhecidos de contraste sobre camadas de modal/popover e `aria-valid-attr-value` em menus popover legados (registrados integralmente em `a11y-test.log` e `evidence.log`).
5. **Homologação humana:** este relatório documenta evidência técnica e visual automatizada; não substitui nem declara homologação humana.

---

## 7. Roteiro Curto de Avaliação Humana

1. **Produção R2/R2.1 (`prototype/offline/nine-shows-p03-r1.html`):** selecionar `Lia Nascimento · Produtora` -> abrir `Produção` -> clicar em `Festival Aurora` -> testar `Adicionar profissional` (busca, homônimo e ajuste pontual de Pix sem marcar atualização de cadastro), `Adicionar despesa` (sem `Finalidade no Show`, comprovante visível), `Reaproveitar equipe` (inclusive estado esgotado B-H08), `Consultar histórico` (B-H07) e `Entregar ao Financeiro` (B-H09).
2. **Financeiro UX-01-A (`prototype/offline/nine-shows-p03-r1.html`):** trocar para `Dani Lopes · Financeiro` -> abrir `Festival Aurora` (aba `Pagamentos`) e conferir o alerta de divergência Pix com cópia separada -> abrir `Noite de Veredas` e clicar em `10% ✎` em `Fee sobre cachê` e `Comissão de venda`, confirmando ausência de seletor livre de credor e prévia ao vivo em R$.
3. **HARM-H01 (`prototype/offline/nine-shows-p03-r1.html`):** em `Comercial`, abrir um Show com parcelas combinadas -> `Editar negociação` -> alterar o valor total -> verificar o aviso de saldo sem previsão e clicar em `Revisar parcelas nesta edição` (conferindo que valores/datas do rascunho são preservados sem redistribuição automática).
4. **Demonstração interna HO05 (`prototype/offline/nine-shows-demo-ho05.html`):** abrir o arquivo offline separado -> confirmar o rótulo `Demonstração interna — dados de ensaio` -> navegar `Artistas` (`DJ Aimi`, `DJ Alexia`, `Jhow`, `DJ Keevin`), `Comercial` (alerta abaixo do mínimo em `Showcase Centro` e pacote `Jhow + DJ Aimi` R$ 13.000 D+1 em `18/12/2026`), `Produção` como `Pizza` (`Baile Horizonte`) e `Financeiro` como `Bruno Cardoso` -> testar `Reiniciar demonstração` confirmando que o estado da edição técnica não é afetado.

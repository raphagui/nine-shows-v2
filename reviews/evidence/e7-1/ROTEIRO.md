# E7.1 | Roteiro de evidências visuais e logs

Branch exclusiva: `feature/e7-1-commercial-agenda` (base `857e69f697f13b5a8678881f9def0d8955feab82`).
Ambiente sintético local: Node `24.22.3 LTS`, Next.js `16.5.3` (produção), Prisma `7.10.1`, MariaDB `12.3.4` descartável em loopback (`127.0.0.1:33307`, modo portable com guardas equivalentes ao Docker em `src/server/synthetic-db.mjs`), Chromium real via Playwright e auditoria `axe-core` (`wcag2a`, `wcag2aa`, `wcag21aa`).

## 1. Logs verificáveis

| Arquivo | Escopo comprovado |
| --- | --- |
| `A-ddl-e-engine.log` | Ensaio SQL do zero (`db:verify-ddl` + rejeições CHECK `errno 4025` + repetição idempotente), upgrade Prisma Migrate `E7.0 (0001..0003) → E7.1 (0004)` com preservação de sentinelas, `db:migrate` do zero (4 migrations), `db:status` (`up to date`), `db:diff` (`No difference detected`) e `db:seed` (2 execuções idempotentes). |
| `A-validacao.log` | Checkpoint A: `npm run generate`, `npm run test:unit` (15/15), `npm run typecheck`, `npm run lint` e `npm run build` com saída 0. |
| `B-validacao.log` | Checkpoint B: `npm run typecheck`, `npm run lint`, `npm run test:unit` e `npm run build` após implementação de todas as telas e modais E7.1 + ajuste H01. |
| `C-referencias.log` | SHA-256 dos quatro estudos visuais aprovados (`NINE_UX_STUDY_02_A_R5_2.html`, `NINE_UX_STUDY_02_A_HARMONIA.html`, `NINE_UX_STUDY_03_B.html`, `NINE_UX_STUDY_01_A.html`) e registro da abertura local em Chromium por HTTP. |
| `C-regressao.log` | Bateria inicial do Checkpoint C (pré-V60): 15 unit + 12 HTTP + 6 Playwright + smoke pós-reinício + `npm audit`. |
| `V60-regressao.log` | Bateria final pós-correções **V60 (E71-R01 a E71-R04)** em base limpa: `db:migrate/status/diff/seed`, `generate`, `lint`, `typecheck`, `test:unit` (17/17), `build`, `test:web` (15/15 HTTP + 6/6 Playwright incluindo E7.0, H01, E7.1, R01–R04, `axe-core` com 0 violações, `verifyLayout` em 1440/1024/390/320 e smoke pós-reinício) e `npm audit` (0 vulnerabilidades). |

## 2. Referências visuais aprovadas (baseline de comparação)

- `ref-UX03B-inicio-1440.png` — Início operacional (`UX-03B R1`, 1440×900).
- `ref-UX01A-artistas-1440.png` — Diretório/ficha de Artistas (`UX-01-A`, 1440×900).
- `ref-R52-agenda-1440.png` / `ref-R52-agenda-semana-1440.png` / `ref-R52-agenda-390.png` — Agenda (`R5.2`, 1440 e 390).
- `ref-R52-comercial-1440.png` — Lista Comercial (`R5.2`, 1440×900).
- `ref-R52-novo-show-1440.png` / `ref-R52-novo-show-390.png` — Novo Show em 5 etapas (`R5.2`, 1440 e 390).
- `ref-Harmonia-ficha-1440.png` / `ref-Harmonia-ficha-390.png` — Ficha Comercial (`Harmonia`, 1440 e 390).
- `ref-Harmonia-modal-negociacao-1440.png` — Modal Editar negociação (`Harmonia`, 1440×900).
- `ref-Harmonia-modal-sinal-1440.png` — Modal Informar sinal (`Harmonia`, 1440×900).

## 3. Capturas comparativas E7.1 (aplicação real)

| Captura | Viewport | Perfil / Tela | Ponto verificado |
| --- | --- | --- | --- |
| `E71-01-inicio-1440.png` | 1440×900 | Comercial · `/inicio` | Métricas reais, próximas apresentações, negociações em andamento, atalho `+ Novo Show`, alinhamento superior e `axe` limpo. |
| `E71-02-agenda-1440.png` | 1440×900 | Comercial · `/agenda` | Calendário mensal (`Dezembro de 2026`), filtro padrão `Ativos (padrão)` (sem misturar cancelados/encerrados em `Sem data comercial definida` — **E71-R04**), alternador `Mês/Semana/Dia/Lista` e painel lateral limpo. |
| `E71-03-comercial-1440.png` | 1440×900 | Comercial · `/comercial` | Sub-abas `Negociações | Clientes | Locais`, 3 indicadores, filtro `Ativas (padrão)`, sem botão manual de expiração (**E71-R01**) e cartões clicáveis com D+1 explícito. |
| `E71-04-novo-show-1440.png` | 1440×900 | Comercial · `/comercial/novo` (topo, scroll 0) | Comparação direta de topo com `ref-R52-novo-show-1440.png`: etapas `01 · Identificação` e `02 · Evento`, sem artista pré-selecionado, botões contextuais `+ Novo cliente`/`+ Novo local` e resumo fixo à direita. |
| `E71-04b-novo-show-valores-1440.png` | 1440×900 | Comercial · `/comercial/novo` (etapa 04 preenchida) | 4 composições comerciais, total live (`R$ 60.000,00`), parcelas numeradas com barra de preenchimento e resumo atualizado com destaque D+1. |
| `E71-05-ficha-1440.png` | 1440×900 | Comercial · `/comercial/[id]` | Ficha Harmonia enxuta (**E71-R04**): 1 ação direta (`Editar data e horário`) + menu contextual `Mais ações ▾` (fecha fora e com `Escape`), mantendo apresentações + `Negociação e valores` acima da dobra. |
| `E71-06-modal-negociacao-harm-h01-1440.png` | 1440×900 | Comercial · Modal `Editar negociação` | Alerta contextual **HARM-H01** exibindo excesso exato (`R$ 10.000,00`) sem alterar parcelas silenciosamente + guarda **PF-H07** contra clique no backdrop. |
| `E71-07-modal-sinal-c01-1440.png` | 1440×900 | Comercial · Modal `Informar sinal` | Desambiguação completa **PAR-H04 / PAR-C01** (`Artista · Evento · Data · Horário · D+1 · Cidade/UF`) e upload opcional de comprovante privado. |
| `E71-08-agenda-390.png` | 390×844 | Comercial · `/agenda` (mobile touch) | Alternador `Mês | Semana | Dia | Lista` integralmente visível sem corte (corrigindo recorte observado na referência 390px) e 0 rolagem horizontal. |
| `E71-09-novo-show-390.png` | 390×844 | Comercial · `/comercial/novo` (mobile) | Etapas empilhadas, controles ≥44px, `font-size: 16px` nos inputs e 0 rolagem horizontal. |
| `E71-10-ficha-390.png` | 390×844 | Comercial · `/comercial/[id]` (mobile) | Cartões de apresentação responsivos com D+1 explícito (`23/12/2026`), ações acessíveis e `axe` limpo. |
| `E71-11-externo-1024.png` | 1024×640 | Vendedor externo · `/comercial` | Isolamento estrito de equipe/carteira (`Encontro das Marés` visível, dados da Equipe Nine ausentes) e 0 rolagem horizontal. |
| `E71-12-mobile-320.png` | 320×680 | Comercial · `/agenda` (viewport estreito) | Legibilidade e zero overflow horizontal mesmo em 320px. |
| `E71-13-artista-1440.png` | 1440×900 | ADMIN · `/artistas/[id]` | Cartão `Referência comercial e rider padrão` (`UX-01-A`) com valor mínimo (`R$ 5.000,00`) e resumo do rider herdado. |

## 4. Capturas de regressão E7.0 preservadas

- `C01-login-1440.png`, `C02-inicio-1440.png`, `C03-pessoas-1440.png`, `C04-contexto-1440.png`, `C05-cadastro-390.png`, `C06-revogacao-1440.png`, `C07-historico-1440.png`, `C08-externo-1024.png`, `C09-acesso-direto-320.png`.

> Nota: todos os testes automatizados, logs e capturas comprovam conformidade técnica no ambiente sintético local e **não** substituem a homologação humana por papel/tarefa.

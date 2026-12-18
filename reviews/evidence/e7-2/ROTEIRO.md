# Roteiro de Evidências · Lote Autorizado A+B (Gate A R01b + E7.2 Produção & Contratos R4)

- **Branch Gate A (preservada intacta):** `feature/e7-1-commercial-agenda` @ `c1df002c788c71035c2aa8bffd99820c9ef286de`
- **Branch cumulativa Lote B:** `feature/e7-integrated` (ramificada de `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Runtime validado:** Node.js `v24.22.3` LTS · MariaDB `12.3.4` sintético descartável · Prisma `7.10.1` · Next.js `16.5.3` · Playwright `1.66.0` + `@axe-core/playwright` `4.11.1`

## 1. Logs de Validação

| Arquivo | Escopo comprovado |
| --- | --- |
| `gate-a-c1df002.log` | Gate A completo em `c1df002c788c71035c2aa8bffd99820c9ef286de` (banco limpo `0001..0004`, `db:status`, `db:diff`, `db:seed` x2, `lint`, `typecheck`, `build`, 19/19 unitários, 16/16 HTTP, 6/6 Playwright/Axe, Restart Smoke, `npm audit` = 0 vulnerabilidades). |
| `e72-ddl-and-upgrade.log` | Validação da Migration `202612180005_e7_2_production_contracts` (migrations `0001..0004` intocadas): `db:verify-ddl` x2 idempotente (incluindo `errno 4025` em 6 novos `CHECK`s SQL), upgrade `0001..0004` + sentinelas → `0005`, `db:status`, `db:diff` (`No difference detected`), deploy limpo `0001..0005` e `prisma generate`. |
| `e72-regressao.log` | Pipeline integrado final em MariaDB limpo: `db:verify-ddl` x2, `db:migrate` (`0001..0005`), `db:status`, `db:diff`, `db:seed` x2, `lint`, `typecheck`, **30/30** `test:unit`, `build`, **31/31** `test:web` (16 HTTP E7.0/E7.1 + 7 HTTP E7.2 + 6 Browser E7.0/E7.1 + 2 Browser E7.2 + Restart Smoke validando persistência de `PRODUCTION_PROOF` e `CONTRACT_DRAFT_PDF`) e `npm audit` (0 vulnerabilidades). |

## 2. Capturas Visuais da Aplicação (`E72-*.png`) e Referências HTML (`ref-*.png`)

| Captura E7.2 | Viewport / Perfil | Referência HTML comparada |
| --- | --- | --- |
| `E72-01-producao-lista-1440.png` | 1440×900 · Produtora (Elisa) · Lista Produção | `ref-ux02b-r2-lista-1440.png` (`UX-02B R2`) |
| `E72-02-producao-ficha-1440.png` | 1440×900 · Produtora (Elisa) · Ficha Produção | `ref-ux02b-r2-ficha-1440.png` (`UX-02B R2`) |
| `E72-03-producao-ficha-1024.png` | 1024×800 · Notebook · Ficha Produção | — |
| `E72-04-producao-ficha-390.png` | 390×844 · Mobile · Ficha Produção (0 overflow, Axe 0) | `ref-ux02b-r2-ficha-390.png` (`UX-02B R2`) |
| `E72-04b-producao-ficha-320.png` | 320×640 · Mobile estreito · Ficha Produção (0 overflow) | — |
| `E72-05-financeiro-handoff-1440.png` | 1440×900 · Financeiro (Ciro) · Passagem ao Financeiro | `ref-ux02b-r2-handoff-1440.png` (`UX-02B R2` + `UX-03B R1`) |
| `E72-06-artista-producao-1440.png` | 1440×900 · Artista (Sol da Serra) · Visão restrita somente equipe | — |
| `E72-07-contratos-r4-1440.png` | 1440×900 · Comercial (Renato) · Editor Contratos R4 + prévia PDF | `ref-contratos-r4-editor-1440.png` (`Contratos R4`) |
| `E72-08-contratos-r4-1024.png` | 1024×800 · Notebook · Editor Contratos R4 | — |
| `E72-09-contratos-r4-390.png` | 390×844 · Mobile · Editor Contratos R4 (0 overflow, Axe 0) | `ref-contratos-r4-editor-390.png` (`Contratos R4`) |
| `E72-09b-contratos-r4-320.png` | 320×640 · Mobile estreito · Editor Contratos R4 (0 overflow) | — |
| `E72-10-modelos-contrato-1440.png` | 1440×900 · ADMIN Nine · Biblioteca de modelos `/modelos-contrato` | `ref-contratos-r4-models-admin-1440.png` (`Contratos R4`) |
| `E72-11-modelos-contrato-390.png` | 390×844 · ADMIN Nine · Biblioteca mobile (0 overflow, Axe 0) | — |

## 3. Integridade

Todas as evidências listadas estão assinadas em `SHA256SUMS`.

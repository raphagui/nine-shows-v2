# Roteiro de Evidências · V68 (`D0` + `E7.4 Relatórios`)

- **Checkpoint de origem:** `origin/docs/preproduction-foundation` @ `c82db6bbdacba71c1202c6eafa9448f629652ab5` (`V68`, somente leitura)
- **Base funcional de entrada:** `feature/e7-integrated` @ `aa99c16a57a09cd43052f05c0ece8f5c3313b78c` (`feature/e7-1-commercial-agenda` preservada intacta em `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Commit Etapa 1 (`D0`):** `6b55261593f0c4b300219bbf8ae1a58f6924aa91`
- **Commit Etapa 2 (`E7.4 Relatórios` — código e testes):** `8bcf2758a11a463b3264fa1cffc00e74228cb985`
- **Migrations:** `0001..0008` preservadas bit-a-bit; nenhuma migration adicional foi necessária para `E7.4`.
- **Runtime validado:** Node.js `v24.22.3` LTS · MariaDB `12.3.4` sintético descartável (`127.0.0.1:33307`) · Prisma `7.10.1` · Next.js `16.5.3` · Playwright `1.66.0` + `@axe-core/playwright` `4.11.1`

## 1. Logs de Validação

| Arquivo | Escopo comprovado |
| --- | --- |
| `d0-gate.log` | Portão corretivo focal **D0** (`6b55261593f0c4b300219bbf8ae1a58f6924aa91`): `tests/e73-http.test.mjs` **7/7** aprovados, incluindo preservação de irmão fechado em mapa parcial, no-op sem revisão redundante, atribuição implícita→explícita e rejeição `404` para IDs de outro acordo inclusive `ADMIN`. |
| `e74-regressao-final.log` | Regressão consolidada final (`8bcf2758a11a463b3264fa1cffc00e74228cb985`): `reset-db` → `db:migrate` (`8` migrations) → `db:status` (`up to date`) → `db:diff` (`No difference detected.`) → `db:seed` x2 → `lint` (0 erros/alertas) → `typecheck` (0 erros) → `test:unit` **43/43** (incluindo escala sintética isolada de `1.200` apresentações em `84,6 ms`) → `build` → `test:web` (**34/34** HTTP [`16` + `9` + `7` + `2`] + **10/10** Browser/Axe WCAG 2.1 AA [`6` + `2` + `1` + `1`; 0 violações; 0 overflow em 1440/1024/390/320] + Restart Smoke validando persistência de `PRODUCTION_PROOF`, `CONTRACT_DRAFT_PDF` e `ARTIST_STATEMENT_PDF`) → `npm audit --omit=dev` (0 vulnerabilidades). Total: **87/87 testes + Restart Smoke aprovados**. |

## 2. Roteiro Curto por Tarefa (Homologação Humana Futura)

1. **Visão institucional (`ADMIN Nine` · `/relatorios`):** alternar `Escopo` (`Artistas full · Nine` / `Todas as operações` / `Intermediação Nine` / `Acompanhamento externo`), clicar nos cartões KPI (deve atualizar gráficos sem abrir modal), alternar `Linha`/`Barras` e `Barras`/`Rosca` (rosca desativada para médias/contagens distintas), abrir `Ver registros`, buscar/ordenar e exportar CSV (`;`, BOM UTF-8, proteção contra injeção de fórmulas).
2. **Comercial e Ranking `V55` (`/relatorios` → `Comercial`):** verificar ranking ordenado por **cachê atribuído** (opção para quantidade/bruto) e ranking de artistas por quantidade + ticket médio contextual; logar como `Vendedor` e confirmar ausência de clientes, IDs internos ou comissões de colegas.
3. **Minhas Comissões e `G08` (`/relatorios` → `Minhas comissões`):** confirmar separação entre `Previstas`, `Devidas`, `Pagas` e `Saldo em aberto`; testar conta multifunção com `SELLER` revogado confirmando acesso às próprias comissões históricas sem acesso a ranking da equipe ou `/deals`.
4. **Financeiro, Custos e Beneficiários (`/relatorios` → `Financeiro` / `Custos e distribuição`):** conferir `Fee acertado` e `Taxas confirmadas` separados do caixa de contratantes, devoluções pendentes de atribuição sinalizadas uma única vez no acordo, e tabela de beneficiários mantendo `Pago no período` e `Em aberto hoje` separados (sem mesclar homônimos sem `personId`).
5. **Restrição por papel (`Artista`, `Produtor`, `Financeiro`):** confirmar que `Financeiro` não vê extrato geral de comissões (`V55`), `Artista` vê apenas próprios Shows/cachê/resultados fechados e `Produtor` vê apenas escopo operacional.

## 3. Capturas Visuais (`E74-*.png`)

| Captura | Viewport / Perfil |
| --- | --- |
| `E74-01-relatorios-geral-1440.png` | 1440×900 · ADMIN Nine · `Visão geral` (KPIs selecionáveis, `M32`, gráfico de linha, distribuição e `Corrida S82` como `Sem base`) |
| `E74-02-relatorios-comercial-1440.png` | 1440×900 · ADMIN Nine · `Comercial` (Ranking V55 por cachê, ranking de artistas e recorrência `M30`) |
| `E74-03-relatorios-modal-1440.png` | 1440×900 · ADMIN Nine · Modal contextual `Ver registros` com busca, ordenação e exportação CSV |
| `E74-04-relatorios-financeiro-1440.png` | 1440×900 · ADMIN Nine · `Financeiro` (Recebido Nine, Repasses, Fee acertado e Taxas confirmadas) |
| `E74-05-relatorios-custos-1440.png` | 1440×900 · ADMIN Nine · `Custos e distribuição` (Despesas, Carreira paga/fechada e Beneficiários) |
| `E74-06-relatorios-vendedor-comissoes-1440.png` | 1440×900 · Vendedor (Renato Vale) · Aba `Minhas comissões` (`UX4-COM-01` / `G08`) |
| `E74-07-relatorios-geral-390.png` | 390×844 · Mobile · `Visão geral` (0 overflow de página, Axe 0) |
| `E74-08-relatorios-comercial-1024.png` | 1024×640 · Desktop compacto · `Comercial` (0 overflow, Axe 0) |

As capturas `E74-01`, `E74-02`, `E74-03`, `E74-04`, `E74-05`, `E74-06` e `E74-07` foram inspecionadas visualmente pós-correção sem recorte ou sobreposição.

## 4. Integridade

Todos os logs, este roteiro e as 8 capturas `E74-*.png` estão assinados em `SHA256SUMS`.

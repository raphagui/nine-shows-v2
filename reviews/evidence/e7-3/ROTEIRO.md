# Roteiro de Evidências · V65 (B-fix `E72-R01`/`E72-R02` + E7.3 Financeiro)

- **Checkpoint de origem:** `origin/docs/preproduction-foundation` @ `0f50e2058fc38b3d925b3def1e472e9f157ccd66` (`V65`, somente leitura)
- **Base cumulativa:** `feature/e7-integrated` a partir de `3e6ac924aca5a744e6056b41b45c726dfec7972a` (`feature/e7-1-commercial-agenda` preservada intacta em `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Commit Etapa 1 (B-fix):** `7076c611e5dcf27b4e55dcf3f4fc1a7b3e2b6b36`
- **Commit Etapa 2 (E7.3 Financeiro — código, migration `0007` e testes):** `6c982c2c01acbb2d5f31333e26cd3a10868e6e70`
- **Runtime validado:** Node.js `v24.22.3` LTS · MariaDB `12.3.4` sintético descartável (`127.0.0.1:33307`) · Prisma `7.10.1` · Next.js `16.5.3` · Playwright `1.66.0` + `@axe-core/playwright` `4.11.1`

## 1. Logs de Validação

| Arquivo | Escopo comprovado |
| --- | --- |
| `bfix-gate.log` | Portão corretivo completo da Etapa 1 (`7076c611e5dcf27b4e55dcf3f4fc1a7b3e2b6b36`): Migration `202612180006_e7_2_bfix_document_owner_team`, `db:verify-ddl` x2 (`0001..0005` intocadas), upgrade com sentinelas `0001..0005 → 0006` (contrato, comprovante unívoco, órfão `NULL` e ambíguo `NULL`), `db:migrate/status/diff/seed` x2, `lint`, `typecheck`, **30/30** unitários, `build`, **33/33** web/browser (incluindo `E72-R01` e `E72-R02`) + Restart Smoke e `npm audit --omit=dev` (0 vulnerabilidades). |
| `e73-ddl-and-upgrade.log` | Validação da Migration `202612180007_e7_3_financeiro` (`0001..0006` intocadas bit-a-bit): `db:verify-ddl` x2 em banco limpo, upgrade `0001..0006` + sentinelas → `0007` (com 4 rejeições `CHECK errno 4025`), `db:migrate`, `db:status` (`up to date`), `db:diff` (`No difference detected.`) e `db:seed` idempotente (2x). |
| `e73-regressao.log` | Regressão cumulativa integral no commit `6c982c2c01acbb2d5f31333e26cd3a10868e6e70` em banco reiniciado: `lint` (0 erros/alertas), `typecheck` (0 erros), **37/37** `test:unit`, `build`, **39/39** `test:web` (`16` E7.0/E7.1 HTTP + `9` E7.2/B-fix HTTP + `5` E7.3 HTTP + `6` E7.0/E7.1 Browser + `2` E7.2 Browser + `1` E7.3 Browser com Axe WCAG 2.1 AA = 0 violações) + Restart Smoke (incluindo persistência de `ARTIST_STATEMENT_PDF`) e `npm audit --omit=dev` (0 vulnerabilidades). |

## 2. Roteiro Curto por Tarefa (Homologação Humana Futura)

1. **Mesa Financeira (`/financeiro` · perfil `Financeiro` ou `ADMIN Nine`):** conferir os 4 indicadores no topo (`Valor contratado`, `Recebido`, `Falta receber`, `Falta pagar` em destaque suave), alternar entre `Shows` e `Taxas de equipes`, filtrar por situação e abrir um Show confirmado.
2. **Conferência, Baixas e Fechamento Individual (`/financeiro/[showId]`):** confirmar sinal sem duplicar caixa, lançar ou dar baixa em parcela/recebimento (`PF-C07`), revisar custos vindos da Produção (fonte única, sem duplicar), ajustar condições econômicas (Fee/Comissão/Logística/Carreira), acertar Fee próprio (`PF-C05`), pagar obrigações com Pix copiável e concluir `Fechar apresentação` gerando `Fechamento v1` e o PDF privado do Artista.
3. **Taxas de Equipes (`/financeiro` → aba `Taxas de equipes` · `UX-03B T03`):** verificar Shows geridos por equipe externa (isentos por padrão sem dívida artificial), configurar regra fixa ou `%` sobre o cachê original (nunca logística), acompanhar declaração da equipe externa e confirmação pela Nine.
4. **Visão Privada do Artista (`/` · perfil `Artista`):** abrir `Meus demonstrativos fechados` na página inicial e baixar o PDF privado (`v1`/`v2`) apenas de apresentações já fechadas, confirmando ausência de controles financeiros e ausência de chaves Pix de terceiros.

## 3. Capturas Visuais (`E73-*.png`) e Referências `UX-01-A` (`ref-*.png`)

| Captura E7.3 | Viewport / Perfil | Referência comparada |
| --- | --- | --- |
| `E73-01-financeiro-lista-1440.png` | 1440×900 · Financeiro (Ciro) · Mesa `/financeiro` (aba `Shows`) | `ref-ux01a-1440.png` (`UX-01-A`) |
| `E73-02-taxas-equipes-1440.png` | 1440×900 · Financeiro (Ciro) · Aba `Taxas de equipes` (`UX-03B T03`) | `ref-ux01a-1440.png` (`UX-01-A`) |
| `E73-03-financeiro-show-1440.png` | 1440×900 · Financeiro (Ciro) · Show em andamento `/financeiro/[showId]` | — |
| `E73-04-financeiro-fechado-1440.png` | 1440×900 · Financeiro (Ciro) · Show fechado `v1`, `Fee próprio Acertado` e PDF | — |
| `E73-05-artista-home-pdf-1440.png` | 1440×900 · Artista (Sol da Serra) · Home com `Meus demonstrativos fechados` | — |
| `E73-06-financeiro-lista-390.png` | 390×844 · Mobile · Mesa `/financeiro` (grade 2×2 fiel à ref, 0 overflow, Axe 0) | `ref-ux01a-390.png` (`UX-01-A`) |
| `E73-07-financeiro-show-390.png` | 390×844 · Mobile · Show fechado `/financeiro/[showId]` (0 overflow, Axe 0) | — |

## 4. Integridade

Todos os logs e capturas listados acima estão assinados em `SHA256SUMS`.

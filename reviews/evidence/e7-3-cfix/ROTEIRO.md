# Roteiro de Evidências · V67 C-fix (`CF01–CF05`)

- **Checkpoint de origem:** `origin/docs/preproduction-foundation` @ `acd90f14098ed6ab23627268b7321d52192ae494` (`V67`, somente leitura)
- **Base funcional de entrada:** `feature/e7-integrated` @ `ddf2e654d5576f46bb7f4f67dd88a54e9a348d2c` (`feature/e7-1-commercial-agenda` preservada intacta em `c1df002c788c71035c2aa8bffd99820c9ef286de`)
- **Commit C-fix testado (código, migration `0008` e testes):** `863b96483b73696974844e8a8df217137d2257dd`
- **Runtime validado:** Node.js `v24.22.3` LTS · MariaDB `12.3.4` sintético descartável (`127.0.0.1:33307`) · Prisma `7.10.1` · Next.js `16.5.3` · Playwright `1.66.0` + `@axe-core/playwright` `4.11.1`

## 1. Logs de Validação

| Arquivo | Escopo comprovado |
| --- | --- |
| `cfix-repro-before.log` | Reprodução baseline no commit `ddf2e654d5576f46bb7f4f67dd88a54e9a348d2c` antes das correções (`CF01–CF05`), com nota explícita no relatório sobre `unallocRefundCreateStatus: 422` (script disparou devolução antes de `signal.review`; a imputação indevida de `!originShowId` foi confirmada estaticamente e coberta pós-correção em `tests/e73-http.test.mjs`). |
| `cfix-ddl-and-upgrade.log` | `npm run generate` (Prisma `7.10.1`), `db:verify-ddl` x2 em banco limpo (`0001..0007` intocadas bit-a-bit; `0008` aplicada com checksum `52adf16e056df81dafbb6d1159b0ef581de3432d84f340a6955b84b924bc1aba`), upgrade com sentinelas `0001..0007 → 0008` (`2x CHECK errno 4025`), `db:migrate`, `db:status` (`up to date`), `db:diff` (`No difference detected.`), `db:seed` x2, `lint` e `typecheck`. |
| `cfix-regressao-final.log` | Regressão consolidada final em banco reiniciado (`reset-db` → `db:migrate` → `db:seed` → `lint` → `typecheck` → **38/38** `test:unit` → `build` → `test:web` com **31/31** HTTP [`16` E7.0/E7.1 + `9` E7.2/B-fix + `6` E7.3/C-fix] + **9/9** Browser/Axe WCAG 2.1 AA [`6` + `2` + `1`; 0 violações] + Restart Smoke validando persistência de `PRODUCTION_PROOF`, `CONTRACT_DRAFT_PDF` e `ARTIST_STATEMENT_PDF` → `npm audit --omit=dev` com 0 vulnerabilidades). Total: **78/78 testes + Restart Smoke aprovados**. |

## 2. Roteiro Curto por Tarefa (Homologação Humana Futura)

1. **Privacidade em pacote misto (`CF01`):** abrir o mesmo acordo com Show da Nine e Show de equipe externa; confirmar que o Financeiro de uma equipe vê apenas o próprio Show/valores atribuídos (sem preço do irmão nem total consolidado do acordo), enquanto `ADMIN Nine` vê o total real sem duplicar repasse.
2. **Devolução, multa e reconfirmação de sinal (`CF02`):** em pacote com sinal confirmado, registrar devolução sem `originShowId` (não imputar 100% em cada irmão até atribuir), vincular devolução à parcela (`Devolvida`) e anular/reconfirmar sinal sem colisão `409`.
3. **Cancelamento `ADV17` e resultado negativo `RF-04` (`CF03`):** abrir Show cancelado diretamente no Financeiro (enquanto Produção comum segue `403` e `Adiado`/`Expirado` permanecem bloqueados), registrar retenção explícita (ou zero) e encerrar com ou sem movimento; em resultado negativo legítimo (`-R$ 400,00`), confirmar exigência de cobertura explícita (`COMPANY_ABSORPTION` ou `THIRD_PARTY_ADVANCE`).
4. **Fronteira `COM-FIN-01`, parcelas e `T03` (`CF04`):** replanejar vencimento de parcela com sinal vinculado preservando ID e bloquear exclusão (`409`); em Show fechado, confirmar no-op neutro permitido para vendedor vs `409` sem mutação para alterações materiais; confirmar que `NOT_LOCATED` e confirmação exata em taxa externa não reabrem fechamento externo.
5. **Demonstrativos do Artista, `G08` e `BigInt` (`CF05`):** confirmar que Artista com acesso revogado ao Show não vê link morto `404` na listagem, que `G08` usa a equipe real responsável pelo Show e que edição/exibição monetária mantém precisão exata `BigInt`.

## 3. Capturas Visuais (`E73-*.png`)

| Captura | Viewport / Perfil |
| --- | --- |
| `E73-01-financeiro-lista-1440.png` | 1440×900 · Financeiro (Ciro) · Mesa `/financeiro` (aba `Shows`) |
| `E73-02-taxas-equipes-1440.png` | 1440×900 · Financeiro (Ciro) · Aba `Taxas de equipes` (`UX-03B T03`) |
| `E73-03-financeiro-show-1440.png` | 1440×900 · Financeiro (Ciro) · Show em andamento `/financeiro/[showId]` |
| `E73-04-financeiro-fechado-1440.png` | 1440×900 · Financeiro (Ciro) · Show fechado `v1`, `Fee próprio Acertado` e PDF |
| `E73-05-artista-home-pdf-1440.png` | 1440×900 · Artista (Sol da Serra) · Home com `Meus demonstrativos fechados` |
| `E73-06-financeiro-lista-390.png` | 390×844 · Mobile · Mesa `/financeiro` (grade 2×2, 0 overflow, Axe 0) |
| `E73-07-financeiro-show-390.png` | 390×844 · Mobile · Show fechado `/financeiro/[showId]` (0 overflow, Axe 0) |

As capturas `E73-03`, `E73-04` e `E73-06` foram inspecionadas visualmente pós-C-fix sem recorte, sobreposição ou regressão aparente.

## 4. Integridade

Todos os logs, este roteiro e as 7 capturas `E73-*.png` estão assinados em `SHA256SUMS`.

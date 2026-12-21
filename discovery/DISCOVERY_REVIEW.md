# Revisão e absorção da descoberta Antigravity | 01/12/2026

**APROVEITÁVEL COM RESSALVAS.** Insumo de Produto, não homologação, execução da 2.0 ou autorização de implementação. Missão [ANTIGRAVITY_MISSION](ANTIGRAVITY_MISSION.md); parecer independente do ChatGPT de origem entregue pelo operador e [registro PR #1](https://github.com/raphagui/nine-shows-v2/pull/1#issuecomment-7325707921). A direção humana nesta retomada é aproveitar o material, não repetir auditoria integral e iniciar modelo macro e conflitos. Os IDs E/R/INV pertencem ao pacote; D/S canônicos pertencem a DECISIONS/SCENARIOS.

## Proveniência, cobertura e limites
- ZIP original entregue nesta conversa: evidence-nine-shows-v2-discovery.zip, 13.820.261 bytes, SHA256 ddc570f6b6323918aced2735e842b46b864a23a3f43e315e953e737f0df3c93e. 41 entradas, CRC integral OK; 24 PNG válidos, 12 distintos (duplicados entre evidencias/ e recovered-audit/screenshots/), históricos de 19/11. Não são novas capturas atuais. Parecer REVISAO_INDEPENDENTE_DISCOVERY_NINE_SHOWS_V2.md, SHA256 cea3d2a7084aa85ed434c22d42c33786c67b33e87beac78b925acc6510109b68. Comparação com originais de outra conversa (3/4 MD iguais, 8/12 PNG iguais) é relato do revisor, não repetida aqui.
- Pacote: 00_RESUMO, 01_DELTA_AUDITORIA, 02_INVENTARIO.csv (22), 03_JORNADAS, 04_DOMINIO_ARQUITETURA, 05_FINANCEIRO, 06_CONFLITOS_MASTER, 06_REGRAS_E_LACUNAS.csv (16), 07_EVIDENCIAS (MD salvo indicação). Anexos: evidencias/lab-delta-report.json, role-access-map.json (7 perfis declarados; não prova autorização de cada endpoint), unit-tests-summary.json (UTF-16); recovered-audit/ quatro dossiês MD, scenarios-report.json (A–L) e PNGs. Os arquivos foram examinados; análise visual de conjunto, não auditoria de cada pixel; JSONs são relatórios e resumos, não reprodução independente.
- Snapshot auditado legado [186837f1](https://github.com/raphagui/nine-music-shows/tree/186837f1e2d43b5931780bb5938c780dd1b0e2c4), versão 0.21.19; baseline histórica 99f31ba9265d9bb4230f838ef197c5756c1ed92a (0.21.11). HEAD main legado novamente conferido igual; #872 integrada, #874 aberta/documental, #835/#838 abertas não integradas. 2.0 base 99c58ccab347ca65e3b8eb55b511bcdaaa4b597d, PR #1 aberta. Versão servida/aceite humano não verificados independentemente; observação do agente indica layout novo, não certifica deploy completo.
- Ausentes: scripts lab-delta-suite.ts e run-unit-tests.mjs, logs brutos/preflight completo, novo Chromium interativo 0.21.19, capturas atuais de produção e Excel real anonimizado. Não reexecutei testes, não acessei Hostinger ou Chrome; isolamento e ausência de mutações são relatados, não certificados. 2248/2256 pass, 8 fail, 0 skip/todo; CRLF plausível em vários, mas não comprovado em todos (CrewProfile, trechos ausentes e asserções negativas). Central V1 anterior é execução distinta.
- Arquivos originais permanecem no material entregue ao operador, não reproduzidos no GitHub por conterem agregados comerciais/financeiros internos e possíveis dados identificáveis. Guardar ZIP e revisão por hash, em acesso restrito; compartilhar apenas síntese saneada e fixtures. Este registro mantém proveniência, conclusões retificadas e localizador de cada evidência, não cópia dos bytes.

## Índice E-001–E-035 calibrado
Fonte dos IDs: 07_EVIDENCIAS.md, no ZIP acima; caminhos abaixo relativos ao pacote ou ao SHA legado.
| ID | Localizador | Aproveitamento / limite |
|---|---|---|
| E-001 | 00 §1, PR #1 | Fundação e missão lidas segundo agente; HEAD conferido nesta retomada. |
| E-002 | 04 §1, package/schema no SHA | Baseline; métricas relatadas, não diagnóstico causal. |
| E-003 | 00 §1 | Acesso passivo Chrome/MCP relatado, sem prova bruta de sessão. |
| E-004 | 00/07, Home | Fotografia pontual relatada, não benchmark. |
| E-005 | 03 §3, Operação dos Shows | Lista compacta relatada; aceite #834 pendente. |
| E-006 | 00/03/07, Produção | Fila e checklist pontuais; uso não demonstrado, adiados a investigar. |
| E-007 | 05 §1, Financeiro | Observações agregadas restritas, link Fee corrigido segundo relatório. |
| E-008 | 00/03/07, Análises/Shows | Concentração em Consulta, não comprova desuso do funil. |
| E-009 | 04 §4, Agenda/Transição/Admin | Coexistência de modelos relatada; não escolher automaticamente migração/limpeza. |
| E-010 | recovered-audit/*.md, scenarios-report.json | Recuperados A–L históricos; não nova execução. |
| E-011 | evidencias PNG 03–14 | 12 imagens sintéticas 19/11; duplicatas conferidas; não UX atual. |
| E-012 | evidencias/role-access-map.json | 7 perfis declarativos; comparar com guardas e testes de conteúdo, não provar acesso por mapa. |
| E-013 | evidencias/unit-tests-summary.json | 2248 pass/8 fail; causa de todas não comprovada. |
| E-014 | 04 §1 | LOC/imports/FKs/readFileSync como pistas; não cobertura ou arquitetura decidida. |
| E-015 | lab-delta-report.json check1 | Fee regularizado, 75 ativos, comissão paga preservada, relato favorável humano. Não reabrir como falha geral. |
| E-016 | check1; schema 1780–1796 | FinancialPayment não tem campos de reversão equivalente; não prova regressão ou todas as rotas. D05/S04. |
| E-017 | check1; costs.ts 390–445 | Cancelamento via Produção recusa custo de outro contexto/FINANCEIRO; não prova impossibilidade universal. D05/S14. |
| E-018 | check2; commercial-agreement-service.ts 2220–2262 | Preparação provisória exige ENVIADA e documento oficial, guardas distintas para estado/documento. D01/S05. |
| E-019 | check2 | Provisório permite donos nulos; não cria Produção quando nulo; promoção SCOPE. D01/D03. |
| E-020 | 01 B, commercial-agreement-workspace.tsx 1243/2438 | Caminho PENDENTE possivelmente sem saída na UI; revalidação atual se decisão 1.x depender. D01. |
| E-021 | check3 | Saldo comercial sem destinação bloqueia conciliação; não prova trava universal. D04/S12. |
| E-022 | check3 | Pendências versão, termo externo, Produção Nine, fontes finais; não prova impossibilidade de fechar irmão apto. D03/D05/S07/S02. |
| E-023 | 01/03, página do Acordo | Rótulos V1 em V3 e densidade no código; 746 LOC não são linhas na tela/cliques. D09. |
| E-024 | check4; analytics/service.ts 103–104,246–247,332–414 | Separar duas alegações: filtro de próximos compromissos sem operationalDecision confirmado no código; vazamento ARTISTA NÃO demonstrado (subserviços null). D07/S06/S07 e D03/S10. |
| E-025 | check4; production/rules.ts 8–70 | Vendedor-produtor assume mas não lança custo pelo papel; guarda verificada. D06/D03. |
| E-026 | check4 | Limpeza sintética/mock/auditoria relatada; Google desconectado protege órfãos, não remover proteção. D08/S11 apenas analogia integração, não execução canônica. |
| E-027 | check5 | 2 fechamentos/8 payables, gross/cost e net null pré-alocação; relatório descreve S01 aritmética, JSON não contém todos os valores ou prova de independência. D04/D05. |
| E-028 | check6 | GROSS_SALE, Fee 1.000/base 2.000, fechamento relatado. S03 parcial apenas base bruta; alternativas são cálculo conceitual. D04. |
| E-029 | schema; 05 §3; #872 | voidedAt de recibo documentado, não estorno universal nem permissão Financeiro geral. D05/S04. |
| E-030 | 05 §4; #824 | PDF consolidado de fechamento ausente segundo inspeção, não todos PDFs. D09/D05. |
| E-031 | 04 §3, notifications | Outbox sem daemon dedicado segundo relatório; existência/funcionamento de todos consumidores não verificada. D08/S11. |
| E-032 | 04 §1, next.config.ts | Build limitado no código, restrições reais do plano a verificar. D08. |
| E-033 | PRs #835/#838 | Abertas não integradas conferidas; não aprovar diff antigo por inércia. |
| E-034 | 04 §5 | Alternativas tecnológicas não validadas, sem fontes oficiais específicas/benchmarks. D08. |
| E-035 | 00 §1, lab-delta-report.json isolation | Isolamento local relatado, sem scripts/log completos; não certificação. |

## Retificações que prevalecem sobre 03/05/06, CSVs e dossiês históricos
1. Analytics: releitura direta de [service.ts](https://github.com/raphagui/nine-music-shows/blob/186837f1e2d43b5931780bb5938c780dd1b0e2c4/src/lib/analytics/service.ts#L332-L414) e permissions.ts e analises/page.tsx: ADMIN/GESTAO, guardas nos três subserviços e página. getAnalyticsOverview retornar período + blocos null não é exposição. R-13/E-024/INV-002 e A–L I/K retificados. Testar payload real por papel; não declarar segurança total. Cancelado/adiado operacional não deve aparecer como compromisso ativo; venda confirmada histórica é fato, não remover indiscriminadamente.
2. Sinal: [confirmCommercialSignalPreparation](https://github.com/raphagui/nine-music-shows/blob/186837f1e2d43b5931780bb5938c780dd1b0e2c4/src/lib/commercial-agreement-service.ts#L2220-L2262) exige aprovação vigente, ENVIADA, mínimo configurado e documento; códigos de erro distintos. Logo trava também preparação, não só confirmação final. FECHADO e PROVISIONAL distintos. D01 aberta; comprovante declarado não é recibo conferido.
3. Fee: regularização E-015 não equivale a reversão comum E-016. Releitura schema FinancialPayment e costs.ts confirma assimetria estrutural e contexto de cancelamento, não busca exaustiva de rotas. #872 demonstra caminho misto individual sob condições aptas; check3 não prova ausência universal. R-08/R-10/R-11 retificados. Sobra logística depende de titularidade e destinação; bases independentes; fórmula S03 R$ 3.400 no cachê original quando toda receita é disponível, não R$ 2.400 com custo real 6.000; diferença de 1.000 deve ter destino se não for carreira.
4. Produção: relação compartilhável (muitos Shows podem apontar para uma Produção), código 2259–2262 e costs.ts consultam irmãos. Não assumir produção exclusiva nem que 0 tarefas abertas prova inutilidade. Não declarar #834 homologada pelo layout. Vendedor-produtor: acesso contextual, não Financeiro global.
5. #840: limpeza ADMIN produtiva é decisão explícita 1.x; não impor NINE_ENVIRONMENT como bloqueio geral nem simplesmente desvincular Google. Preservar origem, prévia, auditoria e reconciliação; laboratório 2.0 segregado é outra questão. Propostas históricas de desativar produção e limpar por valor/status rejeitadas nessa aplicação, não autorização de apagar dados.
6. R-03 e R-05: observação pontual; validar trabalho real, escopo/filtro e período antes de retirar funil/checklist. 746 LOC, 90 Restrict, imports, tamanho de páginas e readFileSync são indícios, não métricas de UX/cobertura ou prova causal. Excel não medido.
7. R-11/R-15: saldos ativos não bastam; preservar anulados, relações, versões, documentos, auditoria, obrigações abertas. Não arquivar por enum, não limpar pré-cutover. Stack sem decisão; requisitos e prova de migração em D08.
8. Rastreabilidade CSV: E-006b, E-007b, E-010b inexistem no índice; referências de INV-002/003/004/005/006/007/008/009/010/011/012/013/014/015/016/017/018/019/020/021/022 não devem ser usadas automaticamente como prova. Ver guia de substituição abaixo; onde não há evidência direta, indicar lacuna, não inventar.

### Crosswalk INV (referência útil, não cobertura exaustiva)
INV-001 E-004; INV-002 E-008/E-024 (guardas retificadas); INV-003 E-009/E-019; INV-004 E-009 (guardas específicas a verificar); INV-005 E-008; INV-006 E-010/E-011 (validação histórica); INV-007/008 E-020/E-010/E-011; INV-009 E-018/E-019; INV-010 E-005/E-019/E-029; INV-011 E-006/E-025; INV-012 E-007; INV-013 E-021/E-022/E-023/E-027/E-029; INV-014 E-016/E-017; INV-015 E-009; INV-016 catálogo parcial E-002/E-012 (não prova rotas); INV-017 E-004/E-031; INV-018 E-002/E-010/E-026 (política signed URL a verificar); INV-019 E-009/E-026/E-031 (escopos específicos a verificar); INV-020 E-009/E-026; INV-021 E-012/E-002 (não prova ver-como); INV-022 E-030. Fonte primária prevalece.

### Crosswalk R → D/S (substitui referências trocadas, sem mudar ID do relatório)
| Regra | Decisão e cenário canônico | Calibração |
|---|---|---|
| R-01 | D01 / S05, S17 | Separar declaração, evidência, preparo, confirmação e recebimento. |
| R-02 | D01/D02 / S06,S17 | Documento corrigível por revisão, não invalidação universal. |
| R-03 | D01/D07/D09 | Funil enxuto hipótese; não eliminar por fotografia. |
| R-04 | D03/D01 / S02,S05,S10 | Atribuição não é titularidade; sem aceite #834. |
| R-05 | D02/D06/D07 / S06,S07 | Adiamento e cancelamento são distintos. |
| R-06 | D06/D03 / S10 | Permissão contextual, não global. |
| R-07 | D04 / S03 | GROSS_SALE atual não política universal; bases independentes. |
| R-08 | D03/D04/D05 / S02,S07,S12 | Alocação ausente e dependência comum legítima vs trava indevida. |
| R-09 | D04/D05/D09 / S01 | Evidência aritmética parcial; não prova fechamento individual. |
| R-10 | D05 / S04,S14,S08 (só analogia) | Correção por natureza, não append-only indiscriminado como arquitetura. |
| R-11 | D05/D08 / S04,S15 | Fee já regularizável; legados não encerrados automaticamente. |
| R-12 | D05/D07/D09 / S01,S02 | Demonstrativo consolidado e por apresentação, política de visibilidade. |
| R-13 | D07/D03 / S06,S07,S10 | Fila ativa incorreta; vazamento não demonstrado. |
| R-14 | D08 / S11 apenas integração análoga | Segurança e isolamento, preservar decisão ADMIN 1.x. |
| R-15 | D08 / S11,S15 | Tecnologia/infra não decidida. |
| R-16 | D06/D02 / S06,S07 | PRs legadas em outra frente, requisitos de negócio separados. |

### Remapeamento obrigatório dos rótulos de cenários
03 §5: cancelamento citado S05 → S07 (apenas relacionado: não provou cancelamento parcial pós-pagamento); adiamento S06 relacionado, não execução integral; estorno de recibo/baixa S07 → S04; custo manual não pago S08 → S14 novo; regularização de Fee S09 → S04 (relacionado, não mesma espécie); limpeza Google S11 → relação de falha externa, não cenário S11 executado. 05 §2.4: caixa externo/parcelamento S04/S13 → S02 (relacionado), ausência de preço individual → S12; cancelamento irmão → S07 (relacionado). 06/CSV R-01/08/10/13/14 seguem crosswalk acima. S09 é concorrência, S13 é arredondamento; nenhum teste novo específico demonstrado. A–L ficam históricos, não renumerar. D01–D09 mantidos; nenhuma regra econômica aprovada pelo parecer.

## Complementos somente quando decisão depender
- D01: exemplos humanos de aceite sem contrato, sinal não localizado, situações obrigatórias e compromissos sem sinal; não pedir novo teste completo.
- D03/D05: se surgir dúvida factual sobre acesso ou fechamento misto legado, obter script/log focado e fixture específica, assertar conteúdo/atribuição e dependência comum, não apenas booleano/erro. Verificar rotas de custo/pagamento só se correção 1.x/decisão depender.
- D06/D09: relato da equipe e exemplar Excel anonimizado voluntário, antes do protótipo; comparação de tempo/cliques só medida com tarefas equivalentes.
- D08: inventário de vínculos e exportação por unidade, prova de conciliação/restauração/integrações em fase autorizada. Validar plano Hostinger/runtime/DB/filas/benchmarks naquele portão. Não exigir script/log/retreino amplo por formalidade.
- 1.x tem triagem independente em LEGACY_REFERENCES. Modelo proposto em PRODUCT_MASTER e CONFLICT_MATRIX; estratégia em MIGRATION_STRATEGY. A decisão humana de avançar a etapa 3 não equivale a fechar D01–D09.

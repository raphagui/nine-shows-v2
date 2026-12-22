# Índice de autoridade

Leia AGENTS e CURRENT_STATE primeiro. Use este mapa para carregar só o contexto necessário.

| Documento | Autoridade / uso |
|---|---|
| [AGENTS](../AGENTS.md) | Procedimento obrigatório e limites |
| [CURRENT_STATE](CURRENT_STATE.md) | Único checkpoint vivo, próxima ação e bloqueios |
| [V100 — atualização experimental do laboratório habitual](../reviews/E7_5_V100_EXISTING_LAB.md) | Publicação Stormy, backup fresco e 15 migrações nativas, dados anteriores preservados, smoke público e SSH desligado; smoke autenticado e homologação pendentes |
| [V99 — revisão independente V98 e gate de preparação experimental](../reviews/E7_5_V99_GATE_REVIEW.md) | 60 unit repetidos, sondas sintéticas anteriores aprovadas, parecer favorável condicionado à autorização/preflight, sem deploy ou homologação |
| [V98 — relatório consolidado de execução (R01–R06)](../reviews/E7_5_V98_EXECUTION_REPORT.md) | Correções focais R01–R06, migração aditiva 0015, `mysql2@3.25.0` (0 vulns), 138 testes + smoke, probes `0014→0015` e piloto descartável 2x, 18 PNGs + Axe 0 em `feature/e7-v96-ux-consolidation`; pronto para revisão ChatGPT, sem deploy/homologação |
| [V98 — revisão independente V97.1 e missão focal pré-piloto](../reviews/E7_5_V98_INDEPENDENT_REVIEW.md) | Gate não favorável; dois achados reproduzidos, 59 unitários repetidos, R01–R06 e critérios de publicação no laboratório habitual; execução condicionada |
| [V97.1 — relatório consolidado de execução](../reviews/E7_5_V97_1_EXECUTION_REPORT.md) | Entrega integrada R01–R15, migração aditiva 0014, 132 testes + smoke, 18 PNGs + Axe 0, backup/D08 e limitações em `feature/e7-v96-ux-consolidation`; pronto para revisão ChatGPT, sem deploy/homologação |
| [V97.1 + V98 — matriz de cobertura unificada E5](../reviews/E7_5_V97_1_COVERAGE_MATRIX.md) | Reconciliação item a item de PM, D01–D09, S01–S102, C01–C59 (C48 ausente), ADV/RF/RP/G/H94/UX90, LA01–10, R01–R15 e delta V98 R01–R06 com evidência real de implementação e testes |
| [V97.1 — plano preparatório de piloto e integrações](../reviews/E7_5_V97_1_PILOT_PLAN.md) | Estrutura nominal preparatória (Samir), roteiro por papel, pesquisa de integrações custo zero (CEP/Google/SMTP/R2) e critérios de entrada; sem ativação |
| [Recuperação V82](../reviews/E7_5_QUALITY_RECOVERY_V82.md) | Matriz de correções, ensaios sintéticos, comparações e limites da branch corretiva |
| [Revisão independente V83](../reviews/E7_5_QUALITY_RECOVERY_V83_REVIEW.md) | Revisão de evidência, unitários repetidos, recuperação da gestão artística, A04/A10, UX residual e gate de continuidade |
| [Recuperação V84](../reviews/E7_5_QUALITY_RECOVERY_V84.md) | Gestão artística, vigência, titularidade, volume, jornadas, provas e pendências da corretiva |
| [Revisão independente V85](../reviews/E7_5_QUALITY_RECOVERY_V85_REVIEW.md) | Gate financeiro por livro/ação, repetição segura, paridade residual e critérios de conclusão |
| [Recuperação V86](../reviews/E7_5_QUALITY_RECOVERY_V86.md) | Autorização por operação, conciliação em dois livros, falha de rede, jornadas, medidas e limites |
| [Revisão independente V87](../reviews/E7_5_QUALITY_RECOVERY_V87_REVIEW.md) | Ensaio positivo de dois livros, riscos concretos, critérios de conclusão da recuperação |
| [Conclusão técnica V88](../reviews/E7_5_QUALITY_RECOVERY_V88.md) | Conciliação positiva S37/S76, D07, acervo, comparações e limites da candidata experimental |
| [Revisão independente V89](../reviews/E7_5_QUALITY_RECOVERY_V89_REVIEW.md) | Gate positivo confirmado, recomendação de laboratório isolado e roteiro humano em lote |
| [V90 — missão independente de UX (Gemini Tarefas)](../reviews/E7_5_UX_GEMINI_V90_MISSION.md) | Proposta de revisão prática por papel, tarefa e paridade; depende de laboratório autorizado, não substitui aceite humano |
| [V96 — revisão crítica Gemini V93](../reviews/E7_5_V96_GEMINI_REVIEW.md) | Evidências, limites, triagem UX90-01–19, H94-01–09 e confirmação HTTP focal; sem homologação |
| [V97.1 — varredura pré-E8 e facilidades legadas](../reviews/E7_5_V97_1_PRE_E8_COVERAGE.md) | LA01–10, matriz E5 por famílias e deltas de Produto; R09–R15 complementam V97, execução após autorização, sem deploy/homologação |
| [V97 — revisão independente e missão focal pré-piloto](../reviews/E7_5_V97_UX_CONSOLIDATION_REVIEW.md) | 57 unit repetidos, evidências visuais, R01 bloqueante reproduzido em ensaio sintético, R02–R07 correções/provas, R08 plano nominal de piloto; publicação não recomendada, sem autorização de execução |
| [V96.1 — entrega consolidada de UX A–D](../reviews/E7_5_V96_UX_CONSOLIDATION_REPORT.md) | Relatório consolidado (H94-01–09 + UX90-01–19), 118 testes, 20 evidências visuais e limites em `feature/e7-v96-ux-consolidation`; pronto para revisão ChatGPT, sem deploy/homologação |
| [V96 — missão corretiva integrada](../reviews/E7_5_V96_CORRECTIVE_MISSION.md) | Proposta Antigravity A–D, Financeiro prioritário, paridade real e gates; execução condicionada à autorização |
| [V94–95 — feedback humano incremental e comparação focal](../reviews/E7_5_V94_HUMAN_UX_FEEDBACK.md) | H94-01–09: Artistas/riders/calendário/madrugada, Financeiro e Produção, busca de despesas, endereço/relatórios e navegação administrativa; relato e diferenças de fonte, sem implementação |
| [V93 — laboratório habitual, consolidação e limpeza](../reviews/E7_5_V93_EXISTING_LAB.md) | V88 publicada no ambiente anterior com backup, upgrade nativo e preflight, duplicatas V91 excluídas; nenhum aceite humano |
| [V93 — prompt operacional Gemini](../reviews/E7_5_UX_GEMINI_V93_PROMPT.md) | Único alvo vigente e execução independente V90, senha fictícia separada |
| [V91 — laboratório V88 e preflight](../reviews/E7_5_V91_LAB_PREFLIGHT.md) | Histórico; ambiente excedente removido no V93, evidência original preservada |
| [V91 — prompt operacional Gemini](../reviews/E7_5_UX_GEMINI_V91_PROMPT.md) | Histórico; substituído pelo prompt V93 |
| [Revisita transversal PF](../reviews/PRODUCT_RECONCILIATION_PF.md) | Reafirmação humana Fee/comissão no fluxo comum, fontes de aceites/rejeições, origem da trava P03, reconciliação D01–D09 e proposta técnica focal; não homologação ou portão final E5 |
| [PRODUCT_MASTER](PRODUCT_MASTER.md) | Índice modular dos fundamentos em descoberta; §9 no módulo MACRO |
| [DECISIONS](DECISIONS.md) | Índice modular D01–D09, aceites/rejeições, RF e complementos |
| [D06.5](DECISIONS-D06.md#d065--retificação-após-avaliação-humana-p02-03122026) | Retificação P02: simplicidade, Pix, responsabilidade financeira, rejeição de alocação inter-Show |
| [Complemento D01: disponibilidade](decisions/D01-DISPONIBILIDADE.md) | Aceite de indisponibilidade, limites, evidência focal 1.x e pendências; posterior ao baseline P01 |
| [Complemento D01: condições especiais](decisions/D01-CONDICOES-ESPECIAIS.md) | Exclusividade, rider comercial, passagem/ensaio e D01-CON-01 gerador de contratos opcional; UX/implementação pendentes |
| [UX-CON-01 R0 navegável](design/NINE_UX_STUDY_CONTRACTS_R0.html) | Estudo inicial de contratos, quatro tipos de evento, edição, prévia e versões simuladas; pesquisa/limites em D01-CON-01; feedback inicial favorável com pedido de refinamento; preservado |
| [UX-CON-01 R1 navegável](design/NINE_UX_STUDY_CONTRACTS_R1.html) | Refinamento solicitado: seis modelos, biblioteca contextual, editor compacto, prévia e versões; avaliação humana e navegador pendentes |
| [Complemento D09.8: notificações e ações](decisions/D09-NOTIFICACOES-E-ACOES.md) | NT01–05, necessidade transversal expressa, proposta de UX/canais/segurança, avaliação UX-03B e E6/E7 pendentes |
| [Complemento D03/D09: cadastros e UX](decisions/D03-D09-CADASTROS-E-UX.md) | Feedback R3, visibilidade, dados internacionais, calendário/hora e resumo Agenda; propostas finas |
| [SCENARIOS](SCENARIOS.md) | Índice modular S01–S102; S92–102 referencia revisões e retificações |
| [Preparação de avaliação operacional E5](../reviews/PROTOTYPE_E5_HOMOLOGACAO_OPERACIONAL.md) | HO01–05: referência nominal de ensaio autorizada no repo privado; testes por papel e jornada após PF, sem importação real ou execução autorizada |
| [ROADMAP](ROADMAP.md) | Ordem estratégica, portões e trabalho futuro; não é autorização de execução |
| [RESUME](RESUME.md) | Comando estável de entrada para novas conversas |
| [Missão Antigravity](../discovery/ANTIGRAVITY_MISSION.md) | Escopo, segurança, critérios e entregáveis da investigação estrutural |
| [Revisão retificada da descoberta](../discovery/DISCOVERY_REVIEW.md) | Evidências E/R/INV, proveniência, calibração, retificações e limites |
| [Missão de revisão adversarial](../reviews/ADVERSARIAL_MISSION.md) | Escopo, critérios e formato do parecer independente da etapa 4 |
| [Contraparecer da revisão independente](../reviews/ADVERSARIAL_REVIEW.md) | Triagem ADV-01–12, propostas e limitações; não é aceite de negócio |
| [Proposta P02 integrada](../reviews/PROTOTYPE_P02_PROPOSAL.md) | Escopo aceito Produção e handoff Comercial/Financeiro |
| [Revisão P02](../reviews/PROTOTYPE_P02_REVIEW.md) | Revisão focal, reprovação humana UX, A1–A8 e aceite de direção R1 |
| [Revisão P02-R1](../reviews/PROTOTYPE_P02_R1_REVIEW.md) | Avaliação humana B1–B7, complemento B8/B9, revisão visual focal e limites |
| [Revisão P02-R3](../reviews/PROTOTYPE_P02_R3_REVIEW.md) | Suficiência técnica focal B10/B11, limites e homologação pendente |
| [Proposta P03](../reviews/PROTOTYPE_P03_PROPOSAL.md) | Recorte A–E aceito para execução experimental, sem homologação |
| [Método UX e engenharia](design/UX_METHOD.md) | Continuidade do método ChatGPT, referência executável, processo de estudo e portão obrigatório de reconciliação Master/código/testes |
| [UX-02A navegável](design/NINE_UX_STUDY_02_A.html) | Estudo experimental Agenda/Comercial/Novo Show/ficha, entregue em 06/12/2026; aceite visual inicial ADMIN, refinamentos pendentes |
| [UX-02A-R1 navegável](design/NINE_UX_STUDY_02_A_R1.html) | Refinamento experimental entregue 06/12/2026, aceite visual inicial, refinado no R2 |
| [UX-02A-R2 navegável](design/NINE_UX_STUDY_02_A_R2.html) | Paridade de artistas, ficha e edição contextual; aceite visual inicial, refinado no R3 |
| [UX-02A-R3 navegável](design/NINE_UX_STUDY_02_A_R3.html) | Alinhamento, pop-ups de edição, valores individuais; aceite visual com ressalvas, refinado no R4 |
| [UX-02A-R5.2 navegável](design/NINE_UX_STUDY_02_A_R5_2.html) | Aceite humano inicial de preço ativo e madrugada; referência visual vigente, ensaio independente pendente |
| [UX-02A-R5.1 navegável](design/NINE_UX_STUDY_02_A_R5_1.html) | Experimento R5-H01 reprovado pelo operador por excesso de escolhas; preservar como evidência, não integrar |
| [UX-02A-R5 navegável](design/NINE_UX_STUDY_02_A_R5.html) | Refinamento ChatGPT derivado do R4, aceite humano inicial desktop com ressalva R5-H01; ensaio controlado pendente |
| [Retomada e triagem UX-02A-R5](../reviews/PROTOTYPE_UX_02A_R5_REVIEW.md) | Comparação de fontes, H/A/M/B consolidados, retorno humano R5-H01/H02, rejeição R5.1, entrega R5.2 e próximos recortes; autorização na missão focal |
| [UX-02A-R4 navegável](design/NINE_UX_STUDY_02_A_R4.html) | Negociação simplificada, confirmação individual e retorno; teste humano parcial com ressalvas |
| [Registro UX-02A-R4](../reviews/PROTOTYPE_UX_02A_R4_REVIEW.md) | Feedback R3, entrega, testes e limites |
| [Missão focal UX-02A-R5.2](../reviews/PROTOTYPE_UX_02A_R52_INTEGRATION_MISSION.md) | Recorte autorizado e publicado pelo Antigravity; avaliação humana reprovou Novo Show |
| [Entrega UX-02A-R5.2 integrada](https://github.com/raphagui/nine-shows-v2/blob/5720fd8f451ec70f7554756bc5d731921db979a6/reviews/PROTOTYPE_UX_02A_R52_INTEGRADO.md) | Entrega Antigravity 5720fd8, relatório/matriz/evidências/testes |
| [Portão focal de paridade Novo Show](../reviews/PROTOTYPE_UX_02A_PARITY_GATE.md) | Missão Antigravity publicada em d980bc9; aceite visual inicial com ressalvas |
| [Entrega paridade Novo Show](https://github.com/raphagui/nine-shows-v2/blob/d980bc9ab6b187f1a5eaf29b2a6e2e9b18039cc1/reviews/PROTOTYPE_UX_02A_NEW_SHOW_PARITY_REPORT.md) | Relatório/matriz e evidências do executor, d980bc9 |
| [Harmonia Comercial navegável](design/NINE_UX_STUDY_02_A_HARMONIA.html) | Estudo focal PAR-H01–04/C01; negociação sem duplicação, edições/modais e cabeçalho; aceite visual/usabilidade inicial |
| [Missão focal Harmonia Comercial](../reviews/PROTOTYPE_UX_02A_HARMONIA_MISSION.md) | HARM-01–05 entregue, correção HARM-C01/C02 revisada e avaliação focal favorável; consultar revisão |
| [Entrega Harmonia Comercial](https://github.com/raphagui/nine-shows-v2/blob/ed2f57959d6f4b0c1994eaab2ee43480dd74875c/reviews/PROTOTYPE_UX_02A_HARMONIA_REPORT.md) | Relatório/matriz/logs/evidências do executor |
| [Entrega corretiva Harmonia](https://github.com/raphagui/nine-shows-v2/blob/0ba68f7e4aaea3d9262d4b3cefa0633f2272cd50/reviews/PROTOTYPE_UX_02A_HARMONIA_FIX_REPORT.md) | Correções, reprodução, logs, HTML e PNG focal |
| [Revisão ChatGPT Harmonia Comercial](../reviews/PROTOTYPE_UX_02A_HARMONIA_REVIEW.md) | Evidências conferidas, HARM-C01/C02 corrigidos na amostra, avaliação humana focal favorável; HARM-H01 melhoria pendente e G1 |
| [Revisão ChatGPT paridade Novo Show](../reviews/PROTOTYPE_UX_02A_NEW_SHOW_PARITY_REVIEW.md) | Inspeção focal, nove verificações independentes, aceite inicial, PAR-H01–04/C01, estudo Harmonia Comercial e limites |
| [Revisão ChatGPT R5.2 integrada](../reviews/PROTOTYPE_UX_02A_R52_CHATGPT_REVIEW.md) | Revisão focal, R52-C01, reprovação humana R52-H01–06, mudança de método proposta e limites |
| [Missão UX-02A Agenda/Comercial](../reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md) | Portão 0 satisfeito; R4 integrado, parecer independente e avaliação humana recebidos; refinamento pendente |
| [Retorno Portão 0](https://github.com/raphagui/nine-shows-v2/blob/f27c5d9b2d13aad40e2a3c915d58537b7e33c46d/reviews/PROTOTYPE_UX_02A_GATE.md) | Checkpoint experimental f27c5d9; evidência de origem do sinal dependente da ficha, base e limites |
| [Matriz Portão 0](https://github.com/raphagui/nine-shows-v2/blob/f27c5d9b2d13aad40e2a3c915d58537b7e33c46d/reviews/PROTOTYPE_UX_02A_MATRIX.md) | Reconciliação publicada pelo executor; atualização após correção pendente |
| [Reteste Portão 0](https://github.com/raphagui/nine-shows-v2/blob/701c4c17b6751b704bb6cda89073151f1b872ae7/reviews/PROTOTYPE_UX_02A_GATE_RETEST.md) | G0-1 corrigido, G0-2 reproduzido, testes e limites; checkpoint 701c4c1 |
| [Matriz atualizada Portão 0](https://github.com/raphagui/nine-shows-v2/blob/701c4c17b6751b704bb6cda89073151f1b872ae7/reviews/PROTOTYPE_UX_02A_MATRIX.md) | Matriz do executor após G0-1; G0-2 pendente |
| [Reteste G0-2 e C4](https://github.com/raphagui/nine-shows-v2/blob/fa1dd1f5c78a4407ddc4ec5624072cff81a9c3eb/reviews/PROTOTYPE_UX_02A_GATE_G02.md) | Checkpoint fa1dd1f, atribuições corrigidas e C4 impeditivo no fechamento misto |
| [Reteste C4 e triagem consolidada](https://github.com/raphagui/nine-shows-v2/blob/117f71a9c09e31d72c22d6e29fc7b9b397c006e3/reviews/PROTOTYPE_UX_02A_GATE_C4.md) | Checkpoint 117f71a; C4 corrigido, G0-3/4/5 impeditivos |
| [Portão 0 consolidado](https://github.com/raphagui/nine-shows-v2/blob/f796b1b9801ca1f9c1b97c0fe5fa517a8fc1832c/reviews/PROTOTYPE_UX_02A_GATE_CONSOLIDATED.md) | G0-3/4/5 corrigidos no recorte testado, regressões |
| [Checkpoint R4-1](https://github.com/raphagui/nine-shows-v2/blob/f796b1b9801ca1f9c1b97c0fe5fa517a8fc1832c/reviews/PROTOTYPE_UX_02A_R4_CHECKPOINT.md) | Semana parcial e impedimento de fechamento individual, f796b1b |
| [Entrega UX-02A-R4 integrada](https://github.com/raphagui/nine-shows-v2/blob/b2c2d16fdfafecbcb7cf42d3835aee5e904ea659/reviews/PROTOTYPE_UX_02A_R4_INTEGRADO.md) | Checkpoint b2c2d16, roteiro humano, regressões e comparações |
| [Parecer independente Antigravity UX-02A](../reviews/PROTOTYPE_UX_02A_ANTIGRAVITY_REVIEW.md) | Retorno integral recebido 08/12, achados A/M/B, testes e limites |
| [Avaliação humana UX-02A integrada](../reviews/PROTOTYPE_UX_02A_HUMAN_REVIEW.md) | H01–H07, UX não aprovada no recorte, evidências descritas e próximo refinamento |
| [Registro UX-02A-R3](../reviews/PROTOTYPE_UX_02A_R3_REVIEW.md) | Entrega, testes focais, matriz preliminar e limites antes de Produção |
| [Registro UX-02A-R2](../reviews/PROTOTYPE_UX_02A_R2_REVIEW.md) | Entrega, testes focais, feedback R3 e conferência inicial de regras |
| [Registro UX-02A-R1](../reviews/PROTOTYPE_UX_02A_R1_REVIEW.md) | Escopo aprovado, entrega, testes focais, limites e próximo ato |
| [Registro UX-02A](../reviews/PROTOTYPE_UX_02A_REVIEW.md) | Entrega, evidência técnica focal, feedback humano U02A-F1–F9 e propostas R1; não homologação |
| [UX-02B Produção navegável](design/NINE_UX_STUDY_02_B.html) | Estudo ChatGPT isolado, aceite humano inicial com ressalvas |
| [UX-02B-R1 Produção navegável](design/NINE_UX_STUDY_02_B_R1.html) | Cadastro direto e melhoria visual aceitos no recorte humano; ressalvas refinadas na R2 |
| [UX-02B-R2 Produção navegável](design/NINE_UX_STUDY_02_B_R2.html) | Busca com estados claros, incentivo e anexo visível sem obrigatoriedade, Pix na Produção autorizada; aceite humano inicial desktop |
| [UX-02B-R2.1 Produção navegável](design/NINE_UX_STUDY_02_B_R2_1.html) | Microacabamento derivado da R2 aceita, histórico/reuso/entrega, ensaio focal pendente |
| [Entrega PF01–06 e demonstração HO05](https://github.com/raphagui/nine-shows-v2/blob/89f8559ca0caa8748dff3b6e7aca4ebe3b09ff74/reviews/PROTOTYPE_UX_02B_PF_REPORT.md) | Relatório e matriz do executor; revisão ChatGPT no documento PF abaixo, PF-C01/C02 e PF-L01 pendentes |
| [Correção focal PF-fix](https://github.com/raphagui/nine-shows-v2/blob/0820a1f6519f29527d735dbfea514e0464d99f78/reviews/PROTOTYPE_UX_02B_PF_FIX_REPORT.md) | Entrega corretiva histórica; trava Fee próprio superada por PF-ordinary |
| [PF-team-settlement](https://github.com/raphagui/nine-shows-v2/blob/0cb8ccd1599577480ecc91ab6ff4aaa25e5d2ff7/reviews/PROTOTYPE_UX_02B_TEAM_SETTLEMENT_REPORT.md) | I08–13, repasses/Pix, revisão §17 e residuais R01–04; avaliação humana pendente |
| [PF-guards](https://github.com/raphagui/nine-shows-v2/blob/011dc43d3b01642cfd872d8fa64e8a593728b2d0/reviews/PROTOTYPE_UX_02B_INTEGRATED_GUARDS_REPORT.md) | I01–07; revisão §14, avaliação humana e residuais I08–10/evidence/PDF |
| [PF-integrated](https://github.com/raphagui/nine-shows-v2/blob/a9e96c573a0d85a814a0375fce24fd966082eecf/reviews/PROTOTYPE_UX_02B_INTEGRATED_REPORT.md) | Jornadas novas, fechamento individual e segregação caixa; revisão §11 e I01–03 pendentes |
| [PF-ordinary](https://github.com/raphagui/nine-shows-v2/blob/0d30cef1329a1a46f552c6f3bfefa11452d4926f/reviews/PROTOTYPE_UX_02B_PF_ORDINARY_REPORT.md) | Baixa comum Fee/comissão, fechamento HO05; revisão §6 e reprovação humana de novos Shows §7 em PRODUCT_RECONCILIATION_PF; C06–11 e residuais L02/H06 |
| [Preparação, missão e revisão focal Produção/Financeiro](../reviews/PROTOTYPE_UX_02B_FINANCE_PREPARATION.md) | PF01–06/TPF01–06; baseline Harmonia corrigida definida, reconciliar diff e obter autorização |
| [Registro UX-02B](../reviews/PROTOTYPE_UX_02B_STUDY.md) | Escopo, reconciliação focal, ensaios, feedback humano e refinamentos R1/R2/R2.1; sem autorização de integração |
| [UX-03B navegável R1](design/NINE_UX_STUDY_03_B.html) | Estudo login, início por função, equipes, vínculos/acessos e notificações; evidências/limites no registro UX-03, direção visual aceita |
| [UX-03A navegável](design/NINE_UX_STUDY_03_A.html) | Estudo de exceções multiartistas, gestão e acesso externos; avaliação humana parcial U3-H01–11 |
| [Missão UX-03B T01–06](../reviews/PROTOTYPE_UX_03B_INTEGRATION_MISSION.md) | Integração experimental autorizada: identidade/equipes, N repasses, taxa inicialmente isenta, visual, riders, testes e limites |
| [Entrega integrada UX-03B](https://github.com/raphagui/nine-shows-v2/blob/e5e88dee23b77577ec5cbd35881fedfea44c3bed/reviews/PROTOTYPE_UX_03B_INTEGRATION_REPORT.md) | T01–06 publicados; revisão independente e U3B-R01–04 no registro UX-03, avaliação humana pendente |
| [Missão corretiva UX-03B](../reviews/PROTOTYPE_UX_03B_REFINEMENT_MISSION.md) | R01–04/H06–12, aceites 14/12, execução experimental autorizada, dois checkpoints e testes; sem promoção E5 |
| [Missão de integridade UX-03B](../reviews/PROTOTYPE_UX_03B_INTEGRITY_MISSION.md) | R05–13/H13; escopo preparado, execução condicionada a autorização; preserva Refinement |
| [Entrega integridade UX-03B](https://github.com/raphagui/nine-shows-v2/blob/aec6c16f2f643d6442a28bfcb9507698921dffd3/reviews/PROTOTYPE_UX_03B_INTEGRITY_REPORT.md) | R05–13/H13, relatório/logs do executor; revisão independente no Registro UX-03, R14/R15/H14 pendentes |
| [Missão integrada E5 consolidação/Relatórios](../reviews/PROTOTYPE_E5_CONSOLIDATION_REPORTS_MISSION.md) | Autorizada 14/12: A varredura/R14–15/H14; B UX-04 R3/D07; C lacunas aceitas/NT local; D regressão; homologação humana pendente |
| [Missão focal COM-FIN-01 / microproteções](../reviews/PROTOTYPE_E5_MICROPROTECTIONS_MISSION.md) | Rodada focal autorizada 15/12 (Codex recomendado): proteção contextual, revisão, alçadas, fatos financeiros e regressão focal; E6 após revisão |
| [Missão focal pós-Gemini E5](../reviews/PROTOTYPE_E5_GEMINI_FOCAL_MISSION.md) | Autorizada 15/12; G01/02/06/07 + G03, verificação G04/05, G08 fora do escopo; entrega publicada e revisão focal no registro de consolidação |
| [Revisão independente da consolidação E5](../reviews/PROTOTYPE_E5_CONSOLIDATION_REVIEW.md) | Entrega A–D, RP01–05 reproduzidos, RP06 triagem, recomendação de revisão adversarial e correção focal; não homologação |
| [Parecer adversarial Codex E5](../reviews/PROTOTYPE_E5_CODEX_ADVERSARIAL_REPORT.md) | Retorno integral recebido 15/12; ADV01–17, testes independentes e limites; evidência de auditoria, não aceite |
| [Missão focal pós-auditoria E5](../reviews/PROTOTYPE_E5_CONSOLIDATION_INTEGRITY_MISSION.md) | Correções ADV01–17/RP01–06 por causa comum; A–D entregues, revisão focal e recomendação de portão no registro de revisão; sem promoção |
| [UX-04 R3 Relatórios](design/NINE_UX_STUDY_04_REPORTS_R3.html) | Análise por indicador selecionado, Fee/taxa, gráficos e composição contextual; estudo para avaliação |
| [UX-04 R2 Relatórios](design/NINE_UX_STUDY_04_REPORTS_R2.html) | Estudo analítico, comparações, gráficos, organização em escala e composição rastreável; avaliação pendente |
| [UX-04 R1 Relatórios](design/NINE_UX_STUDY_04_REPORTS_R1.html) | Rastreabilidade de indicadores, Fee separado, composição e origem clicáveis; estudo sintético em avaliação |
| [UX-04 R0 Relatórios](design/NINE_UX_STUDY_04_REPORTS_R0.html) | Estudo navegável sintético, D07, avaliação visual e catálogo pendentes; não integração |
| [Registro UX-03](../reviews/PROTOTYPE_UX_03_STUDY.md) | Recorte, cenários, provas, aceite visual e autorização experimental T01–06 |
| [Briefing UX-02 / UX-03](../reviews/PROTOTYPE_UX_02_BRIEF.md) | Pedido pós-R1: estudos navegáveis Agenda/Comercial/Novo Show/Produção e cenários externos/multiartistas; próximo recorte e limites |
| [Revisão P03-R1](../reviews/PROTOTYPE_P03_R1_REVIEW.md) | Entrega verificada, amostra visual, C4/C5 reproduzidos, homologação pendente |
| [Missão P03-R1](../reviews/PROTOTYPE_P03_R1_MISSION.md) | Autorizada: UX-01-A obrigatório, U1–U5, C1–C3, integração externa mínima e testes |
| [UX-01-A navegável](design/NINE_UX_STUDY_01_A.html) | Referência visual/interativa aprovada pelo operador; laboratório, não homologação financeira |
| [UX-01 original](design/NINE_UX_STUDY_01.html) | Versão avaliada e preservada, anterior ao ajuste de ordem |
| [Estudo integrado pós-P03](../reviews/PROTOTYPE_P03_UX_STUDY.md) | Feedback humano e propostas de perfil Artistas, responsabilidades, mesa Financeiro, sinal/parcelas; aceite visual UX-01 e ajuste A, integração pendente |
| [Revisão de Produto/UX P03](../reviews/PROTOTYPE_P03_UX_REVIEW.md) | Reprovação humana, divergências planejamento/execução e proposta de estudo antes de nova missão |
| [Revisão P03](../reviews/PROTOTYPE_P03_REVIEW.md) | Entrega A–E, evidências, achados C1–C3 e proposta de correção focal R1 |
| [Missão P03](../reviews/PROTOTYPE_P03_MISSION.md) | Execução experimental autorizada, base R3, apuração/carreira/fechamento/PDF/pacote, testes e RF-04 |
| [Missão P02-R3](../reviews/PROTOTYPE_P02_R3_MISSION.md) | Correção focal autorizada B10/B11; homologação adiada, sem apuração P03 |
| [Revisão P02-R2](../reviews/PROTOTYPE_P02_R2_REVIEW.md) | Revisão focal B1–B9, B10 ADMIN, B11 conferência de sinal e roteiro humano |
| [Missão P02-R2](../reviews/PROTOTYPE_P02_R2_MISSION.md) | Refinamento atualizado pré-envio B1–B9: baixa direta, acabamento e Recebimentos; sem fechamento integral |
| [Missão P02-R1](../reviews/PROTOTYPE_P02_R1_MISSION.md) | Execução experimental autorizada: simplificação, Pix/modal, autonomia/correção, A1–A8 e critérios de entrega |
| [Missão P02](../reviews/PROTOTYPE_P02_MISSION.md) | Execução experimental autorizada, baseline, continuidade visual C, testes e limites |
| [Briefing do protótipo E5 / missão P01](../reviews/PROTOTYPE_BRIEF.md) | Jornadas e critérios E5; P01 autorizada, demais fatias candidatas |
| [Direção visual D09/P01-R](design/DIRECTION.md) | Preferências do operador, referências, critérios e direção C aceita visualmente; não homologação funcional |
| [Missão P01-R](../reviews/PROTOTYPE_P01_R_MISSION.md) | Correção funcional e aplicação da direção C; autorizada em 03/12/2026, escopo limitado |
| [Missão P01-R2](../reviews/PROTOTYPE_P01_R2_MISSION.md) | Autorização, análise de lacunas do cadastro, correções focais e refinamento C/mobile; não produto definitivo |
| [Complemento D01: mínimo por artista](decisions/D01-VALOR-MINIMO-ARTISTA.md) | Aceite de aviso não bloqueante, ciência ADMIN, S92 e detalhes abertos; catálogo canônico em SCENARIOS |
| [Revisão ChatGPT P01-R4](../reviews/PROTOTYPE_P01_R4_REVIEW.md) | Evidências, feedback humano, R4-P1/P2 e S93–94 candidatos |
| [Revisão ChatGPT P01-R4.1](../reviews/PROTOTYPE_P01_R4_1_REVIEW.md) | Evidência, feedback de vendedor/operador, propostas S95–100 e aceite posterior (missão R4.2) |
| [Revisão ChatGPT P01-R4.3](../reviews/PROTOTYPE_P01_R4_3_REVIEW.md) | Revisão focal, aceite humano inicial de P01, limites e checkpoint de modularização/retomada |
| [Missão P01-R4.3](../reviews/PROTOTYPE_P01_R4_3_MISSION.md) | Correção focal autorizada, teto de parcelas D04/D05, S97/98/101/102, testes e limites |
| [Revisão ChatGPT P01-R4.2](../reviews/PROTOTYPE_P01_R4_2_REVIEW.md) | Feedback humano, triagem S97/98, S101/102, proposta focal e aceite posterior |
| [Missão P01-R4.2](../reviews/PROTOTYPE_P01_R4_2_MISSION.md) | Seis melhorias autorizadas S95–100, critérios de regressão e limites |
| [Missão P01-R4.1](../reviews/PROTOTYPE_P01_R4_1_MISSION.md) | Microcorreção autorizada, S93/S94, preservação de dados; mínimo futuro |
| [Missão P01-R4](../reviews/PROTOTYPE_P01_R4_MISSION.md) | Refinamentos autorizados R3-P1, cadastro internacional, campos visíveis, calendário e popup; laboratório |
| [Missão P01-R3](../reviews/PROTOTYPE_P01_R3_MISSION.md) | Correção focal autorizada da ordem, cliente obrigatório e troca de vínculo; laboratório |
| [Revisão ChatGPT P01-R3](../reviews/PROTOTYPE_P01_R3_REVIEW.md) | Parecer, evidências S86/S87, limites e roteiro humano; recomenda homologação experimental |
| [Revisão ChatGPT P01-R2](../reviews/PROTOTYPE_P01_R2_REVIEW.md) | Evidências, ordem cadastro 1.x somente leitura, decisão cliente obrigatório e proposta focal; sem homologação |
| [Revisão ChatGPT P01-R](../reviews/PROTOTYPE_P01_R_REVIEW.md) | Evidências, parecer visual, R1-A/B e roteiro de homologação; sem aceite funcional |
| [Revisão ChatGPT P01](../reviews/PROTOTYPE_P01_REVIEW.md) | Revisão independente, evidências, R01–R07, UX e próximos passos; não homologação |
| [CONFLICT_MATRIX](CONFLICT_MATRIX.md) | Índice modular C01–C59 (C48 ausente), proposta para discussão |
| [MIGRATION_STRATEGY](MIGRATION_STRATEGY.md) | Estratégia conceitual de migração gradual, D08 e critérios de transição |
| [Estudo E6 de viabilidade](../discovery/E6_FEASIBILITY.md) | Pesquisa inicial de infraestrutura, alternativas arquiteturais, evidências e pendências; sem escolha definitiva |
| [Proposta E6.2 de arquitetura](../discovery/E6_ARCHITECTURE.md) | Fronteiras de domínio, coordenação transacional, UX, alternativas e critérios de prova; não arquitetura aprovada |
| [Proposta E6.3 de dados e segurança](../discovery/E6_DATA_SECURITY.md) | Identidades, relações conceituais, matriz mínima de autorização, invariantes e provas transacionais; sem schema/aceite definitivo |
| [Proposta E6.4 de integrações e migração](../discovery/E6_INTEGRATIONS_MIGRATION.md) | Contratos conceituais Google/R2/PDF/e-mail/cron, exportação seletiva D08 e recuperação; sem execução |
| [Plano E6.5 de provas tecnológicas](../discovery/E6_VALIDATION_PLAN.md) | Critérios, autorizações, histórico V13–38 e portão; laboratório Hostinger executado no recorte V38 |
| [Relatório Hostinger V38](../discovery/E6_HOSTINGER_VALIDATION_REPORT.md) | Matriz V01–09, provas nativas Prisma, integridade, PDFs, tarefas simuladas, recuperação, evidências, limitações e parecer candidato |
| [Parecer V39 e aprovação V40](../discovery/E6_GATE_RECOMMENDATION.md) | Direção arquitetural aceita, portão E7.0 limitado em paralelo à HO06, delta E5/E4/D08 e limites |
| [Missão E7.0 — fundação](../reviews/E7_0_FOUNDATION_MISSION.md) | Escopo autorizado e preparado, checkpoints A/B/C, critérios de aceite, base e limites; execução na branch exclusiva |
| [Relatório E7.0](../reviews/E7_0_FOUNDATION_REPORT.md) | Implementação, checkpoints A–C, evidências, matriz de transferência e limitações |
| [Relatório E6.5 local](https://github.com/raphagui/nine-shows-v2/blob/9a2744cda60f592571490439cbff4f63b17d36cd/discovery/E6_LOCAL_VALIDATION_REPORT.md) | Execução local publicada em lab/e6-feasibility, evidência do executor; ver V13 para revisão e limites |
| [Relatório complementar V14](https://github.com/raphagui/nine-shows-v2/blob/4a28de10898d7b9fabb72451ef1f2c799fcb476c/discovery/E6_PRISMA_COMPLEMENT_REPORT.md) | Prova focal bloqueada pelo proxy antes do download; V02 continua parcial, ver V15 |
| [Relatório V17-A](https://github.com/raphagui/nine-shows-v2/blob/5e9cc40b12aadf8a1a34e603ca8903d17af6c02e/discovery/E6_HOSTINGER_READY_REPORT.md) | Pacote experimental publicado e revisado no V19; ZIP/checksums conferidos, sem ensaio host |
| [LEGACY_REFERENCES](LEGACY_REFERENCES.md) | Referências históricas e triagem de manutenção 1.x, não backlog 2.0 |

GitHub remoto/código/migrations/diff/CI determinam estado técnico. DECISIONS determina decisões de produto aceitas; master detalha requisitos e hipóteses. Evidências futuras em discovery/ e reviews/ com referências no documento responsável; não criar pastas vazias ou duplicar dossiês. Referência histórica: [caderno original](https://github.com/raphagui/nine-music-shows/blob/7adb7796a6542d6b953ae1e59a073c4249676df7/docs/NINE_SHOWS_2_0_CADERNO_MESTRE.md), [issue #826](https://github.com/raphagui/nine-music-shows/issues/826). Não importar histórico integral de 1.x nem tratar regras antigas como especificação.

| [Relatório V25](https://github.com/raphagui/nine-shows-v2/blob/f7c12aff798b9b56474cf3a386eab69024e55b36/discovery/E6_HOSTINGER_CLI_COMPAT_REPORT.md) | Correção focal do contrato de bancos e ZIP exclusivamente CLI privado, testes locais, provisionamento pendente |

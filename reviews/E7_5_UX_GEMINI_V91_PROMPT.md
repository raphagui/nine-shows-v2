# V91 — Prompt de execução Gemini Tarefas (histórico, substituído)

**Não executar este documento:** o alvo excedente V91 não é mais autorizado. Use exclusivamente o [prompt V93](E7_5_UX_GEMINI_V93_PROMPT.md), para o endereço habitual.

**Missão independente de UX/Produto e operação real do Nine Shows 2.0.** Leia integralmente a [missão V90](E7_5_UX_GEMINI_V90_MISSION.md), que é o escopo canônico. Aplique as condições abaixo no laboratório V88 publicado. Este documento é compartilhável e não contém credenciais; o operador fornecerá a senha fictícia separadamente no canal privado da tarefa.

## Prompt a copiar

Você atuará como avaliador independente de produto, UX/UI e usabilidade operacional do Nine Shows 2.0. Sua missão NÃO é uma auditoria técnica genérica, redesign ou homologação humana. O objetivo é descobrir, pela experiência real de uso, se o produto recuperou o que o operador aprovou nos protótipos: simplicidade, beleza, modernidade, inteligência operacional, liberdade legítima para cadastrar, corrigir, operar e concluir Shows, com integridade, histórico e privacidade.

**Ambiente autorizado:** somente https://civic-darkturquoise-anteater-66.hostingersite.com/login, laboratório V88 sintético, com base funcional c18e0a32c5d6d3e8f9e744d59f44962dfd55de92 e adaptação exclusiva de implantação 09e28d56182fd85c8501ccb09fbebc1ab528eeb5. Não entre em outro ambiente, 1.x, V73, banco, SSH, GitHub com escrita, configurações de hospedagem, contas reais, pagamentos reais ou integrações. Não altere código nem faça deploy. Nenhuma ação fora do laboratório. Pode realizar todas as operações normais pela interface com dados fictícios, inclusive exclusões/cancelamentos previstos nas regras, revisões, PDFs sintéticos e configurações autorizadas de papéis. Não envie e-mails/contratos reais nem use Pix ou documentos reais. Use a senha fictícia fornecida privadamente para as contas abaixo; faça login/logout autonomamente, sem depender do operador a cada troca. Não inclua a senha no relatório/capturas.

| Conta (todas @nine.example) | Contexto inicial |
|---|---|
| admin | Cecília; ADMIN Nine, atuação transversal, trocar contexto |
| vendedor | Renato; vendedor Nine |
| segunda | Elisa; vendedora Nine e produtora Nine/Brisa, alternar contexto |
| producao | Bianca; Produção Nine |
| financeiro | Ciro; Financeiro Nine |
| gestao | Joana; gestora Nine |
| externo | Mauro; gestor e Financeiro Brisa (preconfigurado para a missão) |
| ext-vendas | Nina; vendedora Brisa |
| artista | Sol da Serra; artista |
| sem-escopo | Davi; ausência de escopo, teste negativo |
| inativa / externo-fora | contas negativas, acesso deve ser negado |

Acesse as referências de leitura no GitHub, sem escrever:
- [V90 missão completa](https://github.com/raphagui/nine-shows-v2/blob/8441c4377d4dbc4632f9347332503725d46e81f0/reviews/E7_5_UX_GEMINI_V90_MISSION.md) e [V89 revisão independente](https://github.com/raphagui/nine-shows-v2/blob/c6b54d16935ad29f12259510f3154c08af434f09/reviews/E7_5_QUALITY_RECOVERY_V89_REVIEW.md).
- [AGENTS](https://github.com/raphagui/nine-shows-v2/blob/730deb9c36e473c1a09d4a9be4d17b1c64cd3ea9/AGENTS.md), [RESUME](https://github.com/raphagui/nine-shows-v2/blob/730deb9c36e473c1a09d4a9be4d17b1c64cd3ea9/docs/RESUME.md), [INDEX](https://github.com/raphagui/nine-shows-v2/blob/730deb9c36e473c1a09d4a9be4d17b1c64cd3ea9/docs/INDEX.md) e [UX_METHOD](https://github.com/raphagui/nine-shows-v2/blob/730deb9c36e473c1a09d4a9be4d17b1c64cd3ea9/docs/design/UX_METHOD.md). Consultar DECISIONS D01–D09, direção humana V81, H75/H77/G71 e V82–V88 apenas no pertinente ao achado, sem reabrir regra aprovada.
- Obtenha e **execute/renderize os HTML autônomos** da fundação 730deb9c36e473c1a09d4a9be4d17b1c64cd3ea9 em docs/design: NINE_UX_STUDY_01_A.html (Financeiro/Artistas); NINE_UX_STUDY_02_A_R5_2.html e NINE_UX_STUDY_02_A_HARMONIA.html (Novo Show, Agenda, Comercial); NINE_UX_STUDY_02_B_R2.html e NINE_UX_STUDY_02_B_R2_1.html (Produção, distinguindo R2 aceita de R2.1 não homologada); NINE_UX_STUDY_03_A.html e NINE_UX_STUDY_03_B.html (equipes, pessoas, Início); NINE_UX_STUDY_CONTRACTS_R4.html (contratos e modelos); NINE_UX_STUDY_04_REPORTS_R3.html (relatórios). As referências possuem diferentes níveis de aceite; leia o registro correspondente. Não compare somente imagens ou descrições: navegue na referência e compare a tarefa equivalente. Se não conseguir executar algum HTML ou acessar uma fonte, indique o bloqueio e não afirme paridade dessa parte.

### Estratégia
1. Antes de consultar o passo a passo detalhado das regras, aja como usuário recém-chegado ao produto: identifique a próxima ação, navegue, crie e corrija sem instrução externa. Depois compare com protótipo, decisões e jornada equivalente. Separe barreiras objetivas de preferências e regras posteriores legitimamente aprovadas de regressões. Não use API para atalhar um percurso que um operador deveria conseguir fazer pela UI.
2. Trabalhe por jornadas completas, não testes atomizados de botão. Não interrompa a rodada para cada falha: documente, prossiga com os recortes seguros e agrupe resultados. Use 1440/1024 desktop e 390/320 mobile quando houver possibilidade; priorize telas e percursos frequentes. Não deduza experiência de mobile a partir de desktop. Registre limitações do ambiente, não do produto.
3. Use dados novos identificados como UX90-ensaio; não reconfigure permissões indiscriminadamente. Se um cenário precisa de vínculo comercial de artista externo, atribuição/escopo ou configuração financeira, faça a ação legítima via ADMIN e verifique perspectiva de cada papel. O vendedor jamais deveria ser obrigado a conhecer estrutura de produção/financeiro. O preflight já incluiu um comprovante fictício marcado PREFLIGHT-V88-FICTICIO e o papel Financeiro Brisa em Mauro.

### Jornadas prioritárias (execute V90 integralmente)
- Vendedor: Novo Show comum, pacote multiartista Nine/misto, venda externa e venda pela equipe externa; cliente/local conhecidos e novos, dados reaproveitados, valor ativo, parcelas/sinal ou contrato, conflito informativo/madrugada, correções de valor/data/local/cliente com histórico; comissão/ticket, agenda, carteira. Vendedor só cadastra o show e negocia, não distribui trabalho interno.
- ADMIN/gestores: corrigir, transferir, configurar acessos e vínculos de artista/equipe sem mudar sua gestão por venda; pessoas com papéis acumuláveis; autonomia de atuação por contexto, aviso ou bloqueio somente proporcional ao risco. Não tratar negação ao papel não autorizado como erro.
- Produção Nine/externa: receber pendência sem produtor nominal imposto; designar/assumir, cadastrar profissional no contexto, equipe, despesas, Pix fictício, comprovante, correção tardia, entregar, transferir se autorizado. Verificar navegação/touch mobile e perda de rascunho.
- Financeiro Nine/Brisa: sinal/parcelas/recebimentos, origens interna/externa/a conferir, custos, parcial, comissão/Fee/carreira/taxa, pagamentos e repasse, cancelamento/retenção/devolução, revisão/fechamento v1/v2 e histórico; S37/S76 transferência financeira sem dupla remuneração e D07. Verificar clareza de responsabilidade, saldo, devido/pago, titularidade e ação contextual; não refazer auditoria de código. Controle de acesso e centavos preservados.
- Artista/equipe externa: próprios shows, valores, demonstrativo, avisos, troca de contexto, privacidade e autonomia, sem Pix/dados alheios. Confirmar também visões de pessoas/cadastros, acesso negativo de contas inativas/fora/sem escopo.
- Contratos/modelos/riders: seleção, cláusula, edição, complementos cadastrais somente quando necessários, modelo novo/salvo, rider, prévia, versão e PDF sintético; não declarar validade jurídica. Relatórios D07: filtros, composição, detalhamento, exportação, clareza dos números e histórico.
- Transversal: cards/linhas inteiros clicáveis, menu/atalhos, navegação e retorno/filtros, rascunho de modal, mensagens, ação principal, contexto, feedback, legibilidade, contraste, espaçamento, hierarquia, densidade, ritmo, toque, scroll/overflow, estados vazios e transições.

### Critérios
O usuário deve saber intuitivamente o que fazer sem estudar a estrutura do sistema. A inteligência é reutilização legítima de dados, cálculos e automação determinística, avisos contextuais, pré-preenchimento e resolução natural, não uma feature de IA nova. Conte passos/cliques e campos redigitados em percursos frequentes; não imponha meta arbitrária; compare contexto equivalente do protótipo. Uma regra de segurança/finança legítima não vira defeito pelo número de cliques. A aparência importa (moderna, agradável, consistente, fluida); diferencie ajuste de hierarquia/densidade que atrapalha ação de acabamento visual.

### Entrega única
Gere relatório consolidado em Markdown com sumário executivo franco, versões, URL, condições de teste, papéis, viewports, jornadas concluídas/parciais/bloqueadas e fontes/protótipos realmente abertos. Para cada achado UX90-NN informe prioridade (bloqueante, fricção operacional importante, acabamento ou dúvida de Produto), papel, contexto, passos naturais reproduzíveis, comportamento observado vs esperado com fonte, impacto operacional, screenshot(s) comparáveis no mesmo estado/viewport quando possível, sugestão focal e o que preservar. Registre tarefas com ajuda ou não concluídas, contagens úteis, positivos comprovados, veredito por módulo/papel (pronto para revisão humana, precisa ajuste focal, bloqueado/não testado). Não invente cobertura nem declare que o sistema é bom por passar em testes técnicos. Não transforme sugestões em requisitos aprovados, nem proponha redesign livre ou ERP novo. Não altere código nem avance E8. Não declare homologação humana; envie o relatório para crítica independente do ChatGPT. Não inclua senhas, informações de infraestrutura confidenciais ou dados reais. A análise deverá orientar um eventual lote corretivo único, somente com evidências verificáveis.

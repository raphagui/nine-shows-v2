# Registro de decisões e questões abertas

Status: PROPOSTA, ABERTA, ACEITA, REJEITADA, SUBSTITUÍDA. Decisão de negócio requer aceite do operador; decisão técnica delegada pode ser registrada com justificativa, alternativas, evidência e consequências. Nenhum parecer de IA é aceite automático. Não confundir direção de descoberta com autorização de execução. Registrar ID, data, responsável pelo aceite, motivo, alternativas, impacto e referência; apontar substituição em vez de apagar histórico.

## Diretrizes de trabalho registradas em 01/12/2026
- DT01 | Direção expressa do operador: estudar reconstrução independente, não copiar automaticamente código/fluxos da 1.x. Stack e escopo definitivo ABERTOS.
- DT02 | Direção expressa: contrato formal opcional conforme necessidade do evento, sinal como jornada predominante (~90% é estimativa operacional), correções intuitivas e auditáveis. Política específica de confirmação, contrato obrigatório por caso e tratamento de exceções ABERTOS.
- DT03 | Direção expressa: separar Nine Shows e Nine Music, estudar parceiros e eventual oferta da ferramenta; modelo financeiro e multiempresa ABERTOS.
- DT04 | Direção expressa: ChatGPT centraliza síntese e recomendações técnicas; outras IAs dão parecer, operador decide negócio e autoriza ações relevantes. Protocolo em AGENTS.md.
- DT05 | Proposta inicial: duas interfaces para o mesmo motor financeiro, ficha e planilha; validar UX e viabilidade antes de aceitar.
- DT06 | Decisão operacional delegada nesta sessão: documentação nova em branch dedicada, sem merge ou código; regras de continuidade em AGENTS.md e RESUME.md. Não equivale a decisão de arquitetura.

## Questões abertas
D01 política de sinal/contrato, obrigatoriedade por caso e agenda/expiração. D02 identidade Evento/Acordo/Apresentação, pacote com datas diferentes. D03 fronteiras multiempresa, venda compartilhada, titularidade e acesso. D04 regra de alocação comercial/custos, Fee/comissão, logística e déficits. D05 momento e critérios de fechamento individual/ajuste posterior. D06 escopo Produção e funções a eliminar. D07 indicadores e data/denominador. D08 stack, banco, integrações, plano de migração e implantação. D09 protótipo e identidade visual. Nenhuma fechada tecnicamente.

## Refinamento da etapa 3 (01/12/2026)
Direção expressa do operador nesta retomada: aproveitar investigação com ressalvas, preservar D/S canônicos, separar manutenção 1.x, não solicitar auditoria completa novamente, discutir modelo macro/matriz, migração gradual, autonomia financeira, correções auditáveis, Produção enxuta e independência sinal/contrato/confirmação; sem implementação ou stack. Registro da evidência em [DISCOVERY_REVIEW](../discovery/DISCOVERY_REVIEW.md). Não constitui aceite de cada proposta abaixo.
| ID canônico | Proposta / questões para aceite humano (ABERTA) | Alternativas e impactos |
|---|---|---|
| D01 | Confirmação comercial provisória por aceite + sinal declarado, conferência paralela, contrato conforme caso; definir mínimo de evidência, política sem sinal, reservas, conflitos, prazos e reação a não localizado | Esperar conferência protege risco mas atrasa; declaração imediata com limites protege agenda sem inventar caixa; assinatura pode ser base separada. Definir atos irreversíveis que aguardam validação. S05/S17. |
| D02 | Acordo agrega venda, apresentação mantém identidade e evento é contexto; projeto Produção compartilhável | Uma venda com múltiplas datas/locais vs desdobrar só quando acordo realmente distinto; cancelamento/alteração individual com efeito no conjunto. S06/S07. |
| D03 | Separar empresa, carteira, artista, executor, recebedor/pagador, devedor/credor, beneficiário e acesso; defaults não absolutos | Escopo simples por organização, concessão contextual a colaboradores; sem portal/SaaS prematuro. S02/S10. |
| D04 | Fee e comissão bases independentes por regra, destino de logística e déficit explícitos; rateio direto/comum e sugestão revisável | Bruto, cachê original/ajustado, fixo ou percentual; custo previsto não real; não inferir saldo sem dono, não forçar proporcional. S01/S02/S03/S12/S13. |
| D05 | Autonomia Financeiro para corrigir e pagar dentro de alçada; diferenciar erro de registro, dinheiro real, obrigação e regularização tardia; fechamento individual quando dependências comuns satisfeitas | Aprovação extra apenas por impacto; definir se fechamento econômico com pendência de quitação é legítimo, adiantamento, fonte de caixa e limites; não apagar histórico. S04/S08/S14/S18. |
| D06 | Produção leve, custo uma vez, equipe/contexto e prestação; checklist opcional como hipótese | Manter recursos comprovadamente usados; separar execução externa, papel composto e custos; não exigir tarefa artificial. S06/S10. |
| D07 | Indicadores com fato, data/fuso, escopo, fonte, denominador, regra de cancelamento e drill-down | Venda histórica ≠ carteira ativa ≠ caixa; acordo ≠ apresentação; relatório por empresa e acesso. S02/S06/S07. |
| D08 | Estratégia de migração gradual por dependências e autoridade única de escrita; preservar IDs/história e obrigações abertas | Comparar coexistência por grupos vs corte único, piloto simples, arquivo histórico acessível; validação Hostinger/Node/Next/ORM/DB/filas e viabilidade só no portão 6. S15/S16. |
| D09 | Ficha única e matriz tipo planilha, navegação por ação/papel, detalhes sob demanda | Validar com exemplar anonimizado e protótipo, sem inventar tempo/cliques; PDF demonstração por escopo. |

## Registro de rejeições/substituições
Retificações de interpretação, não novas políticas: rejeitada inferência de vazamento ARTISTA pela mera resposta de getAnalyticsOverview, causa CRLF universal sem reteste, descarte de checklist/funil por fotografia, bloqueio geral NINE_ENVIRONMENT na ferramenta ADMIN 1.x (decisão anterior superadora), migração só de saldos ativos ou arquivo por status, escolha de stack por LOC. Ver DISCOVERY_REVIEW. Não renumerar D01–D09; nenhuma fechada nesta retomada. Nenhuma autorização de implementar, migrar, alterar produção, merge ou deploy.

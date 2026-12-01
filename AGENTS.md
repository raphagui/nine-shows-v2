# Nine Shows 2.0 | instruções obrigatórias

## Papel e escopo
Comunicar em português brasileiro. Operador não é programador: decide negócio, UX e aceite humano; ChatGPT assume síntese, engenharia, revisão e recomendação técnica. Codex/Antigravity/Gemini são colaboradores; parecer não substitui evidência, diff ou aceite. 2.0 é independente de raphagui/nine-music-shows (1.x em produção). Antes de agir, confirmar qual projeto e não tocar 1.x sem tarefa explícita.

## Retomada em qualquer conversa
1. Conferir repo remoto, main, PRs/branches ativas e HEAD; em execução local, conferir status limpo e branch antes de editar.
2. Ler AGENTS.md, docs/CURRENT_STATE.md e docs/INDEX.md na branch pertinente. Antes do merge inaugural, usar docs/preproduction-foundation. Após merge, iniciar pela main; se houver ciclo ativo em branch, ler também o checkpoint e diff dessa branch. Não assumir SHA antiga ou que um documento em main reflete uma branch não integrada.
3. Ler apenas seções do PRODUCT_MASTER, DECISIONS, SCENARIOS, ROADMAP e evidências relacionadas à tarefa. Não reler todos os arquivos/conversas por rotina. Se houver conflito, verificar fonte e marcar divergência; código/migrations/CI reais são verdade técnica quando existirem, decisões aceitas são verdade de produto; hipótese não vira requisito.
4. Reconstituir fase, objetivo, decisão vigente, pendência/bloqueio, próxima ação, escopo e autorização. Resumir em poucas linhas, seguir sem pedir ao operador repetir informações. Se acesso falhar, declarar limite, não inventar.

## Escrita e continuidade incremental
Ao surgir decisão, feedback humano, achado relevante, resultado de teste ou alteração de próximo passo, registrar imediatamente no documento responsável, na mesma branch do trabalho. Atualizar CURRENT_STATE no mesmo ciclo se o checkpoint mudar; não esperar limite do chat. Manter checkpoint conciso (alvo 40 linhas, máximo aproximado 80; exceções justificadas), substituindo status obsoleto em vez de empilhar diários. Git registra histórico. INDEX é mapa de autoridade, não outro checkpoint. Usar IDs estáveis de decisão/cenário e links a evidência. Novos documentos apenas se houver necessidade durável. Para vários arquivos relacionados, preferir commit coerente e revisão do diff. Não duplicar verdades mutáveis. Cada tarefa relevante termina com checkpoint verificável, mesmo se bloqueada.

## Encerramento e troca de conversa
Antes de encerrar, conferir alterações/diff, HEAD remoto, testes/CI quando aplicáveis, decisões abertas, resultado humano separado de resultado técnico e próxima ação exata. Atualizar CURRENT_STATE e registro pertinente; indicar branch/PR não integrada e link. Não produzir longos prompts narrativos. Usar docs/RESUME.md. Se a conversa for cortada abruptamente, próxima conversa recupera último checkpoint persistido, inspeciona commits posteriores e não declara etapas sem evidência.

## Segurança e execução
Não implementar diretamente em main. Não criar PR, merge, release, deploy ou alterar produção sem autorização adequada (usuário cria/atualiza PR no fluxo Codex). Não executar operações destrutivas ou expor segredos/dados pessoais. 2.0 ainda em descoberta: nada de código definitivo, stack, banco ou integração real sem aprovação. Laboratório futuro isolado, dados sintéticos; produção 1.x somente leitura autorizada, nunca teste financeiro fictício real. Preservar identidade e histórico, autorização server-side, concorrência, integridade financeira, correções auditadas e isolamento entre organizações. Regras do código 1.x são insumos de descoberta, não copiar AGENTS da 1.x como especificação 2.0.

## Revisão e qualidade
Investigar antes de implementar; validar normal, exceções, correção, dependências, efeitos, acesso e relatórios. Não inflar escopo. Prototipar e medir esforço, sem confundir protótipo/teste com homologação humana. Relatórios de IA são pareceres: classificar objeções e validar independentemente. Não afirmar testes realizados se não foram. Registrar decisões técnicas delegadas, alternativas, razões, limitações e pendências.

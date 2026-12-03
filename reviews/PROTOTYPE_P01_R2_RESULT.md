# P01-R2 · Resultado do refinamento Comercial e Agenda

Entrega experimental para revisão do ChatGPT. A R2 mantém a direção C e desenvolve as três frentes autorizadas na ordem A, B e C. O operador abriu a R1 offline no celular, conforme o relato registrado na fundação. A avaliação humana da R2 segue pendente. [Missão P01-R2](https://github.com/raphagui/nine-shows-v2/blob/49d60d23c982b5d5011752e6d8979b8a0e0fbb6e/reviews/PROTOTYPE_P01_R2_MISSION.md)

## Referências verificadas

| Item | Referência |
| --- | --- |
| Repositório e branch | `raphagui/nine-shows-v2`, `prototype/e5-commercial-agenda-r2` |
| Código de partida | R1 em `4524e299bd61374d9dcc3a8b3667db366aa13454` |
| Fundação documental | `49d60d23c982b5d5011752e6d8979b8a0e0fbb6e` |
| Checkpoint da frente A | `44236e3` |
| Código, HTML, provas e teste integral | `f92e4072ed20cd56b772aa204b876b54d1245c4a` |
| HEAD de entrega | Commit subsequente, com este relatório e o checkpoint |
| Main e PR #1 | `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 aberta e sem integração. |

Workspace limpo na partida. Para revisar, use `git diff --stat 4524e29..HEAD` e `git log --oneline 4524e29..HEAD`. Leitura focal de D01/D02/D03/D04/D05/D09, dos cenários citados na missão, da revisão R1 e do estudo original C, blob `d13dbc7abfe22c33563f5a702b923f8e985842ad`. As mudanças foram publicadas exclusivamente na branch R2. [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1) · [Direção C](https://github.com/raphagui/nine-shows-v2/blob/49d60d23c982b5d5011752e6d8979b8a0e0fbb6e/docs/design/DIRECTION.md)

## A · Autonomia e compromisso

- **R1-A.** Reproduzido no código R1: após adiar e reagendar para 07/12, editar para 28/11 deixava o Show confirmado na projeção ativa. Na R2, editar a alocação de um compromisso vigente ou reativado usa o dia sintético de 02/12/2026 como referência e considera D+1 na data efetiva. O caminho **Corrigir data de fato ocorrido** permite corrigir uma ocorrência anterior ao dia de teste, conserva o ID, as datas da revisão e as evidências, e projeta a ficha no Histórico. O estado comercial continua distinto de realização, recebimento e fechamento financeiro. Negociações incompletas e o registro histórico de fechamento da R1 continuam disponíveis.
- **R1-B e S82.** Reproduzido no código R1: era possível mover um confirmado para Luna Vale em 06/12 às 18:00 com a restrição inequívoca detectada. A R2 verifica a nova alocação tanto na edição quanto no reagendamento. Se o bloqueio for aplicável, a proposta fica no formulário e o compromisso anterior ou o adiamento são preservados. Ajustes independentes e compromissos preexistentes no mesmo horário ficam disponíveis. Em pacote, só a evidência válida no escopo escolhido pode confirmar. O aviso entre Shows segue informativo.
- **Caso candidato para revisão humana.** Se houver evidência de um compromisso efetivamente ocorrido em data indisponível, preservar os dados e a evidência no contexto autorizado, revisar cronologia, data efetiva, alcance e alçada, e decidir o registro com quem pode validá-lo. A simulação mantém os valores digitados quando o bloqueio ocorre. Exceção à indisponibilidade, atraso de sincronização, D+1, horário a definir e travessia do dia seguem como bordas abertas. A correção histórica implementada trata ocorrências anteriores ao dia de teste. A disponibilidade da fixture de 06/12 fica visível no mês, dia e lista mesmo sem apresentação. [Complemento de disponibilidade](https://github.com/raphagui/nine-shows-v2/blob/49d60d23c982b5d5011752e6d8979b8a0e0fbb6e/docs/decisions/D01-DISPONIBILIDADE.md)

## B · Cadastro e confirmação

| Frente | Resultado |
| --- | --- |
| Apresentação primeiro | O formulário abre em evento/artista, seguido de agenda, radar e local. Contratante e contato ocupam bloco próprio. O acordo vem depois. Evento e artista bastam para salvar a negociação. Adicionar apresentação é opcional, preserva campos já digitados, reutiliza o contexto comum e mantém preços, confirmação e IDs individuais. O rascunho retorna na mesma sessão e no mesmo perfil. |
| Carteira e local | Busca no seletor e criação inline de cliente e local. O cliente e o contato comercial ficam na carteira do responsável. O local tem nome, cidade e endereço reutilizáveis. Contato e endereço operacionais são editáveis por Show. O ADMIN pode usar a carteira do responsável na ficha autorizada. Outro vendedor consegue reutilizar o local pelo catálogo, com a carteira de origem fora de sua projeção. Duplicidade de identidade continua uma questão a avaliar. |
| Composição | Opções experimentais para global não discriminado, cachê integral, cachê com logística discriminada e contratante responsável pela logística. Valores informados são retidos em centavos. Quando ambos os componentes são conhecidos, a interface apresenta o total. A discrepância entre total declarado e soma fica explícita e ambas as informações permanecem registradas. Em pacote, valor global conhecido e alocação por Show desconhecida continuam distintos. Valor próprio informado fica em seção opcional, sem cálculo de divisão. |
| Parcelas e sinal | Valor e data são opcionais por parcela. Há texto livre para condições. O caso de acordo de R$ 5.000,00 com parcelas de R$ 2.000,00/R$ 3.000,00 e sinal ocorrido de R$ 500,00 foi exercitado. A evidência do sinal conserva data, valor e estado de conferência. Parcelas e histórico ficam preservados após confirmar e corrigir condições. |
| Ações e documentos | **Salvar negociação** é a ação principal. **Salvar e confirmar** abre diretamente a via escolhida e ainda exige a evidência correspondente. Ao corrigir data depois de um erro na confirmação, o preenchimento da evidência fica disponível. O rascunho de contrato de teste reaproveita os dados da apresentação, do cliente, do local e das condições. Anexar um contrato sintético após o sinal mantém a confirmação original. Reenvio do mesmo ato usa o ID da apresentação ou da submissão. |

Versões de termos, composição e parcelas são registradas no histórico da simulação. Regras de rateio, Fee, comissão, carreira, custo, caixa, saldo, quitação e assinatura jurídica continuam fora desta missão. A fundação registrou posteriormente exclusividade, rider reutilizável e passagem de som/ensaio, S83–S85, para reconciliação no retorno. Esses itens ficam no complemento próprio. [Condições especiais pós-baseline](https://github.com/raphagui/nine-shows-v2/blob/49d60d23c982b5d5011752e6d8979b8a0e0fbb6e/docs/decisions/D01-CONDICOES-ESPECIAIS.md)

## C · Refinamento visual

A direção C mantém wordmark, Inter, superfícies claras, lima seletivo e barra superior desktop. No celular, a Agenda oferece os filtros compactados com seleções visíveis e as opções Mês, Dia e Lista logo acima do calendário. A programação começa mais cedo. A busca e as situações permanecem visíveis no Comercial. Foram reduzidos contornos de avisos e editores contextuais e agrupados os avisos secundários no radar. A ficha coloca recuperação, reagendamento e edição comercial no painel principal. Os controles de confirmação ficam no cabeçalho da ficha e próximos ao formulário de criação. A barra de ações mobile considera área segura e a redução do viewport visual causada pelo teclado. A emulação cobre toque e foco, com teclado físico/virtual real reservado para a avaliação humana.

## Verificação e resultados

Linux Cloud, Node.js 24.22.3, npm 11.19.1, Playwright 1.58.2, Chromium 156.0.8078.79 e axe-core 4.11.1. Navegador headless em 1440 × 900, 1024 × 900, 390 × 844 e 320 × 740.

| Comando em `prototype/` | Resultado |
| --- | --- |
| `npm ci` e `npm run build:offline` | Instalação de ferramentas e geração do HTML concluídas. |
| `npm test` | **20 passaram, 0 falharam.** Regressões anteriores, R1-A/B, autorização de catálogo, centavos, composição, parcelas e reenvio. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:browser` | **14 passaram, 0 falharam.** Inclui fluxos desktop/mobile, teclado e toque, estados vazios e de erro, permissões simuladas, S12/S23/S24/S68/S72/S80–S82 e execução offline. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:a11y` | Cinco rotas em quatro larguras. Sem overflow horizontal, violações ou resultados inconclusivos na triagem automatizada WCAG 2.0/2.1 A/AA. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run evidence` | **18 capturas** com inspeção visual das jornadas principais. |
| `git diff --check 4524e29..HEAD` | Sem erros de whitespace. A branch não contém um workflow de CI. |

A frente A passou em 17 testes de domínio e 11 de navegador antes da ampliação. Na primeira rodada da frente B, o seletor de teste de local também encontrava o novo campo de busca. Os localizadores passaram a usar o rótulo exato, com as mesmas asserções. Durante a inspeção visual, a captura longa do cadastro passou a usar viewport estendido para exibir os blocos completos. Nenhuma medição de tempo ou cliques, comparação com planilha real, leitor de tela ou teste físico da R2 foi realizada. [Log bruto](evidence/p01-r2/verificacoes.log)

## Evidências

| Jornada | Captura |
| --- | --- |
| Agenda e dimensões | [Desktop](evidence/p01-r2/01-agenda-desktop.png) · [Mobile](evidence/p01-r2/02-agenda-mobile.png) · [1024 px](evidence/p01-r2/03-agenda-1024.png) |
| Comercial | [Mobile com filtro compacto](evidence/p01-r2/04-comercial-mobile.png) · [Desktop](evidence/p01-r2/05-comercial-desktop.png) |
| Cadastro e catálogos | [Blocos completos a 1440 px](evidence/p01-r2/06-cadastro-inicial.png) · [Criar local](evidence/p01-r2/07-criar-local-no-show.png) · [Criar cliente](evidence/p01-r2/08-criar-cliente-na-carteira.png) |
| Acordo e evidências | [Parcelas e atalho](evidence/p01-r2/09-parcelas-e-atalho.png) · [Sinal confirmado](evidence/p01-r2/10-sinal-confirmado.png) · [Composição mobile](evidence/p01-r2/11-composicao-mobile.png) · [Contrato mobile](evidence/p01-r2/12-contrato-mobile.png) |
| Agenda e recuperação | [Ficha e radar](evidence/p01-r2/13-ficha-e-radar-desktop.png) · [Restrição na edição](evidence/p01-r2/14-restricao-em-edicao.png) · [Recuperação no painel principal](evidence/p01-r2/15-recuperacao-no-painel-principal.png) · [Radar depois de editar D+1](evidence/p01-r2/16-dmais1-radar-atualizado.png) |
| Projeções por perfil | [Colega](evidence/p01-r2/17-colega-resumo-mobile.png) · [Artista](evidence/p01-r2/18-artista-valor-proprio.png) |

## HTML autônomo, limites e próximo passo

O gerador empacota as mesmas fontes da aplicação em um HTML com Inter, lógica e amostras incorporadas. SHA-256 `875b8aa26447ab3e75b1bc32589c2ec42e29a948c97a12288954e8ee22d8bb8e`. Rede desativada em Chromium, com validação de cliente criado, parcela, atalho, contrato e recarga. A política do navegador Cloud bloqueou o acesso direto a `file://`. O teste prosseguiu com os mesmos bytes do HTML interceptados em memória e conferiu ausência de requisições externas. A versão R2 ainda requer abertura no aparelho do operador. O README também traz a alternativa local com Node.js. [HTML autônomo](../prototype/offline/nine-shows-p01-r2.html) · [Roteiro](../prototype/README.md)

Perfis, histórico e armazenamento são simulados no cliente. A base R2 usa suas próprias chaves locais. A abertura e a persistência em `file://` dependem do navegador. Anexos guardam metadados e rascunhos não salvos ficam na sessão. Criação de catálogo se restringe à reutilização contextual e não define deduplicação, compartilhamento, transferência ou identidade definitiva. As bordas de disponibilidade, alçadas, políticas econômicas e arquitetura ficam para os ciclos autorizados. A execução usou somente dados sintéticos na R2, sem produção, P02, PR, merge, release, deploy ou integração real.

O ChatGPT deve revisar o diff, os logs e a prévia, conferir o recorte da disponibilidade e reconciliar o complemento S83–S85 como posterior. Depois, o operador pode avaliar as tarefas sintéticas no aparelho e em desktop quando disponível. [Checkpoint](../docs/CURRENT_STATE.md)

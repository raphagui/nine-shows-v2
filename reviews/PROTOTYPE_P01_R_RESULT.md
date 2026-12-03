# Resultado P01-R · Comercial e Agenda

Entrega experimental no repositório privado `raphagui/nine-shows-v2`, para revisão do ChatGPT. O operador aprovou a direção visual C depois de rejeitar o visual da P01 original. A avaliação funcional do operador segue pendente. [Missão P01-R autorizada](https://github.com/raphagui/nine-shows-v2/blob/b0af8fd6d455f76b9042f7a8f13f0c53b0579c72/reviews/PROTOTYPE_P01_R_MISSION.md)

| Referência | Estado |
| --- | --- |
| Branch de trabalho | `prototype/e5-commercial-agenda-r1` |
| Base de código P01 | `5f3cbce918a0810aa190751f7cfef7b1d7d17f86` |
| HEAD da fundação consultado | `b0af8fd6d455f76b9042f7a8f13f0c53b0579c72` |
| Implementação, testes, log e capturas | `61a00c36844b707c99db900b5fabbb59dfe40593` |
| HEAD de entrega | Commit seguinte, com este relatório e o checkpoint P01-R |
| Main e PR #1 | Main `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 aberta, sem merge. |

A branch começou com workspace limpo. Os documentos da fundação orientaram o trabalho a partir do SHA registrado. O diff parte de `5f3cbce` e se restringe à P01-R. As evidências anteriores continuam disponíveis no histórico da P01. [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1)

## Direção C aplicada

O estudo HTML foi lido na fundação e conferido pelo blob `d13dbc7abfe22c33563f5a702b923f8e985842ad` e SHA-256 `18b801302c758047d9fbb060c9bd6423664b2cb4579ce4946409bc14255c184f`. A implementação usa a barra superior, wordmark textual, navegação inferior no celular, calendário com programação contextual, tabela operacional e ficha com valor destacado. Foram mantidos o fundo `#f5f5f1`, o texto carvão `#252925`, os painéis brancos de 15 px, as linhas finas e a ação lima `#d6f66d`. As cores suaves de situação acompanham texto ou ícone. Adotou-se Inter variável local com licença SIL OFL. As áreas futuras ficam identificadas no menu de perfil. A composição usa o estado e as operações da P01, incluindo formulários e estados vazios. [Direção](https://github.com/raphagui/nine-shows-v2/blob/b0af8fd6d455f76b9042f7a8f13f0c53b0579c72/docs/design/DIRECTION.md) · [Estudo C](https://github.com/raphagui/nine-shows-v2/blob/b0af8fd6d455f76b9042f7a8f13f0c53b0579c72/docs/design/VISUAL_STUDY_C.html)

## Correções verificadas

| ID | Comportamento exercitado |
| --- | --- |
| R01 | Recuperar exige escolher nova data ou reabrir sem data. A data anterior fica no histórico. Ação separada registra fechamento tardio por sinal ou contrato na data histórica, preservando o ID e sem voltar à Agenda ativa. Os irmãos do pacote mantêm seus estados e a negociação sem data permanece disponível. |
| R02 | Adiar retira o Show da Agenda ativa. A data anterior, D+1, evidência e ID ficam preservados. Reagendar confirmado exige uma data acordada. A data anterior pode ser usada com uma indicação explícita de novo acordo, quando válida. A confirmação original é reaproveitada. |
| R03 | Radar calcula a distância entre término conhecido e início seguinte em tempo civil efetivo. O teste de 18:00–22:00 e 22:10 identificou 10 minutos livres. O radar considera duração desconhecida em compromissos do mesmo dia ou com começos próximos. A janela de três horas é experimental. Diferença de cidade aponta verificação de logística. |
| R04 | Agenda mensal mostra hora, artista, D+1 e ícone de estado no desktop. A célula recebe atenção quando qualquer apresentação filtrada tem aviso, inclusive além das quatro linhas visíveis. No mobile há ícone de atenção, indicadores de estado e rótulo acessível. O dia e o formulário mostram os avisos. Edição recalcula o radar. |
| R05 | Campos de data e hora são textuais, rotulados, com teclado numérico e separadores em DD/MM/AAAA e HH:MM. O teste em Chromium com locale en-US digitou sem separadores e rejeitou data impossível. A confirmação usa a data do pagamento no mesmo formato. Foi verificado D+1 explícito na virada para 2027. |
| R06 | Comercial inicia em **Em andamento** com data. **Sem data** e **Histórico** têm acesso direto. Busca e filtros operam somente sobre registros autorizados. A coluna de responsável e o filtro de vendedor aparecem no ADMIN. Valor desconhecido e valor global não atribuído mantêm rótulos próprios. |
| R07 | Responsável ou ADMIN corrige nome do evento, cliente da carteira, condições e valores comerciais em contexto. Mudanças de cliente, termos e valor global têm alcance no acordo. Valores individuais, endereço e contato ficam na apresentação. Alterações entram no histórico e preservam catálogo, indicadores de confirmação, arquivos já vinculados e fatos de sinal. |

### Recorte S82

A fixture de Luna Vale em **06/12** aparece no calendário, no dia e na lista mesmo com zero Shows. A mensagem pública informa artista, data e restrição, com o motivo fora da projeção. O bloqueio simulado ocorre na nova confirmação de apresentação na mesma data, com hora explícita e sem D+1 ou travessia conhecida de dia. O teste de pacote comprovou que selecionar dois Shows e incluir um bloqueado rejeita a evidência inteira, sem confirmar o irmão. O operador pode rever o escopo explícito. A negociação existente e compromissos confirmados ficam preservados. Em horário indefinido e virada, a UI informa que a compatibilidade exige avaliação. Criação e retirada de indisponibilidade, alçadas, bordas temporais, consulta, motivo, concorrência e Google pertencem a ciclos posteriores. O radar entre Shows continua informativo. [Complemento de produto](https://github.com/raphagui/nine-shows-v2/blob/b0af8fd6d455f76b9042f7a8f13f0c53b0579c72/docs/decisions/D01-DISPONIBILIDADE.md)

## Prévia autônoma

O gerador empacota a mesma aplicação em um HTML com CSS, Inter e amostra sintética. SHA-256 do HTML testado: `d9d38d88f1330a9f36573b88f4ec8748cfad7f0e5361527fad84a08dd8202d9b`. Esbuild atua somente na geração. O runtime continua sem dependências. O bloqueio gerenciado de `file://` produziu `ERR_BLOCKED_BY_ADMINISTRATOR`. A suíte usa o HTML idêntico quando ocorre esse erro, entregando seu conteúdo por interceptação em memória com a rede desativada e sem servidor para a prévia. Cadastro, contrato de exemplo, confirmação e recarga passaram nessa modalidade. A abertura direta do arquivo no navegador do operador ainda precisa ser verificada. Há alternativa com `npm start` em loopback. [HTML offline](../prototype/offline/nine-shows-p01-r.html) · [Execução e roteiro](../prototype/README.md)

## Verificações

Linux Cloud, Node.js 24.22.3, npm 11.19.1, Playwright 1.58.2, Chromium 156.0.8078.79 e axe-core 4.11.1. Rotinas de navegador headless, com desktop 1440 × 900, celular emulado 390 × 844 com toque e largura intermediária 1024 × 900.

| Comando a partir de `prototype/` | Resultado |
| --- | --- |
| `npm ci` e `npm run build:offline` | Instalação local e regeneração do HTML concluídas. |
| `npm test` | **15 passaram, 0 falharam.** Nove testes adaptados da P01 e seis regressivos da P01-R. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:browser` | **10 passaram, 0 falharam.** Seis jornadas da P01 reexecutadas, três jornadas regressivas e uma verificação do HTML autônomo. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:a11y` | Cinco rotas em três larguras, sem rolagem horizontal, violações ou itens inconclusivos na triagem automatizada WCAG 2.0/2.1 A e AA. Teclado, foco e toque também exercitados na suíte de navegador. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run evidence` | **16 capturas** do protótipo em execução. |
| `git diff --check 5f3cbce..HEAD` | Sem erros de whitespace. O repositório não tem workflow de CI nesta branch. |

A primeira rodada de navegador detectou ambiguidade no seletor de perfil, corrigida com nome acessível explícito. A tentativa direta do HTML foi bloqueada por política gerenciada e recebeu a verificação alternativa acima. O roteiro inclui as regressões S05/S20/S22–S24/S26–S27/S29–S30/S66/S70–S72/S75/S80–S81 no recorte P01 e a parte autorizada do S82. [Resultados brutos](evidence/p01-r/verificacoes.log)

## Evidências visuais

| Jornada | Capturas |
| --- | --- |
| Agenda e responsividade | [1440 × 900](evidence/p01-r/01-desktop-agenda.png) · [390 × 844](evidence/p01-r/02-mobile-agenda.png) · [1024 × 900](evidence/p01-r/03-1024-agenda.png) |
| Comercial | [Tabela ADMIN](evidence/p01-r/04-desktop-admin-comercial.png) · [Lista mobile](evidence/p01-r/05-mobile-comercial.png) · [Histórico](evidence/p01-r/12-desktop-historico.png) |
| Ficha e formulário | [Ficha desktop](evidence/p01-r/06-desktop-ficha.png) · [Ficha mobile](evidence/p01-r/07-mobile-ficha.png) · [Cadastro desktop](evidence/p01-r/08-desktop-cadastro.png) · [Cadastro mobile](evidence/p01-r/09-mobile-cadastro.png) |
| Casos críticos | [Dia indisponível sem Show](evidence/p01-r/10-desktop-indisponibilidade.png) · [Radar após edição](evidence/p01-r/11-mobile-radar-atualizado.png) · [Recuperação com data histórica](evidence/p01-r/13-desktop-recuperacao.png) · [Bloqueio de nova confirmação](evidence/p01-r/16-desktop-bloqueio-confirmacao.png) |
| Perfis | [Resumo de colega](evidence/p01-r/14-mobile-colega-resumo.png) · [Valor próprio da artista](evidence/p01-r/15-mobile-artista-valor.png) |

## Limites e continuidade

Persiste estado sintético isolado no cliente. Histórico e perfis simulam contexto de produto. Anexos persistem por metadados. O dia de teste fixo de 02/12/2026 orienta propostas de recuperação e reagendamento neste roteiro. Expiração continua por fixture, sem corte geral. O ajuste comercial mantém o histórico, sem motor de rateio, caixa ou liquidação. Troca de artista em acordo, acesso contextual de Gestão, regras de concorrência e bordas de indisponibilidade ficam em análise.

A revisão precisa reproduzir o diff e as jornadas, baixar e abrir o HTML em um navegador que permita arquivos locais, e comparar a UI com o estudo C. Em seguida, o operador pode testar as tarefas nos dispositivos efetivos. A triagem automatizada não cobre leitor de tela, aparelhos físicos, Safari/Firefox, avaliação de tempo/cliques ou aceite. Todo o ciclo foi restrito à branch P01-R, com dados sintéticos, sem contato com produção da 1.x, merge, deploy ou P02. [Checkpoint](../docs/CURRENT_STATE.md)

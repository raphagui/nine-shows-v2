# Nine Shows 2.0 · Resultado da P01-R4

03/12/2026 · Pré-produção E5 · Implementação experimental para revisão e homologação humana.

| Referência | Estado |
| --- | --- |
| Branch experimental | `prototype/e5-commercial-agenda-r4` |
| Origem do código R3 | `dc9892a5a70a6750ca8c60ff673b123494d145cd` |
| Fundação documental consultada | `dafb1f5d782c4015d186af7f725b25fcbbc72cf2` |
| Código, HTML, testes e evidências | `da3d92d6dc064f6e847a9fc174f3baa60440efab` |
| Main e integração | Main `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 aberta. |

O HEAD de entrega acrescenta este relatório e o checkpoint. O feedback favorável do operador sobre visual, fontes e edição contextual da R3 orientou o trabalho da R4. A avaliação humana da rodada segue pendente. [Missão autorizada](https://github.com/raphagui/nine-shows-v2/blob/dafb1f5d782c4015d186af7f725b25fcbbc72cf2/reviews/PROTOTYPE_P01_R4_MISSION.md) · [Revisão da R3](https://github.com/raphagui/nine-shows-v2/blob/dafb1f5d782c4015d186af7f725b25fcbbc72cf2/reviews/PROTOTYPE_P01_R3_REVIEW.md) · [Diff R3 → implementação R4](https://github.com/raphagui/nine-shows-v2/compare/dc9892a5a70a6750ca8c60ff673b123494d145cd...da3d92d6dc064f6e847a9fc174f3baa60440efab)

## A. Artistas e integridade de pacotes

R3-P1/S91 corrigido. Os cabeçalhos de contato, negociação, evento e apresentação, assim como o editor de radar, usam o ID estável da apresentação. A seleção atualiza o texto imediatamente e mantém foco, valores, datas e contatos. Retirar uma apresentação intermediária renumera os grupos restantes, mantendo seus IDs. O teste S91 troca Caio Nuvem por Luna Vale e depois Banda Horizonte, verifica o radar e confere o resultado salvo na ficha e na Agenda.

Continuam cobertos cliente obrigatório, substituição após sinal ou contrato, preservação de documentos simulados e histórico, abrangência do cliente em pacote, correções R1-A/B, fechamento tardio, aviso entre Shows e recorte de indisponibilidade S82. [Pacote no cadastro](evidence/p01-r4/11-artistas-e-negociacao-em-pacote.png) · [Pacote na apresentação](evidence/p01-r4/12-artistas-na-apresentacao.png)

## B. Valores e condições especiais

O cadastro e a ficha contextual mostram valor negociado, valor autorizado do artista, cachê, logística e a condição de logística por conta do contratante. Total e componentes permanecem independentes, inclusive quando divergem. Vazio e zero continuam distintos. Na troca de modo, os componentes informados ficam visíveis e preservados à parte quando o modo não os utiliza no total. Parcelas têm ação visível e recebem linhas somente quando adicionadas. O sinal ocorrido continua sendo registrado separadamente.

Condições especiais integram a tela. Exclusividade aceita abrangência, datas e termos. Passagem de som e ensaio têm data, horário e contexto independentes. Rider registra a origem pretendida e uma referência sintética editável. A anotação combinada anterior permanece identificada como registro anterior. Em pacote, as condições residem no acordo e o alcance individual é descrito nos termos. O rascunho sintético novo inclui somente condições informadas e indica o alcance. Evidências já registradas permanecem preservadas. S83–S85 seguem parcialmente abertos para políticas, reutilização, versionamento de rider e integração de Produção e Contratos. [Composição e parcelas](evidence/p01-r4/09-composicao-e-parcelas.png) · [Condições no celular](evidence/p01-r4/17-condicoes-especiais-mobile.png)

## C. Cadastro internacional e privacidade

Nome do cliente e vínculo continuam obrigatórios. Telefone com código de país, e-mail, tipo/número/país emissor do documento e endereço estruturado são opcionais. **Brasil** aparece como sugestão editável. Quando informado, o formulário exibe **CEP** e **Estado (UF)**. Os dados aceitam zeros à esquerda, letras, caracteres internacionais e ausência de região ou código postal. O laboratório guarda a entrada como informação declarada pelo usuário.

O cadastro do local inclui endereço estruturado e canais operacionais independentes. A seleção do local reaproveita cidade e endereço editáveis. Transferir os canais operacionais para o Show tem ação própria. O contato herdado do cliente está identificado no contexto comercial e continua editável de forma independente. A carteira, os documentos e o endereço do cliente permanecem nas áreas comerciais autorizadas. Regras fiscais, validação jurídica, consulta externa de endereço, administração ampla de catálogos e permissões definitivas seguem abertas. [Cliente brasileiro](evidence/p01-r4/13-cliente-brasil-mobile.png) · [Local internacional](evidence/p01-r4/14-local-internacional-mobile.png)

## D. Data, horário e madrugada

O calendário próprio usa a linguagem C e preserva digitação em DD/MM/AAAA. Tem navegação por mês e ano, teclado, toque, opção de limpar e retorno de foco. É reutilizado na data do evento, nas correções de agenda, nas parcelas e no sinal. A hora de 24 horas normaliza entradas como `01` → `01:00` e `0130` → `01:30` ao editar e na submissão. Hora vazia continua desconhecida. Entrada inválida permanece visível com erro contextual no mesmo formulário.

Madrugada recebe ênfase contextual. D+1 exige escolha explícita e mostra data comercial e efetiva, inclusive na virada de ano. A aritmética compara datas e horários civis. O fuso local de Shows internacionais e as regras de borda continuam para E6. [Calendário](evidence/p01-r4/15-calendario-mobile.png) · [Virada de ano](evidence/p01-r4/16-madrugada-virada-de-ano.png)

## E. Resumo contextual e acesso

Clicar no Show em Agenda abre um modal no desktop e um painel inferior no celular. Ao fechar, dia, filtros, rolagem e foco permanecem. A rota direta do resumo usa a mesma projeção. O acesso à ficha continua limitado ao vendedor responsável e ADMIN. O perfil artista vê apenas seu valor autorizado no escopo atual. Colegas e gestores veem os dados comuns e o radar. [Desktop](evidence/p01-r4/18-resumo-da-agenda-desktop.png) · [Artista no celular](evidence/p01-r4/19-resumo-da-agenda-artista-mobile.png) · [Colega no celular](evidence/p01-r4/20-resumo-da-agenda-colega-mobile.png)

## Testes e visualização

| Verificação | Resultado |
| --- | --- |
| Domínio | 26 testes. Regressões R3, dados internacionais, horários válidos e inválidos, condições opcionais e preservação de evidências. |
| Playwright | 26 testes. Cadastro e edição em 1440×900, 1024×900, 390×844 e 320×740. Jornada de pacote, datas, foco, filtros, perfis e acesso direto. |
| Axe | 40 verificações de rota/estado e viewport, incluindo calendário e resumo aberto. Nenhuma violação automatizada. O axe marcou contraste inconclusivo em dois trechos do popup. A verificação complementar das cores computadas mediu 5,90:1 no rótulo de horário e 6,28:1 no aviso de radar em todas as larguras. |
| HTML autônomo | Cadastro com calendário, normalização de hora, parcela, contrato, troca de cliente e recarga no Chromium com rede desligada. O build repetido gerou os mesmos bytes. |
| Evidências | 20 PNGs em quatro larguras. As duas capturas da sequência completa usam altura expandida. |

A política do Chromium Cloud bloqueou a abertura direta por `file://`. A prova offline usou os mesmos bytes em memória, sem requisições externas. A R4 usa armazenamento próprio de laboratório. Abertura em aparelho físico, teclado virtual, tecnologias assistivas e homologação seguem para avaliação. [Log e checksum](evidence/p01-r4/verificacoes.log) · [Todas as capturas](evidence/p01-r4/) · [HTML autônomo](../prototype/offline/nine-shows-p01-r4.html) · [Roteiro e comandos](../prototype/README.md)

## Próximo checkpoint

Revisão do ChatGPT sobre o diff e as evidências S88–S91. Na homologação, o operador testa a troca de artista em pacote, os campos visíveis, cadastro internacional sintético, madrugada e resumo da Agenda no computador e no celular. Após esse retorno, registrar o aceite ou ajustes e fazer a organização documental em ciclo próprio antes de retomar via RESUME. Publicação restrita à branch R4. O laboratório e o portão E5 seguem independentes de integração e da P02. [CURRENT_STATE](../docs/CURRENT_STATE.md)

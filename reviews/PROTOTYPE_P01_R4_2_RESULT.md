# Nine Shows 2.0 · Resultado da P01-R4.2

03/12/2026 · Laboratório E5 · Entrega para revisão e avaliação com o vendedor.

| Referência | Estado |
| --- | --- |
| Branch | `prototype/e5-commercial-agenda-r4-2` |
| Base de código R4.1 | `8d354b69f9eafe0dfe221fdd584b0c95981441b8` |
| Fundação consultada | `169a98539e290ba751c9b2eb9c6d00cd9b65aa93` |
| Implementação, testes, HTML e evidências | `337ef41f9469a63d765655c2f724af92f21a9ff4` |
| Main e integração | `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 aberta. |

O HEAD de entrega acrescenta este relatório e o checkpoint. [Missão autorizada](https://github.com/raphagui/nine-shows-v2/blob/169a98539e290ba751c9b2eb9c6d00cd9b65aa93/reviews/PROTOTYPE_P01_R4_2_MISSION.md) · [Revisão da R4.1](https://github.com/raphagui/nine-shows-v2/blob/169a98539e290ba751c9b2eb9c6d00cd9b65aa93/reviews/PROTOTYPE_P01_R4_1_REVIEW.md) · [Diff R4.1 → implementação](https://github.com/raphagui/nine-shows-v2/compare/8d354b69f9eafe0dfe221fdd584b0c95981441b8...337ef41f9469a63d765655c2f724af92f21a9ff4)

## S95–96. Catálogo e contatos

Cliente e local agora abrem em modais independentes, com painel inferior no celular, conteúdo rolável e ações acessíveis. Cancelar e Esc descartam a criação. Erros ficam no modal e preservam os valores digitados. Ao salvar, o catálogo é atualizado e o registro é selecionado no contexto certo, incluindo a apresentação do pacote identificada pelo seu ID. O fluxo impede gravação dupla do mesmo envio e mantém a busca, as carteiras autorizadas, o foco, a rolagem e o rascunho. [Cliente mobile](evidence/p01-r4-2/03-cliente-modal-mobile.png) · [Local a 1024 px](evidence/p01-r4-2/04-local-modal-1024.png) · [Local selecionado no pacote](evidence/p01-r4-2/05-local-selecionado-no-pacote.png)

Saíram do Comercial os campos de telefone e e-mail operacional do Show e a repetição do contato herdado. Os cadastros, contatos anteriores, vínculos e históricos permanecem. O contato manual anterior fica em leitura contextual na ficha autorizada. Na troca de cliente, a herança legítima acompanha o novo cliente e o contato manual permanece. Dados privados de cliente continuam fora do resumo comum. [Resumo de colega](evidence/p01-r4-2/11-agenda-privacidade-mobile.png)

## S97–98. Parcelas e entradas

Cada parcela tem número e data opcional. O último campo editado entre valor e percentual determina a entrada daquela linha. O total base é o da apresentação individual ou o total global explícito do pacote. Um percentual sem base conhecida permanece pendente. Soma, falta e excedente são informativos. Valores pactuados mantêm seus centavos quando o total muda. A ação de recálculo usa os percentuais anteriores apenas sob demanda.

Os cálculos usam inteiros em centavos e aritmética inteira para percentuais. O formulário aceita quatro casas decimais no percentual. Em uma divisão integral explícita de 100% por percentuais, a última parcela calculada recebe a diferença de arredondamento quando seu valor pode permanecer não negativo. Um ajuste impossível fica sinalizado pelo saldo. Nenhuma parcela manual recebe o resíduo. [Parcelas 30/30/40](evidence/p01-r4-2/07-parcelas-percentuais-mobile.png) · [Alteração do total](evidence/p01-r4-2/08-parcelas-pactuadas-preservadas.png) · [Resíduo de um centavo](evidence/p01-r4-2/09-residuo-de-um-centavo.png)

Na R4.1, a investigação aceitou `8000` no cadastro, `4000` na parcela, `800` no sinal e `8100` na edição, no servidor e com o HTML offline em memória. A causa do relato original ficou indeterminada. A R4.2 aceita entradas inteiras e formatos pt-BR, formata valores válidos ao sair do campo, mantém inválidos para correção e diferencia vazio de zero. Telefones aceitam código de país e separadores usuais. Documento, código postal e endereço continuam alfanuméricos.

## S99–100. Composição e apresentação visual

O seletor abre a negociação com as opções **Somente cachê**, **Cachê e logística** e **Logística por conta do contratante**, além do estado a definir. A opção **Cachê e logística** permite valor global ou valores separados. Na forma separada, o total resulta dos componentes. Em valor global, detalhes parciais podem ser registrados sem inferir divisão. Voltar a um modo durante a edição recupera o rascunho pertinente. Uma divergência anterior entre total e componentes permanece visível até revisão explícita. O total global do pacote continua independente dos valores por apresentação. [Separado e falta de valor](evidence/p01-r4-2/06-discriminado-e-falta.png) · [Global parcial](evidence/p01-r4-2/10-global-parcial-sem-rateio.png)

As cinco categorias têm superfícies e bordas discretas, mantendo direção C, ordem, rider primeiro e navegação anterior. O armazenamento da R4.2 é isolado e pode usar como ponto de partida os dados sintéticos da R4/R4.1 no mesmo navegador e origem. Cada versão mantém seu próprio armazenamento após salvar na R4.2. [Desktop](evidence/p01-r4-2/01-cadastro-desktop.png) · [Sequência a 320 px](evidence/p01-r4-2/02-sequencia-320.png)

## Testes, limites e próximo checkpoint

- **Node.js v24.22.3**, npm **11.19.1**, Chromium **156.0.8078.79**. As dependências e o mínimo declarado do pacote foram preservados.
- **31 testes de domínio e 35 de navegador**. Regressões R4.1 e S95–100, incluindo pacote, contato manual e herdado, precisão, percentuais, D+1, confirmação por sinal e contrato e reagendamento direto. Quatro larguras, 1440, 1024, 390 e 320 px.
- **44 verificações axe** sem violações automatizadas. Os trechos inconclusivos do resumo tiveram contraste conferido pelas cores computadas. Foram geradas 11 capturas.
- O HTML foi reconstruído com os mesmos bytes. O Chromium Cloud bloqueou `file://`. A validação executou o arquivo em memória com rede desligada, incluindo modal, parcela percentual, confirmação e recarga. A abertura direta em aparelho físico segue para avaliação.

A rodada usa dados sintéticos. Parcela é condição acordada. Caixa, rateio, fee, comissão, política de mínimo, ponte para Produção e semântica financeira definitiva seguem fora do recorte. Compatibilidade Hostinger e migração da 1.x permanecem em E6/D08. [HTML autônomo](../prototype/offline/nine-shows-p01-r4-2.html) · [Roteiro](../prototype/README.md) · [Log bruto e checksum](evidence/p01-r4-2/verificacoes.log)

ChatGPT revisa diff, regressões e S95–100. Operador e vendedor avaliam os modais, a composição e as parcelas no computador e no celular. Registrar o retorno e consolidar S92–100 na reorganização documental em ciclo separado, mantendo decisões, IDs e histórico. Publicação restrita à R4.2. [CURRENT_STATE](../docs/CURRENT_STATE.md)

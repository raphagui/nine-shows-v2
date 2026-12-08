# UX-02A-R4 · integração após o Portão 0

O Portão 0 de G0-3/4/5 foi satisfeito em `25b681b`. A visão semanal da Agenda entrou em `df2dd87`. Durante a integração do adendo de inclusão e ampliação de sinal, o motor financeiro reproduziu uma divergência que alcança tanto um fechamento novo quanto uma versão já emitida. O restante da integração das quatro telas aguarda a decisão abaixo. [Portão 0](PROTOTYPE_UX_02A_GATE_CONSOLIDATED.md) · [Quarto parecer e adendo](https://github.com/raphagui/nine-shows-v2/blob/1a3f5683cac954b9831f573d76eca5d39409f9cd/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md)

## R4-1 · inclusão posterior muda a condição de fechamento de um irmão já quitado

O acordo original tem duas apresentações com valores discriminados de R$ 3.500 e R$ 1.500, um depósito de R$ 5.000 e um sinal comercial de R$ 3.000 conciliado com esse depósito. A diferença de valor é admitida pelo laboratório. A tem origem interna identificada, direitos e pagamentos conciliados. O ensaio comprova que A pode fechar por R$ 3.500 antes da inclusão. Depois, uma terceira apresentação C entra em negociação, com identidade própria, sem preço definido e sem crédito. O preço anterior do acordo e os fatos anteriores são preservados.

| Trajetória | Antes de incluir C | Com C no mesmo acordo |
|---|---|---|
| A quitada, ainda aberta | O motor permite fechar A. | Surge “Atribuição econômica do pacote incompleta”. O motor impede o fechamento de A. |
| A já fechada na versão 1 | O fechamento de A é válido. | A inclusão abre revisão automática em A sem alteração de seus direitos, pagamentos, preço, recebimento ou titular. O PDF v1 permanece idêntico. |
| Controle com C em outro acordo | Mesmos artista e data para C. | A continua em sua posição anterior. |

A divergência aparece já na inclusão, antes de ampliar o sinal. No segundo passo, o ensaio representa a ampliação com o mesmo ID do sinal e uma revisão de abrangência. C segue com crédito zero. Inverter A e B ou recarregar o estado produz o mesmo resultado. O ensaio usou o motor da base `117f71a` e o da branch atual. As duas saídas são idênticas. A montagem dos dados de inclusão e ampliação é sintética, porque a interface anterior não possui essas operações. Os cálculos, as autorizações de fechamento, a auditoria de revisão e o PDF são os do laboratório. [Reprodutor](evidence/ux02a-r4/ampliacao.mjs) · [Saída antes das três correções](evidence/ux02a-r4/logs/ampliacao-117f71a.txt) · [Saída atual](evidence/ux02a-r4/logs/ampliacao.txt)

O cálculo de completude exige preço individual para todos os integrantes atuais do pacote. A assinatura usada para abrir revisão inclui essa pendência coletiva. A atribuição manual de preços também compara a completude do pacote antes e depois. S49 exige identificar valores parciais e impedir somente o ato dependente. D05.4/5 vincula revisão a erro ou fato novo pertinente ao Show. O adendo manda registrar o impacto em fechamento anterior e reserva as exceções de fechamento e migração. [Cálculo do pacote](../prototype/src/economics.mjs#L250) · [Atribuição de preços](../prototype/src/economics.mjs#L200) · [Assinatura financeira](../prototype/src/settlement.mjs#L411) · [Revisão material](../prototype/src/settlement.mjs#L450) · [S49](https://github.com/raphagui/nine-shows-v2/blob/1a3f5683cac954b9831f573d76eca5d39409f9cd/docs/SCENARIOS-S40-S50.md#L25)

**Decisão solicitada.** Quando os valores e recebimentos anteriores já estão individualizados e a inclusão de C deixa intactos os de A, deve A continuar apta a fechar, ou manter sua versão fechada, enquanto C aguarda definição? Confirmar essa regra permite distinguir a composição anterior da ampliação e testar os casos em que uma alteração real do preço, atribuição, recebimento ou titular de A exige revisão. Uma correção apenas na ficha comercial deixaria os consumidores financeiros divergentes.

## Entrega experimental disponível

O HTML offline inclui as correções do Portão 0 e a visão Semana. No mesmo período e com o mesmo Festival Aurora, a comparação coloca o painel do estudo à esquerda e o do laboratório à direita. O laboratório conserva as ações de resumo, retorno ao foco e navegação pelo período. Permanecem diferenças visíveis no peso do título, altura dos controles e espaçamento da linha. Comercial, Novo Show, ficha, modos de preço e confirmação sucessiva ainda aguardam a integração completa. A Semana é uma entrega parcial da Agenda. [HTML offline](../prototype/offline/nine-shows-p03-r1.html) · [320 px](evidence/ux02a-r4/semana-320.webp) · [390 px](evidence/ux02a-r4/semana-390.webp) · [1024 px](evidence/ux02a-r4/semana-1024.webp) · [1440 px](evidence/ux02a-r4/semana-1440.webp)

Para avaliar, abra a Agenda no HTML, selecione Semana e percorra a virada de mês. Abra o resumo de uma apresentação e pressione Escape. Para reproduzir a divergência financeira, na raiz do repositório execute `node reviews/evidence/ux02a-r4/ampliacao.mjs`. O fechamento e a revisão podem ser conferidos nas quatro linhas da saída em centavos.

A comparação abaixo mostra o painel real do Financeiro renderizado com os estados sintéticos das duas trajetórias. Na primeira linha, a ação de concluir fica indisponível. Na segunda, a indicação de fechamento concluído dá lugar à pendência do pacote, embora o demonstrativo histórico continue idêntico no motor. [Comparação do fechamento](evidence/ux02a-r4/fechamento-antes-depois.webp)

## Regressões do HTML entregue

Com Node 24 e Chromium, passaram 93/93 testes de domínio e 75/75 testes de navegador, incluindo a nova jornada semanal. As 104 verificações de acessibilidade e 92 de evidências retornaram zero violações automáticas. Na comparação de pixels dessa rodada, o log registrou 24 controles idênticos e uma diferença antes de terminar na 25ª linha. A Semana passou também pelo axe nas quatro larguras. As três verificações de PDF passaram. A execução inclui rede desligada, recarga, concorrência e preservação dos dados anteriores. O Chromium usado bloqueou a abertura direta via `file://`. O ensaio offline executou os bytes do arquivo em uma origem local simulada. Dois builds independentes com o mesmo lockfile geraram SHA-256 `d38f7a588ca2b5f90c650fcbb1ba2733041f79a97ca70015198420ff9788a3dd`. [Resultados completos](evidence/ux02a-r4/logs)

### Retificação da medição em f796b1b

O arquivo histórico `pixels.txt` terminou na 25ª captura. Registrou 24 controles idênticos e uma diferença em Participações a 320 px. A redação publicada originalmente em f796b1b afirmava 28 imagens idênticas. Esse total excedeu a evidência daquele checkpoint. A entrega de 08/12 repetiu as 28 comparações até o fim e identificou separadamente cada base usada. [Resultados e imagens](PROTOTYPE_UX_02A_R4_INTEGRADO.md)

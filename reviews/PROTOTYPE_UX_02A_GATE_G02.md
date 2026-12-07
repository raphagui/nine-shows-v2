# Portão 0 após a correção das atribuições de recebimento

**G0-2 corrigido. O Portão 0 permanece bloqueado por uma interferência reproduzida de R1-C4 no ensaio obrigatório de gestão mista.** O valor individual deixou de ser inflado. Contudo, corrigir apenas o valor de um depósito pela ficha de gestão externa ainda pode mudar sua classificação de origem. A classificação assim introduzida impede um fechamento que a mesma correção feita pela outra ficha permite. O operador reservou C4 para autorização específica. A implementação visual de Agenda, Comercial, Novo Show e ficha R4 aguarda essa decisão.

A base deste ciclo é `701c4c1` na branch experimental. A fundação `48dbc749` acrescentou o segundo parecer e atualizou índice e checkpoint. Os documentos de produto, as decisões, os cenários, a matriz de conflitos e os dois estudos visuais conservam o conteúdo reconciliado. Percorremos novamente o R4 e o UX-01-A. [Segundo parecer](https://github.com/raphagui/nine-shows-v2/blob/48dbc7492eb5ace7606d3fa6ce94e363b910a102/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md) · [Matriz por requisito](PROTOTYPE_UX_02A_MATRIX.md) · [Navegação nas referências](evidence/ux02a-g02/logs/navegacao.txt) · [Correção focal](https://github.com/raphagui/nine-shows-v2/commit/0f95c11b241e07bf0cc76788ca405082dfa6fea0)

## Comportamento observado

| No acordo de R$ 5.000 | Depósito efetivo | Recebido atribuível a A / B | Saldo contratual |
|---|---:|---|---:|
| Registro e atribuição iniciais | R$ 5.000 | R$ 3.500 / R$ 1.500 | R$ 0 |
| Correção do extrato para R$ 3.000 | R$ 3.000 | Ambos a conferir. A atribuição histórica excede o depósito em R$ 2.000 | R$ 2.000 |
| Vínculo do mesmo depósito ao sinal | R$ 3.000 | Mesma pendência e mesmas atribuições históricas | R$ 2.000 |
| Financeiro registra nova versão, motivada | R$ 3.000 | R$ 2.000 / R$ 1.000 | R$ 2.000 |

A versão histórica permanece consultável. Quando existe outro depósito válido de R$ 400, com R$ 250 atribuídos a B, os R$ 250 integram o subtotal válido de B enquanto o valor individual segue a conferir. A conta contratual soma os dois fatos e indica R$ 3.400 recebidos. Um filtro por artista ou gestão que exclua um irmão retira o total global da seleção. A busca dos dois Shows mostra uma única conta completa. A visão externa indica a atribuição pendente e separa seu subtotal da gestão interna. [Antes](evidence/ux02a-g02/logs/antes.txt) · [Depois e recarga](evidence/ux02a-g02/logs/depois.txt) · [Lista antes e depois](evidence/ux02a-g02/lista-antes-depois.webp) · [Ficha regularizada](evidence/ux02a-g02/regularizado.png)

## Triagem dos consumidores

| Fonte ou consumidor | Efeito e verificação |
|---|---|
| `receiptAllocation`, `receiptPosition` e `attributeReceipt` | Diferença em centavos entre o depósito vigente e a última versão das atribuições. Uma versão excedente deixa de produzir crédito individual válido. As demais entradas válidas continuam compondo o subtotal. Nova atribuição preserva as versões anteriores e respeita o escopo do sinal, o depósito e os tetos conhecidos. [Motor](../prototype/src/settlement.mjs#L20) |
| `accountReceipts`, parcelas e conferência | Apuração contratual usa uma entrada por identidade, inclusive após o vínculo ao sinal. A diferença de atribuição é distinta do saldo a receber do contratante. O ensaio G0-1 repetiu a primeira conferência pelas duas fichas. [Conta](../prototype/src/receipts.mjs#L39) · [G0-1](evidence/ux02a-g02/logs/g01.txt) |
| Lista, ficha, painel de apuração e histórico | A seleção parcial e as fichas distinguem valor indeterminado de subtotal válido. A linha do depósito mostra a diferença exata e conserva a ação de atribuir. O histórico identifica a apresentação, o valor, o responsável, o momento e o fundamento de cada versão. [Lista](../prototype/src/r1-finance.mjs#L85) · [Apuração](../prototype/src/settlement-views.mjs#L292) · [Histórico](../prototype/src/production-views.mjs#L441) |
| Direitos, pagamentos e Produção | Direitos são constituídos pelos termos e pela base econômica. Os fatos de pagamento permanecem no seu registro próprio. O teste de fechamento conserva os pagamentos já efetuados. O ensaio misto realiza a quitação separadamente da correção do recebimento. A Produção mantém seu fluxo atual. [Teste focal](../prototype/tests/receipt-attribution.test.mjs) |
| Fechamento, revisão e PDF | Um fechamento atingido entra em revisão e a versão definitiva anterior continua disponível com os mesmos bytes. Uma nova conclusão exige conciliação e quitação. Após atribuir 2.000/1.000 ainda faltam R$ 1.500 para A. No controle interno, o complemento efetivo permite a v2. O teste de um centavo no depósito exclusivo de B conserva o fechamento de A. A leitura de estados persistidos identifica atribuição excedente em Shows anteriormente fechados. [Fechamento](../prototype/src/settlement.mjs#L325) · [Revisão e demonstrativo](../prototype/src/settlement.mjs#L440) |

O conjunto focal cobre ainda aumento para R$ 5.000,01, redução para R$ 4.999,99, depósito parcial, titular desconhecido, alçadas negativas, C1, seleção integral e parcial, histórico e recarga offline. [Testes de domínio](../prototype/tests/receipt-attribution.test.mjs) · [Reprodutor de interface](evidence/ux02a-g02/atribuicoes.mjs)

## Interferência material de C4 na correção de valor de um depósito vinculado

O reprodutor cria um acordo misto com A interna e B externa, um sinal comum e um depósito de extrato registrado em A. O Financeiro identifica o titular, atribui R$ 3.500/R$ 1.500 e vincula o depósito existente ao sinal. No registro inicial, `originShow` identifica A e `book` está ausente. Essa ausência, por si só, não comprova caixa interno. A gestão das duas apresentações permanece constante durante todo o ensaio.

Partindo de duas cópias do mesmo estado, o Financeiro muda apenas R$ 5.000 para R$ 3.000. Depois da recarga, a consulta da **mesma ficha A** produz os resultados abaixo. Em seguida, no motor, o Financeiro regulariza o mesmo depósito para R$ 2.000/R$ 1.000 e registra um segundo depósito efetivo de R$ 1.500 para A. Esse complemento pertence exclusivamente ao ensaio de quitação posterior.

| Ficha usada para corrigir o valor | Classificação após a correção | Recebido válido de A após complemento | Tentativa de fechamento de A |
|---|---|---:|---|
| A, gestão interna | `book` continua ausente | R$ 3.500 | Gera versão 1 |
| B, gestão externa | `book` passa a `external` | R$ 3.500 | Recusa por entrada fora do caixa interno |

O titular, a apresentação de origem, o sinal, a data e o identificador do depósito são idênticos entre as duas trajetórias. O código de edição de um depósito de extrato reaplica a gestão da ficha aberta quando falta `book`, inclusive após vincular o extrato a um sinal. O efeito ocorre em `701c4c1` e na correção publicada. O novo resultado demonstrado é o impacto no fechamento depois de regularizar as atribuições. Corrigir a diferença numérica resolveu G0-2, mas não pode restaurar a origem alterada por C4. [Origem na edição](../prototype/src/receipts.mjs#L94) · [Reprodutor por domínio e interface](evidence/ux02a-g02/misto.mjs) · [Base](evidence/ux02a-g02/logs/misto-antes.txt) · [Correção](evidence/ux02a-g02/logs/misto-depois.txt) · [Mesma ficha após recarga](evidence/ux02a-g02/misto-mesma-ficha.webp)

**Decisão necessária para liberar o portão.** Autorizar especificamente a correção de C4 na edição de recebimentos existentes, preservando a origem registrada quando a alteração diz respeito ao valor, data ou vínculo. A representação de origem legada ausente precisa continuar distinguível de uma origem comprovada. O ensaio pelas duas fichas e a quitação posterior dão o critério verificável para o reteste. C5 continua separado. [Revisão de C4/C5](https://github.com/raphagui/nine-shows-v2/blob/48dbc7492eb5ace7606d3fa6ce94e363b910a102/reviews/PROTOTYPE_P03_R1_REVIEW.md) · [Reprodução dos dois achados conhecidos](evidence/ux02a-g02/logs/c4-c5.txt)

## Regressões, controles visuais e roteiro de revisão

Node 24.22.3, npm 11.19.1 e Chromium 156.0.8078.79. Para a comparação, o mesmo ambiente executa a árvore exportada de `701c4c1` e a correção `0f95c11` com os respectivos arquivos de dependências travadas.

| Verificação | Base 701c4c1 | Com G0-2 |
|---|---:|---:|
| Instalação com `npm ci`, dois `npm run build:offline` e comparação byte a byte | Idênticos entre si | Idênticos entre si |
| `npm test` | 79/79 | 83/83 |
| `npm run test:browser` | 71/71 | 71/71 |
| `npm run test:a11y` | 104 avaliações | 104 avaliações |
| `npm run evidence` | 92 avaliações | 92 avaliações |
| `npm run test:visual` | 28 controles | 28 controles |
| `npm run test:pdf` | 3 demonstrativos | 3 demonstrativos |

O HTML corrigido tem SHA-256 `1b81fc7b5a3bffc15cb706be722ddfdd5e9bb5085a8e0169964dbfb1d2778a49`. No Chromium Cloud, a política de abertura direta de `file://` impediu o teste por duplo clique. O navegador recebeu os bytes desse arquivo por interceptação em memória, com a rede desativada, e conservou o estado em armazenamento local depois de recarregar. O ensaio de importação também preservou o demonstrativo original e a mesma marca de revisão após duas leituras. [HTML do laboratório](../prototype/offline/nine-shows-p03-r1.html) · [Logs da base](evidence/ux02a-g02/logs/base) · [Logs da correção](evidence/ux02a-g02/logs) · [Fechamento importado](evidence/ux02a-g02/logs/fechamento-importado.txt)

Na correção, axe registrou zero violações nas três suítes. Restaram verificações manuais de acessibilidade, incluindo contraste e referências ARIA. Dos 28 controles de Financeiro e Artistas comparados pixel a pixel ao P03-R1 publicado, 20 são idênticos. As quatro larguras da lista financeira diferem nos rótulos de gestão. A 320 px, a quebra de texto também desloca as linhas seguintes. No editor de participações, quatro controles apresentam a diferença anterior de 57 pixels no campo de data. Os controles de recebimentos, pagamentos, Fee, lista de artistas e perfil são idênticos nas quatro larguras. [Lista financeira a 1024 px](evidence/ux02a-g02/controle-lista-1024.webp) · [Artistas a 390 px](evidence/ux02a-g02/controle-artistas-390.webp) · [Medições a 320/390/1024/1440](evidence/ux02a-g02/logs/pixels.txt)

### Revisão humana


1. Abra a [comparação da lista](evidence/ux02a-g02/lista-antes-depois.webp). Confira os valores do acordo e os dois indicadores individuais a conferir.
2. Na [ficha do recebimento](evidence/ux02a-g02/recebido-acordo.png), localize o excesso de R$ 2.000 e a ação **Atribuir depósito**. Compare com a [ficha regularizada](evidence/ux02a-g02/regularizado.png).
3. Compare na [mesma ficha após recarga](evidence/ux02a-g02/misto-mesma-ficha.webp) a classificação visível ao editar por A e por B. Para repetir as duas jornadas com dados sintéticos, na raiz da branch execute `CAPTURAR=1 node reviews/evidence/ux02a-g02/atribuicoes.mjs` e `CAPTURAR=1 node reviews/evidence/ux02a-g02/misto.mjs`, com `PLAYWRIGHT_CHROMIUM_EXECUTABLE` apontando ao Chromium instalado. O segundo reprodutor verifica o comportamento atualmente bloqueante e documenta o resultado esperado para a revisão de C4.

A comparação R4–P03 anterior continua disponível como linha de base. O novo HTML entrega a correção financeira. As quatro telas R4 integradas e sua homologação humana dependem de um Portão 0 satisfatório. [Estudos e controles do primeiro portão](evidence/ux02a-gate)

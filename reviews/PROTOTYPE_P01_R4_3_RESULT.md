# Nine Shows 2.0 · Resultado da P01-R4.3

03/12/2026 · Laboratório E5 · Entrega para revisão do ChatGPT e avaliação com o vendedor.

| Referência | Revisão |
| --- | --- |
| Branch autorizada | `prototype/e5-commercial-agenda-r4-3` |
| Base R4.2 | `00b2855a24595cc830e7c2cb7b89881a5e600cc2` |
| Fundação documental verificada | `818b5f6a559575bc20661ea7b3c768577b53a351` |
| Implementação, testes, HTML e provas | `883aed19d1c1ff424a8a050f24022adfaece9ee4` |

O commit de entrega acrescenta o relatório e o checkpoint. [Missão R4.3](https://github.com/raphagui/nine-shows-v2/blob/818b5f6a559575bc20661ea7b3c768577b53a351/reviews/PROTOTYPE_P01_R4_3_MISSION.md) · [Revisão humana R4.2](https://github.com/raphagui/nine-shows-v2/blob/818b5f6a559575bc20661ea7b3c768577b53a351/reviews/PROTOTYPE_P01_R4_2_REVIEW.md) · [Decisões D04/D05.2](https://github.com/raphagui/nine-shows-v2/blob/818b5f6a559575bc20661ea7b3c768577b53a351/docs/DECISIONS.md) · [Diff de implementação](https://github.com/raphagui/nine-shows-v2/compare/00b2855a24595cc830e7c2cb7b89881a5e600cc2...883aed19d1c1ff424a8a050f24022adfaece9ee4)

## S97 · Parcelas, teto e conciliação

- O cálculo é imediato em ambas as direções. Com R$ 6.000,00 e parcelas de R$ 1.000,00, R$ 2.000,00 e R$ 3.000,00, os campos e a ficha mostram 16,6667%, 33,3333% e 50%. A ficha inclui datas, saldo sem previsão e percentual originalmente pactuado quando diferente da participação atual.
- O domínio usa centavos inteiros, intermediários `BigInt` e soma explícita dos percentuais em até quatro casas decimais. Foi testado o limite de R$ 5.000,00 com parcelas somando R$ 4.999,99, R$ 5.000,00, R$ 5.000,01 e R$ 6.000,00. Planos novos ou que agravem divergências ficam no formulário, com foco nas parcelas e diferença visível. A regra também vale em **Salvar e confirmar**, edição, recálculo e pacote. O pacote usa seu global explícito como base comum. R$ 0,00 é um total conhecido.
- Em composição separada, R$ 5.000,00 de cachê e logística em branco aparecem como total a definir. O subtotal e a pendência são identificados. Valores de parcela e intenções percentuais podem ser salvos nesse estado. Quando o total chega depois, participações de valores existentes são exibidas imediatamente. Valores que ficaram pendentes e valores já pactuados só são recalculados por ação explícita. O acordo global pode ficar sem discriminação.
- A regra experimental de resíduo da R4.2 continua aplicada apenas a divisão integral explícita de 100%, quando o ajuste na última parcela calculada é viável. A suíte cobre terços de R$ 100,00, divisão de R$ 0,01, mistura de valor e percentual, total nulo e porcentagens acima de 100%.
- Para divergência anterior, o critério experimental aceita manter o plano monetário no mesmo total e reduzir o excesso sem agravar a outra dimensão. O saldo divergente continua sinalizado para conciliação. Edições de cliente, local, data e fatos de pagamento seguem nas ações próprias. Foram testados reparo parcial, preservação do histórico e sinal de R$ 7.000,00 em acordo de R$ 5.000,00. O sinal e o contrato ficam no histórico das duas vias de D01. A conciliação definitiva e a renegociação com obrigações já constituídas seguem em Financeiro/RF-04.

## S98 · Teclado e colagem

Dinheiro, percentual, duração e telefone têm controle de entrada e validação no domínio. A suíte usa teclado, seleção e a área de transferência do Chromium. Formatos brasileiros aceitos incluem `8000`, `8.000`, `8000,00`, `8.000,00` e `1500,5`. A colagem pode incluir `R$` ou `%` no campo correspondente. Se for inválida, a colagem inteira é recusada, o valor anterior continua visível e salvar exige revisar aquele campo. O fallback também trata uma entrada inválida entregue por evento de substituição. Telefones internacionais mantêm prefixo e separadores. Documentos e endereços continuam aceitando letras.

## S101–102 · Catálogo local e apresentação

- Cliente e local sugerem Brasil, com país editável e listas opcionais de UF e cidade. O CEP fictício consulta somente os dados embarcados. Respostas tardias são descartadas após troca de CEP, país ou fechamento do popup. Se houver um endereço conflitante, a aplicação pede uma ação explícita antes de substituir. CEP geral, desconhecido, indisponibilidade, endereços rurais e internacionais permitem preenchimento manual. A suíte cobre país emissor separado, homônimo Planalto em SP e PR, código postal alfanumérico, reaproveitamento do local e endereço persistido no Show.
- A interface usa rótulos naturais, aviso discreto de laboratório e identificação das evidências simuladas. O popup da Agenda mostra artista e iniciais antes do evento e permite quebra em tela estreita. Data do evento e data efetiva da apresentação aparecem no contexto de D+1. Hoje continua vinculado à data real local, com o dia de teste explícito. Direção C e projeções por perfil preservadas.

## Validação e limites

- Node.js v24.22.3, npm 11.19.1 e Chromium 156.0.8078.79. Passaram 33/33 testes de domínio e 42/42 de navegador. As suítes incluem regressões dos ciclos anteriores e os novos S97/98/101/102.
- 52 verificações axe sem violações automatizadas em 1440, 1024, 390 e 320 px. Nos pontos de contraste inconclusivos da Agenda, a conferência complementar mediu 5,90:1 e 6,28:1. Foram geradas 13 capturas.
- O HTML foi reconstruído com os mesmos bytes. SHA-256 `130b40bb2735c8938daa58908e977fcbbe0df6a7f937736b682f437ecd30acda`.

Abertura por `file://` bloqueada pela política do Chromium Cloud. O teste executou os mesmos bytes com rede desligada e comprovou CEP, teto de R$ 0,01, contrato e persistência após recarga. Aparelho físico e comportamento de teclados/IME nativos ficam na avaliação humana. O catálogo fictício demonstra o fluxo e tem cobertura deliberadamente parcial. Fonte, licenciamento, sincronização, privacidade, fornecedor e fallback real seguem em E6. A R4.3 pode ler o estado de laboratório da R4.2/R4 no mesmo navegador e origem e grava em chave própria. O reuso depende da política de armazenamento do navegador para arquivos locais. [HTML](../prototype/offline/nine-shows-p01-r4-3.html) · [Roteiro](../prototype/README.md) · [Capturas](evidence/p01-r4-3/) · [Log bruto e checksum](evidence/p01-r4-3/verificacoes.log)

## Próximo checkpoint

ChatGPT revisa o diff, S97/98/101/102 e as regressões. Operador e vendedor abrem o HTML no computador e no celular e validam os cenários do roteiro, incluindo o CEP manual e a diferença de um centavo. Registrar o retorno na fase de revisão. A eventual reorganização documental depende de um ciclo separado. [CURRENT_STATE](../docs/CURRENT_STATE.md) · [RESUME](../docs/RESUME.md)

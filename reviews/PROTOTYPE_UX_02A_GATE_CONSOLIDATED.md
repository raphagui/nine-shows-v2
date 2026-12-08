# Portão 0 · recebimentos e abrangência comercial

## Mapa prévio dos consumidores e critério de encerramento

| Informação | Fonte | Consumidores e limite |
|---|---|---|
| Fato de depósito, valor e data | Lançamento financeiro identificado no acordo | Registro manual, baixa de parcela, edição, extrato e saldo contratual. O titular esperado nos termos pode ser sugerido. A navegação e os termos sozinhos não comprovam origem ou titular. |
| Referência ao sinal | Evidência comercial do mesmo acordo com ID único, tipo sinal e abrangência legítima | Conferência, atribuição, projeção individual e fechamento compartilham o mesmo diagnóstico. O contrato conserva seu papel de confirmação comercial. |
| Identificação factual | Classificação, titular e apresentação de origem documentados | Comparar fatos conhecidos entre as fontes. Permitir corrigir o extrato ou o vínculo com versão e motivo. Diferença de data/valor conserva a entrada real. |
| Crédito individual e quitação | Depósito válido, atribuição, identidade do titular e termos pertinentes | Ficha, lista filtrada, revisão, fechamento e demonstrativo. Conservar a conta integral e as versões fechadas. Uma pendência atinge somente a apresentação dependente. |

O portão exige resolver G0-3 a G0-5, preservar G0-1/2 e C1–C4 e demonstrar as jornadas normais e excepcionais da missão. C5 e o renderizador legado seguem separados. [Quarto parecer](https://github.com/raphagui/nine-shows-v2/blob/1a3f5683cac954b9831f573d76eca5d39409f9cd/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md)

## Resultado da reconciliação

O Portão 0 foi satisfeito no recorte do quarto parecer, a partir de `117f71a`. As três correções passaram nas jornadas comerciais e financeiras existentes e nas novas jornadas de navegador. C5, manutenção do renderizador legado e RF-04 continuam registrados separadamente.

| Invariante | Antes | Resultado testado |
|---|---|---|
| Origem e titular | A ficha e os termos preenchiam campos financeiros. | Registro e baixa pelas duas fichas preservam os mesmos fatos. A baixa comum continua a um clique. Identificar o titular previsto exige manifestação explícita e pode ser feito depois. |
| Conferência | Era possível conciliar um sinal interno com um extrato externo de outro titular. | A divergência identifica os campos envolvidos. A seleção do extrato correto conserva os dois lançamentos e os valores reais. |
| Identidade, abrangência e fechamento | Referência a contrato num depósito importado sustentava fechamento de R$ 10.000. | O valor do acordo permanece no extrato, o crédito individual fica a conferir e o contrato conserva sua função comercial. A correção contextual registra a versão anterior e permite fechar após conciliação. |
| Histórico e independência | As correções anteriores protegiam o extrato e seus valores. | C4 chegou a R$ 3.500 nas duas trajetórias com origem interna comprovada. Corrigir um vínculo que sustentava um demonstrativo marca revisão do Show atingido e conserva os bytes do PDF. |

[Antes](evidence/ux02a-consolidacao/logs/antes.txt) · [Depois](evidence/ux02a-consolidacao/logs/depois.txt) · [C4 nas duas fichas](evidence/ux02a-consolidacao/logs/c4-trajetorias.txt) · [Jornadas críticas](../prototype/tests/r1.browser.test.mjs#L346)

O checkpoint anterior registrou 89/89 testes de domínio e 71/71 de navegador. A consolidação passou em 93/93 e 74/74. As suítes de acessibilidade, evidências e visuais executaram 104, 92 e 28 verificações, com zero violações automáticas e itens inconclusivos para inspeção humana. Os 28 controles visuais de Financeiro e Artistas permaneceram iguais pixel a pixel. Três PDFs passaram na validação. Dois builds produziram os mesmos bytes. A verificação offline usou os bytes do HTML, rede desligada e recarga. A política do Chromium bloqueou a abertura direta pelo protocolo de arquivo. [Logs](evidence/ux02a-consolidacao/logs) · [Recebimentos em 390 px](evidence/ux02a-consolidacao/recebimentos-390.webp) · [Artistas em 390 px](evidence/ux02a-consolidacao/artistas-390.webp)

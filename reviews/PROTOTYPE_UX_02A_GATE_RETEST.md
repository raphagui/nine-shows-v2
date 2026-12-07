# UX-02A · Primeira conferência corrigida, Portão 0 ainda bloqueado

**UX02A-G0-1 foi corrigido. UX02A-G0-2 foi reproduzido tanto antes como depois da correção.** Depois de corrigir o valor de um depósito já atribuído a dois Shows, a lista financeira pode exibir um valor recebido superior ao depósito. O problema afeta o requisito de preservar as atribuições e a integridade dos valores ao reutilizar um sinal. A implementação visual do R4 aguarda a revisão desse achado. [Parecer e autorização focal de referência](https://github.com/raphagui/nine-shows-v2/blob/24f8b07324ffbd578ce2975a1c86c81b43cecb40/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md) · [Commit da correção](https://github.com/raphagui/nine-shows-v2/commit/b2f9610c6ac9c9acb53997a484f5352cf60204e8)

## UX02A-G0-1 · Origem na primeira conferência

A conferência continua disponível pelas fichas autorizadas do acordo. Ao criar o depósito, o Financeiro pode confirmar a classificação, o titular e a apresentação de origem no mesmo formulário. Esses dados podem vir de uma referência documental do sinal ou ficar a conferir. O laboratório conserva o ID do sinal e sua abrangência comercial. No vínculo a um depósito existente, conserva a identidade, a autoria, a data, o valor, o titular e a classificação da entrada. O registro da conferência identifica quem fez o vínculo e qual depósito foi vinculado.

O ensaio anterior usava um sinal exclusivo do Duo Maré, um contrato separado para Luna Vale e nenhum comprovante que identificasse o recebedor. Agora as duas jornadas produzem uma única entrada de R$ 3.000 por sessão, com origem e titular a conferir. A classificação pode ser completada depois pelo Financeiro com motivo e versão anterior preservada. O laboratório também aceita uma origem documentada ou informada pelo Financeiro já na primeira conferência. [Antes](evidence/ux02a-gate-reteste/origem-antes.txt) · [Depois](evidence/ux02a-gate-reteste/origem-depois.txt) · [Comparação após recarga](evidence/ux02a-gate-reteste/origem-do-sinal.webp)

| Ensaio | Resultado |
|---|---|
| Mesma origem pelas fichas A e B, independentemente da ordem dos artistas | O teste cruza duas ordens, dois escopos, três classificações, titular presente/ausente e duas fichas, totalizando 48 combinações. A troca de gestão de A ocorre antes da primeira conferência. |
| Sinal não localizado, repetição e alçadas | A divergência mantém o histórico. Vendedor, artista, produtor e gestor não conferem. Repetir a confirmação pela outra ficha preserva a entrada e não cria atribuição. |
| Depósito existente com valor/data diferentes da declaração | A conferência vincula o mesmo depósito, conserva o fato original e identifica o ato financeiro posterior. O teste original C1 continua rejeitando atribuição prévia fora da abrangência. |
| Origem desconhecida e identificação posterior | O ensaio em Chromium confirma por cada ficha, recarrega, informa a origem pelo menu de correção e recarrega novamente. Valor, ID, referência ao sinal e versão anterior são preservados. |

O cenário sintético **Noite de Veredas** passou a incluir uma referência de extrato com o recebedor identificado. No teste S51–55, o Financeiro agora informa o titular no ato de conferência. As assertivas originais de quitação foram conservadas. A amostra sem comprovação foi testada separadamente. [Testes de domínio](../prototype/tests/signal-origin.test.mjs) · [Ensaio de navegador](../prototype/tests/r1.browser.test.mjs#L302) · [HTML offline desta correção](../prototype/offline/nine-shows-p03-r1.html)

## UX02A-G0-2 · O acordo e a lista mostram valores recebidos incompatíveis

O acordo sintético tem duas apresentações com preços de R$ 3.500 e R$ 1.500. O sinal de R$ 3.000 abrange as duas. O Financeiro registra um depósito como R$ 5.000, atribui R$ 3.500 e R$ 1.500 e, ao conferir o extrato, corrige o valor efetivo para R$ 3.000. Depois vincula o mesmo depósito ao sinal pela ficha B.

| Momento | Entradas | Recebido no acordo | Recebido A + B na lista | Saldo do acordo |
|---|---:|---:|---:|---:|
| Antes da correção de valor | 1 | R$ 5.000 | R$ 5.000 | R$ 0 |
| Após a correção de valor | 1 | R$ 3.000 | R$ 5.000 | R$ 2.000 |
| Após o vínculo ao sinal | 1 | R$ 3.000 | R$ 5.000 | R$ 2.000 |

O Financeiro já sinaliza “Depósito do pacote com atribuição a conferir” nos dois Shows. Ainda assim, a lista apresenta **R$ 5.000 recebidos e R$ 0 a receber**. A ficha do acordo apresenta **R$ 3.000 recebidos e R$ 2.000 a receber**. A diferença surge imediatamente após corrigir o valor e persiste após o vínculo. O ensaio demonstrou divergência da projeção, com um depósito e um histórico de atribuições. Nenhuma transferência real foi simulada e nenhum fechamento foi emitido. [Capturas da mesma sessão offline](evidence/ux02a-gate-reteste/comparacao-atribuicoes.webp)

A correção do depósito mantém a versão anterior. A posição individual detecta o excesso, mas inclui os números da atribuição anterior na soma de recebimentos. A lista financeira usa essa soma. Debitar R$ 2.000 de um dos artistas ou dividir a diferença seria uma nova atribuição sem fundamento. O requisito a resolver é apresentar o valor real do acordo e a incerteza individual, preservando o histórico até que um responsável informe a distribuição sustentada pelo extrato. Esse recorte afeta a apuração financeira compartilhada, fora da correção autorizada da origem na primeira conferência. [Cálculo por apresentação](../prototype/src/settlement.mjs#L64) · [Indicador financeiro](../prototype/src/r1-finance.mjs#L95) · [Integridade monetária no Master](https://github.com/raphagui/nine-shows-v2/blob/24f8b07324ffbd578ce2975a1c86c81b43cecb40/docs/PRODUCT_MASTER-FINANCEIRO.md#L21)

O reprodutor usa os comandos públicos do motor da base. O modo de captura abre no Chromium o HTML offline com o estado produzido e verifica os dois textos visíveis. Para repetir na raiz, execute `node reviews/evidence/ux02a-gate-reteste/atribuicoes.mjs`. Para as capturas, defina também `CAPTURAR=1` e `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. As saídas da base `f27c5d9` e da correção `b2f9610` são idênticas. [Reprodutor](evidence/ux02a-gate-reteste/atribuicoes.mjs) · [Base](evidence/ux02a-gate-reteste/atribuicoes-antes.txt) · [Correção](evidence/ux02a-gate-reteste/atribuicoes-depois.txt)

## Reexecução e evidências

A comparação entre as fundações `8569afc` e `24f8b07` identificou mudanças no parecer, no índice e no checkpoint. Master, decisões, cenários, matriz de conflitos e HTMLs de referência mantêm os mesmos conteúdos. O R4 e o UX-01-A foram reabertos e percorridos. A [matriz](PROTOTYPE_UX_02A_MATRIX.md) identifica os requisitos afetados e os limites da evidência por cenário.

| Execução em `prototype/` com Node 24.22.3, npm 11.19.1 e Chromium 156.0.8078.79 | Resultado |
|---|---|
| `npm ci` e dois `npm run build:offline` seguidos de `cmp` | Builds idênticos. SHA-256 `2850c7d8e8a585cb10c8f06e935eeaab4f4c35bb916cee8e2c54fc114bf7f2d6`. |
| `npm test` | 79/79. Inclui os 73 casos originais e seis testes adicionais de origem. |
| `npm run test:browser` | 71/71. Inclui os 70 originais e o teste de conferência e correção pelas duas fichas. O ensaio offline validou a persistência com a rede desativada e os bytes do HTML em memória, devido ao bloqueio de file:// no Chromium Cloud. |
| `npm run test:a11y`, `npm run evidence`, `npm run test:visual` | 104, 92 e 28 avaliações axe, respectivamente, sem violações reportadas. Os logs detalham verificações inconclusivas para revisão humana. |
| `npm run test:pdf` | Validação de três demonstrativos, incluindo o PDF exportado pela suíte de navegador, com 1, 5 e 1 páginas. |
| R1-C4 e R1-C5 | Reproduzidos novamente. C4 envolve corrigir a data após mudança de gestão. C5 envolve desfazer anotação com destinatário digitado incorretamente. Ambos continuam abertos. |

Nos controles renderizados de Financeiro e Artistas, 24 das 28 capturas são idênticas pixel a pixel às do P03-R1 versionado. As outras quatro diferem em um retângulo de 8 × 9 pixels no campo “Vigência a partir de” do editor de participações. A amostra cobre 320, 390, 1024 e 1440 px. A verificação automatizada não substitui a avaliação do operador nem ensaio em aparelho físico. [Comparação de pixels](evidence/ux02a-gate-reteste/logs/pixels.txt) · [Logs por comando](evidence/ux02a-gate-reteste/logs)

**Decisão pendente:** revisar UX02A-G0-2 e delimitar a correção da projeção de recebimentos por Show quando o depósito efetivo divergir das atribuições anteriores. A primeira conferência está disponível para revisão na branch experimental. A integração visual R4, seus testes específicos e o HTML integrado dependem da liberação desse portão.

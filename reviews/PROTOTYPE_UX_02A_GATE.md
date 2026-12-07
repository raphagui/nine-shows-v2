# UX-02A · resultado do Portão 0

**Implementação suspensa na reconciliação.** O P03-R1 permite que a ficha financeira usada para conferir um sinal altere a origem gravada do depósito. O comportamento ocorre com as ações normais de duas fichas de um mesmo acordo. A missão exige checkpoint antes de escrever código quando a base diverge materialmente da regra. [Missão e adendo](https://github.com/raphagui/nine-shows-v2/blob/8569afca71e1921b8bf157d6f81313c4d5961ebd/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md) · [Matriz de reconciliação](PROTOTYPE_UX_02A_MATRIX.md)

## Primeira conferência do sinal em um pacote misto

Duas sessões começam com a mesma cópia da amostra criada pelos comandos comerciais da base. Duo Maré tem gestão financeira externa e um sinal ocorrido de R$ 3.000 em 01/12/2026. Luna Vale tem gestão interna e um contrato assinado separado. O sinal abrange somente o Duo. A configuração dos artistas vem de P03-R1. Não há vínculo prévio a depósito, atribuição, troca de gestão, correção posterior nem fechamento.

| Ficha usada pelo Financeiro | Origem persistida | Classificação do depósito | Texto na mesma ficha de Luna após recarga |
|---|---|---|---|
| Duo Maré | Duo Maré | Externo | R$ 3.000,00 · 01/12/2026 · recebido externamente |
| Luna Vale | Luna Vale | Sem marca de origem externa | R$ 3.000,00 · 01/12/2026 |

Nas duas sessões o laboratório mantém um depósito, o mesmo ID de evidência, o valor e a data. O titular permanece indefinido em ambas. A perda da origem externa está demonstrada. Não se observou crédito individual nem transferência à Nine. O teste C1 passa porque verifica atribuição fora de abrangência e vínculo a depósito já existente. Este ensaio alcança a **criação** do depósito durante a primeira conferência. [Capturas lado a lado, Duo à esquerda e Luna à direita](evidence/ux02a-gate/origem-do-sinal.webp) · [Dados persistidos](evidence/ux02a-gate/resultado.txt) · [Reprodutor](evidence/ux02a-gate/conferencia.mjs)

A ficha lista todos os sinais do acordo. A conferência valida o acesso ao Show aberto, procura o sinal no acordo e, ao criar o depósito, grava a origem e a classificação pela apresentação aberta. O texto “recebido externamente” depende dessa classificação. O problema antecede qualquer inclusão de apresentação ou ampliação de sinal. [Lista de sinais](../prototype/src/r1-finance.mjs#L423) · [Criação da entrada](../prototype/src/receipts.mjs#L123) · [Projeção da origem](../prototype/src/r1-finance.mjs#L469)

D03/S37/S38 e o adendo da missão exigem preservar a origem real. A gestão de uma apresentação e sua inclusão na abrangência de um sinal não estabelecem quem recebeu dinheiro. O caso impede usar a suíte verde como base suficiente para ligar “Utilizar sinal existente” ao Financeiro. Decisão solicitada ao operador: autorizar tratamento focal da origem na primeira conferência, incluindo o caso em que os dados do acordo não identificam o recebedor. O critério verificável é que conferir o mesmo fato pelas duas fichas preserve a mesma origem comprovada, o mesmo escopo, valor e data. A responsabilidade artística sozinha tampouco comprova o titular. Repetir o Portão 0 antes da implementação visual. [D01/D02 e D03](https://github.com/raphagui/nine-shows-v2/blob/8569afca71e1921b8bf157d6f81313c4d5961ebd/docs/DECISIONS-D01-D03.md#L18) · [S37/S38](https://github.com/raphagui/nine-shows-v2/blob/8569afca71e1921b8bf157d6f81313c4d5961ebd/docs/SCENARIOS-S31-S39.md#L17)

## Base e regressões

Branch nova `prototype/e5-ux02a-commercial-agenda`, criada em `7c04674bbfc7891e9b2f1568e7d3446ce800f5a5` após verificar ausência de colisão. Fundação consultada em `8569afca71e1921b8bf157d6f81313c4d5961ebd`, R4 blob `b1e18e3ee38acb2d299883fa374a61062a696ffc`. Main em `9b99f04`, PR documental #1 aberta. Apenas o checkpoint, a matriz e as evidências fazem parte desta entrega.

Em `prototype/`, Node 24.22.3, npm 11.19.1, Chromium 156.0.8078.79, com `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium`:

| Comando | Resultado observado |
|---|---|
| `npm ci` | Dependências do lock instaladas |
| `npm test` | 73/73, incluindo Comercial, Produção, Financeiro e Artistas |
| `npm run test:browser` | 70/70, incluindo navegação, persistência, negativos de acesso, C1–C3 e PDF |
| `npm run test:a11y` | 104 avaliações sem violações reportadas |
| `npm run evidence` | 92 avaliações sem violações reportadas |
| `npm run test:visual` | 28 comparações UX-01-A/P03-R1 em 320, 390, 1024 e 1440 px, com axe |
| `npm run test:pdf` | Texto, valores, privacidade e margens de três PDFs verificados (1, 5 e 1 páginas) |
| `npm run build:offline` duas vezes | Arquivos idênticos pelo cmp, iguais ao HTML versionado |

Os logs de acessibilidade registram verificações inconclusivas, inclusive contraste. O teste de PDF offline foi repetido com `R1_EXPORT_PDF` antes da verificação final. A política do Chromium bloqueia file://. A suíte usou os bytes do HTML com rede desativada e verificou persistência após recarga. O reprodutor do achado também intercepta apenas o documento local em memória e reabre a ficha após a gravação. HTML da **base**: SHA-256 `54231eff83be1bb9d37737556ec79b625681cc3824259aa2a738b494d856474b`. [Logs](evidence/ux02a-gate/logs) · [HTML offline P03-R1](../prototype/offline/nine-shows-p03-r1.html)

R1-C4 e R1-C5 foram reproduzidos separadamente conforme a revisão anterior. Em C4, corrigir somente a data após uma troca de gestão muda a classificação do recebimento para externa. Em C5, o sistema recusa desfazer uma anotação inexistente quando o nome foi digitado errado. A divergência desta missão ocorre antes de qualquer correção de data. C4/C5 e RF-04 continuam abertos. [Saída dos dois ensaios](evidence/ux02a-gate/logs/c4-c5.txt)

## Evidência visual e roteiro de revisão

O R4 foi aberto e percorrido em Mês, Semana, Dia e Lista, Comercial, ficha de Noite de Veredas, edição de Artistas e cliente e Novo Show. No UX-01-A foram percorridas a ficha financeira, Pagamentos e a ficha de Luna. No comparativo Novo Show, cada lado mostra o formulário inicial de ADMIN com os padrões de data do respectivo HTML. O R4 agrupa a identificação e exibe resumo lateral em 1024 px. O P03-R1 organiza a carteira e o local em blocos de largura inteira. Estas são capturas **anteriores** à integração. [320 px](evidence/ux02a-gate/novo-320.webp) · [390 px](evidence/ux02a-gate/novo-390.webp) · [1024 px](evidence/ux02a-gate/novo-1024.webp) · [1440 px](evidence/ux02a-gate/novo-1440.webp)

1. Compare a entrada de R$ 3.000 na mesma ficha de Luna nas duas capturas. Em ambas, o contratado é R$ 9.000, o recebido é R$ 3.000 e o saldo é R$ 6.000. Confira a diferença na linha do depósito. [Comparação](evidence/ux02a-gate/origem-do-sinal.webp)
2. Para reproduzir, execute `npm ci` em `prototype/`, faça o build e, na raiz, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node reviews/evidence/ux02a-gate/conferencia.mjs`. O ensaio usa dados sintéticos e sessões independentes. [Modal pelo Duo](evidence/ux02a-gate/gate-0.png) · [Modal pela Luna](evidence/ux02a-gate/gate-1.png)
3. Confira a referência de preservação de Financeiro e Artistas. Noite de Veredas apresenta os mesmos R$ 10.000 contratados e R$ 3.300 pagos nos dois lados. O catálogo mobile identifica Luna e Banda Horizonte, com a navegação setorial própria de cada versão. [Recebimentos, 1024 px](evidence/ux02a-gate/ux01-recebimentos-1024.webp) · [Artistas, 390 px](evidence/ux02a-gate/ux01-artistas-390.webp)

A implementação, seu HTML offline, a comparação pós-alteração, os testes adicionais do adendo e a homologação humana aguardam a resolução do portão.

# UX-02A-R4 · entrega experimental para revisão

A integração parte de `f796b1b` na branch `prototype/e5-ux02a-commercial-agenda`. O HTML reúne Agenda, Comercial, Novo Show e ficha comercial. O parecer de 08/12 confirmou o critério de fechamento aplicado a R4-1. A reconciliação anterior cobre G0-1 a G0-5 e C1 a C4. C5, renderizador legado, RF-04, UX-03, E4 e E6 seguem com as decisões e pendências anteriores. [HTML offline](../prototype/offline/nine-shows-p03-r1.html) · [Parecer e missão](https://github.com/raphagui/nine-shows-v2/blob/dddabbb8c65e6d37b12bf88a49235d9eae104065/reviews/PROTOTYPE_UX_02A_IMPLEMENTATION_MISSION.md) · [Matriz](PROTOTYPE_UX_02A_MATRIX.md)

## Resultado financeiro

No ensaio, A tem R$ 3.500 quitados e B tem R$ 1.500 atribuídos. Ao incluir C, os R$ 5.000 continuam ligados ao escopo original. O preço final da venda ampliada fica a definir. A inclusão conserva o extrato, o titular e os termos. C começa em negociação. O ato de utilizar o sinal existente registra quem ampliou o compromisso, quando e quais apresentações passaram a integrar a abrangência. O extrato e a conferência conservam a identidade e os valores anteriores. A ficha apresenta o estado da conferência antes de confirmar a ampliação.

| Ação no mesmo acordo | A | C |
|---|---|---|
| Incluir C sem preço | Continua apta a fechar ou conserva a versão 1 | Em negociação, adicional a definir |
| Confirmar C pelo sinal existente | Mesmas atribuições, quitação e PDF histórico | Confirmada comercialmente, crédito zero, fechamento pendente |
| Acordar adicional de R$ 1.200 e atribuir a C um recebimento real desse valor | Conserva o preço, o crédito e a versão | Crédito de R$ 1.200. Preço final do acordo de R$ 6.200 |
| Revisar o preço atribuído de A após o fechamento | Abre revisão e preserva o PDF da versão 1 | Conserva a atribuição própria |

O teste positivo cobre A aberta e A fechada, as duas ordens dos membros, recarga, rejeição por papel, repetição do ato e PDF byte a byte. A conferência de sinal pendente conserva seu estado. Um excesso de R$ 0,01 no depósito anterior continua sinalizado após a inclusão. Os demais ensaios do portão cobrem vínculo incoerente, titular conflitante, atribuição acima do depósito, revisão de pagamentos e obrigações. [Teste do motor](../prototype/tests/r4.test.mjs) · [Jornadas pela interface](../prototype/tests/r4.browser.test.mjs) · [Master](https://github.com/raphagui/nine-shows-v2/blob/dddabbb8c65e6d37b12bf88a49235d9eae104065/docs/PRODUCT_MASTER-FINANCEIRO.md#L22) · [S47 e S49](https://github.com/raphagui/nine-shows-v2/blob/dddabbb8c65e6d37b12bf88a49235d9eae104065/docs/SCENARIOS-S40-S50.md#L19)

## Percursos comerciais

A Agenda oferece mês, semana, dia e lista, com data selecionada, resumo, radar e indisponibilidade. O Comercial agrupa as apresentações pelo ID do acordo e mantém busca, carteira, histórico e filtros. A ficha conserva a situação individual, as evidências, o histórico e os acessos autorizados aos setores. Os formulários contextuais usam as mesmas operações de gravação que as ações da ficha. Os testes exercitam confirmação por contrato, passagem pela Produção e pelo Financeiro, cancelamento de edição, retorno de foco e navegação do navegador.

| Tarefa no cadastro | Interações de preço a partir da criação dos membros |
|---|---|
| Um Show, preço global simples | Um campo de valor, sem escolher o modo de pacote |
| Pacote de duas apresentações com preço global | Pacote vem selecionado. Um campo para o total. Um toque revela a composição e outro controle permite informar os valores por artista |
| Preços individuais completos | Uma seleção de modo e um campo de valor por apresentação. O total resulta da soma |
| Preço individual parcial | O mesmo percurso aceita um valor conhecido e outro em aberto. A prévia mostra o subtotal |
| Total explícito previamente digitado | Uma troca de modo mantém o total como referência e conserva os campos digitados. O retorno ao pacote permite editar o valor original |

A contagem descreve os controles de preço do percurso global padrão. Identificação, cliente, datas e salvamento são comuns aos percursos. Os testes cobrem também cachê, logística, componentes parciais, troca de modo, parcelas e excesso de um centavo. O rascunho persiste na sessão da aba por perfil e é descartado no salvamento ou na reinicialização do laboratório. [Teste de preços](../prototype/tests/r4.browser.test.mjs#L83) · [Estados e erros](evidence/ux02a-r4-integrado/estados)

## Comparação visual

Os pares mostram o estudo à esquerda e a implementação à direita, na mesma largura. Para as telas comerciais, o comparador carrega o estudo de `dddabbb8`, ajusta o cenário para Festival Aurora e usa os bytes do HTML integrado. Os controles setoriais usam a rotina de comparação da P03-R1 com o estudo UX-01-A. [Gerador comercial](evidence/ux02a-r4-integrado/comparar.mjs) · [Gerador setorial](../prototype/tests/r1-visual.mjs)

| Tela | 320 px | 390 px | 1024 px | 1440 px |
|---|---|---|---|---|
| Agenda · mês | [320](evidence/ux02a-r4-integrado/agenda-320.webp) | [390](evidence/ux02a-r4-integrado/agenda-390.webp) | [1024](evidence/ux02a-r4-integrado/agenda-1024.webp) | [1440](evidence/ux02a-r4-integrado/agenda-1440.webp) |
| Semana | [320](evidence/ux02a-r4-integrado/semana-320.webp) | [390](evidence/ux02a-r4-integrado/semana-390.webp) | [1024](evidence/ux02a-r4-integrado/semana-1024.webp) | [1440](evidence/ux02a-r4-integrado/semana-1440.webp) |
| Dia | [320](evidence/ux02a-r4-integrado/dia-320.webp) | [390](evidence/ux02a-r4-integrado/dia-390.webp) | [1024](evidence/ux02a-r4-integrado/dia-1024.webp) | [1440](evidence/ux02a-r4-integrado/dia-1440.webp) |
| Lista | [320](evidence/ux02a-r4-integrado/lista-320.webp) | [390](evidence/ux02a-r4-integrado/lista-390.webp) | [1024](evidence/ux02a-r4-integrado/lista-1024.webp) | [1440](evidence/ux02a-r4-integrado/lista-1440.webp) |
| Comercial | [320](evidence/ux02a-r4-integrado/comercial-320.webp) | [390](evidence/ux02a-r4-integrado/comercial-390.webp) | [1024](evidence/ux02a-r4-integrado/comercial-1024.webp) | [1440](evidence/ux02a-r4-integrado/comercial-1440.webp) |
| Novo Show | [320](evidence/ux02a-r4-integrado/novo-320.webp) | [390](evidence/ux02a-r4-integrado/novo-390.webp) | [1024](evidence/ux02a-r4-integrado/novo-1024.webp) | [1440](evidence/ux02a-r4-integrado/novo-1440.webp) |
| Ficha comercial | [320](evidence/ux02a-r4-integrado/ficha-320.webp) | [390](evidence/ux02a-r4-integrado/ficha-390.webp) | [1024](evidence/ux02a-r4-integrado/ficha-1024.webp) | [1440](evidence/ux02a-r4-integrado/ficha-1440.webp) |
| Editar cliente | [320](evidence/ux02a-r4-integrado/edicao-320.webp) | [390](evidence/ux02a-r4-integrado/edicao-390.webp) | [1024](evidence/ux02a-r4-integrado/edicao-1024.webp) | [1440](evidence/ux02a-r4-integrado/edicao-1440.webp) |

O laboratório conserva a navegação para os setores autorizados, os filtros compactos no celular, o dia de teste, o radar, o cadastro de clientes e locais, os controles históricos e as informações financeiras contextualizadas. Isso altera a altura de alguns painéis, a posição dos controles e a densidade da ficha em relação ao estudo. A aceitação de espaçamento, hierarquia, clareza dos preços e facilidade de uso depende da avaliação do operador.

### Financeiro e Artistas

| Base de comparação, sete estados em quatro larguras | Resultado |
|---|---|
| Checkpoint f796b1b recriado com o mesmo Chromium, data e dados do HTML integrado | 28 de 28 idênticas pixel a pixel |
| Controle regenerado na reconciliação anterior | 24 de 28 idênticas. Nos quatro diálogos de participações, 53 pixels mudaram no dígito da data de vigência sugerida |
| Imagens que foram publicadas na P03-R1 original em 7c04674 | 20 de 28 idênticas. Quatro listas já traziam no checkpoint as legendas de gestão interna do portão financeiro. As outras quatro diferenças estão no dígito da vigência |

O comparador percorre as 28 combinações e registra a quantidade de pixels e o retângulo de cada diferença. No relatório histórico de f796b1b, o log terminava na 25ª linha com 24 imagens idênticas e uma diferença. A medição daquela execução estava incompleta. [Comparação com f796b1b](evidence/ux02a-r4-integrado/logs/pixels-checkpoint.txt) · [Controle anterior](evidence/ux02a-r4-integrado/logs/pixels-controle-anterior.txt) · [Capturas da P03-R1 publicada](evidence/ux02a-r4-integrado/logs/pixels-p03.txt) · [Detalhe da vigência](evidence/ux02a-r4-integrado/vigencia-320.png) · [Lista original e integrada](evidence/ux02a-r4-integrado/lista-p03-publicada-320.webp) · [28 pares com UX-01-A](evidence/ux02a-r4-integrado/ux01)

## Regressões e reprodução

O ponto de partida registrou 93 testes de domínio e 75 de navegador. A suíte integrada mantém os cenários originais e acrescenta as trajetórias R4. Nos testes legados, os seletores acompanham o nome Novo Show, a abertura opcional dos valores por artista e a hierarquia artista/evento da ficha. O teste de recarga verifica cada seletor das duas apresentações restauradas e a identidade única do local cadastrado. [Baseline](evidence/ux02a-r4/logs) · [Diff de implementação](https://github.com/raphagui/nine-shows-v2/compare/f796b1b...02432e2)

| Verificação | Resultado | Registro |
|---|---|---|
| Instalação pelo lockfile | Node 24.22.3, Chromium 156, dependências disponíveis no cache de npm | [Instalação](evidence/ux02a-r4-integrado/logs/ci.txt) |
| Domínio | 98 de 98 testes passaram | [Domínio](evidence/ux02a-r4-integrado/logs/dominio.txt) |
| Navegador e HTML offline | 81 de 81 testes passaram, incluindo seis jornadas novas com o HTML integrado | [Navegador](evidence/ux02a-r4-integrado/logs/navegador.txt) |
| Acessibilidade | 104 verificações da suíte transversal, 92 da suíte financeira, 28 controles UX-01-A e 32 telas R4. Zero violações automáticas reportadas | [Transversal](evidence/ux02a-r4-integrado/logs/axe.txt) · [Financeira](evidence/ux02a-r4-integrado/logs/evidence.txt) · [UX-01-A](evidence/ux02a-r4-integrado/logs/visual.txt) · [R4](evidence/ux02a-r4-integrado/logs/comparacoes.txt) |
| Demonstrativos | Três PDFs verificados quanto a texto, acentos, margens e privacidade. A trajetória de ampliação verifica os bytes da versão anterior | [PDF](evidence/ux02a-r4-integrado/logs/pdf.txt) |
| Build offline | Dois builds consecutivos idênticos. SHA-256 `917d77d0ea2d07c8d032d9e9213117da4917ac90985e64b9a9b7a012ee71a7a5` | [Builds](evidence/ux02a-r4-integrado/logs/build.txt) |

Os testes offline executam o próprio documento com a rede desligada, armazenamento do navegador, recarga, salvamento e download de PDF. O Chromium gerenciado desta execução bloqueou a navegação direta por `file://` com `ERR_BLOCKED_BY_ADMINISTRATOR`. O ensaio usou uma origem interceptada que entregava somente o HTML. As larguras e os gestos de toque foram emulados. A abertura pelo gerenciador de arquivos de um celular físico e a homologação humana continuam pendentes. Os logs distinguem violações de itens que o axe deixou para avaliação manual, como contraste em sobreposições e atributos de menus.

Para repetir a partir da branch experimental, disponibilize também a referência `dddabbb8` nas referências Git locais. Execute em `prototype/`:

```sh
npm ci
npm run build:offline
npm test
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
npm run test:browser
npm run test:a11y
npm run test:visual
npm run evidence
npm run test:pdf
cd ..
node reviews/evidence/ux02a-r4-integrado/comparar.mjs
```

O comparador usa Python, Pillow e a fonte DejaVu Sans. Para reproduzir a comparação com o checkpoint, gere os sete estados com `test:visual` em cada revisão usando o mesmo navegador, dia e dados. Passe os dois diretórios de PNG a `pixels.py`. O relatório separa a comparação entre revisões da comparação contra os estudos de design.

## Roteiro de revisão humana

1. Baixe o HTML e escolha ADMIN no menu de perfil. Abra a Agenda, selecione Semana e navegue pela virada do mês. Abra um resumo e use Escape. Confira o retorno à data e ao controle que abriu o resumo.
2. No Comercial, abra Novo Show, selecione cliente e artista e adicione outra apresentação. Experimente um preço global e valores individuais. Deixe um valor em aberto, alterne entre os modos, complete o segundo valor e confira o total.
3. Na ficha, edite um grupo, cancele e reabra. Salve uma alteração e confira a apresentação e o histórico. Abra uma irmã e verifique as condições particulares de cada uma.
4. Em um acordo com sinal, adicione uma apresentação com data disponível. Confira o estado inicial. Use o sinal existente somente quando o compromisso comercial passar a abrangê-la. Compare escopos, estado da conferência e número de entradas no Financeiro. O ensaio automatizado reproduz o fechamento nas duas trajetórias.
5. Compare Financeiro e Artistas nas quatro larguras. Em Produção, confira as operações disponíveis para o perfil, a mesma apresentação e seus custos. Registre o que o operador considera adequado e o que deseja ajustar.

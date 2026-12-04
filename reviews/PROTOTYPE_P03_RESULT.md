# P03 · Apuração e fechamento financeiro experimental

O laboratório fecha individualmente um Show quitado e entrega ao artista o PDF daquela versão. Noite de Veredas reconciliou o preço de R$ 10.000 com R$ 3.300 de custos, R$ 1.400 de deduções e R$ 5.300 de carreira. No Circuito Cedro, uma entrada de R$ 5.000 sustentou a quitação da abertura de R$ 3.500 enquanto o encerramento permaneceu aberto.

A execução usou a P02-R3 `544f226ec4e7ff35f387783fe267972e6ff79050` e a autorização A–E do commit documental `c8ead85a57bb560a25963818f0fd1300d00aa1e6`. O código e os testes finais estão em `a1b3ded206e524029c68530f6a775932f3007309` da branch `prototype/e5-p03-financial-settlement`. A documentação posterior da fundação foi consultada por referência. O checkpoint e as evidências acompanham o código nesta branch. [Missão](https://github.com/raphagui/nine-shows-v2/blob/c8ead85a57bb560a25963818f0fd1300d00aa1e6/reviews/PROTOTYPE_P03_MISSION.md) · [Roteiro R2/R3/P03](../prototype/README.md) · [HTML](../prototype/offline/nine-shows-p03.html)

## A · Participações e titularidade

**D03, D04, S45 e S46.** Artistas reutiliza a identidade de pessoa ou empresa da Produção. Financeiro e ADMIN configuram destinos e versões com vigência e autoria. O artista consulta a própria participação e os demonstrativos do seu escopo. O Gestor tem a atribuição econômica de pacote, sem acesso à edição geral do Financeiro. A ausência de Pix permite cadastrar uma pessoa, lançar um custo e configurar participação.

A conferência comercial R3 guarda o instante do registro da evidência. Em registro tardio, esse instante pode diferir da venda. Quando precisa apurar, a ficha solicita a data real e fixa a versão escolhida pela vigência. Uma revisão explícita do Show tem prévia, fundamento e autoria. A escolha local permanece ligada à versão, inclusive após cadastro de outra configuração. Participantes incompletos podem ser salvos. A divisão definitiva exige total exato e destinatários identificados. O demonstrativo distingue titular próprio, ausência expressa de participação direta e vínculo ainda a definir.

No ensaio S45, a venda de 10/01 conservou v1 após cadastrar v2 com vigência em 01/02. A venda de 07/02 usou v2. A aplicação contextual de v2 à venda anterior preservou o histórico. A matriz percorreu cinco participantes, percentual com quatro casas, composição incompleta, Pix ausente, mudança de destino e negativas de acesso. [Domínio](evidence/p03/p03-domain.log) · [Artistas](evidence/p03/artistas-1440.png)

## B · Apuração única em centavos

**D04, D06.5 e S41–S50.** O cálculo usa inteiros em centavos e `BigInt` nas operações. Os percentuais admitem quatro casas decimais, com 1.000.000 de unidades representando 100%. Para cada dedução positiva, a metade do centavo arredonda para cima. A divisão integral usa quociente e maiores restos, desempatados por ID do participante. A permutação de uma lista com as mesmas identidades produz o mesmo resultado. Diferença contratual, percentual incompleto e depósito sem vínculo mantêm seus valores pendentes.

| Cenário | Resultado esperado e verificado |
|---|---|
| S42 · 7.000 de cachê e 3.000 de logística | Transporte 2.500, equipe 800, Fee 700 e comissão 700. Carreira 5.300. A divisão 60/25/15 produz 3.180, 1.325 e 795. |
| S41 · logística real 3.500 | Carreira 5.100. A comissão revisada a 8% produz 560 e a carreira passa a 5.240. Fee permanece 700. |
| S43 · cachê integral 1.500 | Deslocamento 100, outros custos 200 e deduções de 150 cada. Carreira 900. O global de 1.500 sem composição ficou pendente. |
| S44 · custo adicional de 200 | A prévia caiu de 5.800 para 5.600. Registrar o pagamento do custo preservou 5.600. |
| S50 · centavos | 100,00 com 33,33/33,33/33,34 resultou em 33,33/33,33/33,34. Um centavo entre cinco destinos empatados foi integralmente para o primeiro ID estável. |
| RF-04 · zero e déficit | Custos de 9.000 e deduções de 1.400 produziram −400, sem repasse negativo. Com custos de 8.600, a carreira zerou. O exemplo zero só fechou depois da quitação comprovada dos débitos e da entrada. |

A equipe entra como custo próprio por padrão. O Financeiro identifica a finalidade de uma despesa já lançada, inclusive logística externa paga diretamente pelo contratante. Custo já pago entra uma vez. O custo legado compartilhado permanece identificado para conciliação específica. A falta de classificação mantém a prévia com pendência. Taxa ausente, remuneração fixa e base excepcional precisam de condição acordada que o modelo percentual atual represente. [Apuração](evidence/p03/apuracao-1440.png) · [Pendências em 320 px](evidence/p03/pendencias-320.png)

## C · Obrigações, fatos e correções

**D05.2, D05.3 e B8–B11.** No caminho comum de demonstração, a ficha registra os direitos quando o operador identifica o acordo efetivo com os titulares. A identidade da linha combina natureza econômica e credor. O registro fixa versão, montante e pagador. O recálculo mantém direitos e fatos anteriores. Um novo acordo expresso cria outra revisão de direitos. Uma discrepância com pagamento ocorrido continua visível.

O Financeiro registra fatos anteriores à entrada ou à prestação. A baixa integral usa a data local, o saldo e o destino exibidos. Parcial, destino diverso, correção e retirada de anotação específica preservam o histórico. A mudança do Pix após a constituição requer conferência contextual. No teste de custo tardio, o artista já tinha recebido 3.000. A prévia caiu a 2.700 e o sistema conservou o pagamento, o direito e a diferença de 300. O ensaio S51–55 registrou custo antes de haver entrada, sinal de 3.000, complemento de 4.000, entrada de 5.000 e saldo de 8.000 sobre 20.000. A conferência repetida do sinal manteve uma entrada vinculada.

No exemplo, **Operadora Palco** é a titular sintética dos recebimentos e a pagadora. **Nine Shows** é credora do Fee, **Nine Music** é participante da carreira e **Bia Passo** recebe a comissão. Quando devedor e credor coincidem, o fluxo aponta a questão de titularidade. A correção de titular em uma entrada importada mantém a versão anterior. O teste de duas abas cobriu gravação recusada por quota, recuperação do rascunho e duplo toque. A escrita usa Web Locks quando disponíveis e revalida o estado salvo. O fallback tem detecção de obsolescência e a atomicidade entre abas permanece sem garantia nesse modo. [Pagamentos](evidence/p03/pagamentos-390.png) · [Recebimentos](evidence/p03/recebimentos-1440.png) · [Navegador](evidence/p03/p03-final-browser.log)

## D · Fechamento e PDF

**D05.4, D05.5, S53–55.** A mutação de fechamento recalcula as dependências e confere recebimento individual, escopo dos sinais, titulares, custos, direitos e pagamentos. Entrada excedente, credor com divergência ou valor ainda desconhecido impedem a conclusão dependente. O fechamento registra identidade, versão, data e autor, termos, participações, atribuições pertinentes, gastos e fatos de pagamento. A ficha definitiva e o PDF consultam o snapshot. Repetir a conclusão devolve a mesma versão. A revisão autorizada conserva as prestações, fatos e PDFs anteriores. Alterações materiais feitas pelas operações da aplicação encaminham os Shows afetados para revisão.

O PDF A4 é gerado localmente em PDF 1.4 com fontes padrão Helvetica e codificação WinAnsi. O protótipo gera os mesmos bytes para um snapshot e dispensa biblioteca de PDF na aplicação. A projeção inclui apenas o Show, as entradas individuais, custos, deduções, a parte própria, o agregado das demais participações e os pagamentos do artista. O arquivo tem ID, emissão e versão. Os dados de destino, o nome de outros beneficiários da carreira e o global de outro escopo ficam fora dessa projeção. O suporte tipográfico foi verificado para português e acentos representáveis em WinAnsi.

O Chromium baixou o arquivo pelo perfil Artista, inclusive com a rede desativada. Foram verificados bytes, repetição após recarga, texto extraído, valores, privacidade e limites das palavras na página. A amostra normal tem uma página. O ensaio de 52 custos adicionais com descrições longas produziu cinco páginas, com conferência da primeira à última descrição. [PDF do artista](evidence/p03/demonstrativo-artista.pdf) · [PDF longo](evidence/p03/demonstrativo-longo.pdf) · [Renderização](evidence/p03/demonstrativo-artista-mupdf.png) · [Última página](evidence/p03/demonstrativo-longo-mupdf.png) · [Conferência Poppler](evidence/p03/pdf.log)

## E · Acordo com múltiplos Shows

**D02, D03, D06.5, D07 e S48–49.** A negociação permanece em 5.000. Gestão ou Financeiro autorizado registra 3.500 e 1.500 com a referência do acordo. Financeiro vincula partes do depósito efetivo aos Shows. Preço por apresentação e destinação do depósito têm históricos separados. O comando de atribuição confere as somas, os limites conhecidos e o escopo do sinal. Não existe fórmula de divisão automática dos valores.

No navegador, a abertura ficou com 3.500 recebidos, cinco direitos quitados e um fechamento. O acordo manteve um único depósito, e o encerramento permaneceu aberto. O domínio verificou a revisão seletiva da atribuição, sinal de escopo parcial, custo exclusivo do irmão, consulta de artista alheio e conservação dos bytes do PDF original. A despesa ordinária de 800 no segundo Show preservou o fechamento do primeiro. Gestão externa ou não aplicável mantém seu escopo e admite o custo pontual da Nine conforme B10. A R3 preserva os fatos anteriores de um cancelado e restringe novos registros. A política de regularização financeira de cancelados continua em aberto. [Pacote](evidence/p03/pacote-1024.png) · [Fechamento](evidence/p03/fechamento-1440.png)

## Verificação e limites de homologação

| Execução local | Domínio | Navegador | Auditorias axe |
|---|---:|---:|---:|
| Base R3 `544f226` | 48/48 | 60/60 | 104 |
| P03 | 63/63 | 64/64 | 196, sendo 104 herdadas e 92 da missão |

Node.js 24.22.3 LTS, npm 11.19.1, Chromium 156.0.8078.79, Playwright 1.58.2 e axe-core 4.11.1. As assertivas R3 foram preservadas, com ajustes de chave e do caminho do novo HTML no ensaio da P03. S94 passou em 390 e 1440 px nas rodadas registradas. O roteiro de reprodução inclui os comandos de build, domínio, navegador, axe, captura e verificação do PDF. [Roteiro](../prototype/README.md) · [Base de domínio](evidence/p03/base-test.log) · [Base de navegador](evidence/p03/base-test-browser.log) · [Base axe](evidence/p03/base-test-a11y.log)

As verificações em 320, 390, 1024 e 1440 px não reportaram violações axe. Houve itens inconclusivos de contraste e de atributos ARIA nos controles indicados nos logs. A inspeção visual cobriu resumo econômico, listas, menus, modais, destinos longos, pendências, fechado e páginas do PDF. Os quatro pares Agenda/Comercial de 1440 e 390 px foram idênticos pixel a pixel. Os pares de Festival Aurora documentam também Produção e a mesa antes/depois. A identificação de versão no rodapé e o enquadramento variam. O Financeiro ganha acesso à apuração, saldo de direitos e seções de fechamento. [Comparação](evidence/p03/comparacao-visual.log) · [Auditorias herdadas](evidence/p03/p03-final-a11y.log) · [Auditorias P03](evidence/p03/p03-final-evidence.log) · [Capturas e logs](evidence/p03/)

O HTML final tem **474.000 bytes** e SHA-256 `016adc10332378406dc8012429336382084acb39d3b5a4fc6e3903eee40e902b`. Duas compilações foram comparadas byte a byte. A política do Chromium Cloud bloqueou a navegação direta em `file://`. A verificação offline carregou os mesmos bytes em memória e exercitou navegação, persistência, fechamento e download. A abertura local, a compatibilidade do armazenamento, o toque e o clipboard em dispositivo físico aguardam homologação. [Build e hashes](evidence/p03/build.log)

**Próximo portão.** Revisão independente do diff R3→P03 e homologação integrada pelo operador, Produção e Financeiro. Validar autonomia e esforço frente ao Excel, titularidade real, constituição de direitos, Fee, exceções de base, cobertura, entrada excedente, destinos divergentes e regularização de fatos tardios/cancelados. A fatia simula permissões e fatos financeiros no navegador. Segurança produtiva, decisão definitiva de RF-04 e confirmação bancária permanecem fora desta entrega E5. [Checkpoint](../docs/CURRENT_STATE.md)

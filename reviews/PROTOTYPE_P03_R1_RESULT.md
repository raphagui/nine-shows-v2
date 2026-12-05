# P03-R1 · resultado técnico e visual

A R1 está pronta para revisão independente. O caso Noite de Veredas chegou ao fechamento com dois recebimentos, sete pagamentos restantes e emissão do PDF individual de Luna Vale. O operador aprovou o UX-01-A. A homologação da implementação pelo operador e pelo Financeiro permanece aberta. [HTML autônomo](../prototype/offline/nine-shows-p03-r1.html) · [Roteiro de homologação](../prototype/README.md) · [PDF obtido no navegador](evidence/p03-r1/veredas-r1.pdf)

## Base e autoridade

Branch exclusiva `prototype/e5-p03-financial-settlement-r1`, descendente da P03 `db9afa320f6fe31821c35ef7219c20798ac7613e`. O commit de código e HTML é `b2e315e89003371904aa2b6164e0da8e139be0e9`. A missão foi lida na fundação `2a970aa4637751c7b242a0adfdf96acc13aeef65`. Conferidos o repositório 2.0, a main `9b99f04`, a fundação, a branch P03 e a PR documental #1. O HTML de referência foi aberto, renderizado e navegado em Chromium antes da implementação, nas quatro larguras. O blob aprovado é `a12cbc1a40085bf2c614bacc31dc5b556ca5608c`, SHA-256 `994d2388c5926a536d5e53e93103d6e60e8a3e7f4d2b09fa70c2f60121437593`. [Missão fixada](https://github.com/raphagui/nine-shows-v2/blob/2a970aa4637751c7b242a0adfdf96acc13aeef65/reviews/PROTOTYPE_P03_R1_MISSION.md) · [Estudo aprovado](../docs/design/NINE_UX_STUDY_01_A.html)

## U1 · comparação com a referência

O Financeiro e Artistas usam o CSS, a composição e os componentes do estudo. A mesa tem um único padrão de linha e três grupos. Recebimentos inicia a ficha. As listas abrem pela linha ou pelo card inteiro. Menus contextuais, foco de retorno, Esc, ações com nome acessível e adaptação da tabela em cartões conservam a operação com teclado e toque. O domínio modular e os demais setores continuam acessíveis pela navegação do laboratório.

Cada imagem abaixo coloca o estudo à esquerda e a R1 à direita. A seleção comparativa contém Noite de Veredas e Encontro das Marés, no estado inicial. Ela usa os mesmos valores comerciais, custos, pagamentos, divisão e sinal do estudo. A lista completa entregue também contém os Shows de regressão. Os arquivos PNG de cada lado permitem inspeção em resolução original.

| Estado | 1440 px | 1024 px | 390 px | 320 px |
| --- | --- | --- | --- | --- |
| Lista financeira | [1440](evidence/p03-r1/comparacao-lista-1440.webp) | [1024](evidence/p03-r1/comparacao-lista-1024.webp) | [390](evidence/p03-r1/comparacao-lista-390.webp) | [320](evidence/p03-r1/comparacao-lista-320.webp) |
| Ficha em Recebimentos | [1440](evidence/p03-r1/comparacao-recebimentos-1440.webp) | [1024](evidence/p03-r1/comparacao-recebimentos-1024.webp) | [390](evidence/p03-r1/comparacao-recebimentos-390.webp) | [320](evidence/p03-r1/comparacao-recebimentos-320.webp) |
| Ficha em Pagamentos | [1440](evidence/p03-r1/comparacao-pagamentos-1440.webp) | [1024](evidence/p03-r1/comparacao-pagamentos-1024.webp) | [390](evidence/p03-r1/comparacao-pagamentos-390.webp) | [320](evidence/p03-r1/comparacao-pagamentos-320.webp) |
| Editor de Fee | [1440](evidence/p03-r1/comparacao-fee-1440.webp) | [1024](evidence/p03-r1/comparacao-fee-1024.webp) | [390](evidence/p03-r1/comparacao-fee-390.webp) | [320](evidence/p03-r1/comparacao-fee-320.webp) |
| Catálogo | [1440](evidence/p03-r1/comparacao-artistas-1440.webp) | [1024](evidence/p03-r1/comparacao-artistas-1024.webp) | [390](evidence/p03-r1/comparacao-artistas-390.webp) | [320](evidence/p03-r1/comparacao-artistas-320.webp) |
| Perfil | [1440](evidence/p03-r1/comparacao-perfil-1440.webp) | [1024](evidence/p03-r1/comparacao-perfil-1024.webp) | [390](evidence/p03-r1/comparacao-perfil-390.webp) | [320](evidence/p03-r1/comparacao-perfil-320.webp) |
| Editor de participações | [1440](evidence/p03-r1/comparacao-participacoes-1440.webp) | [1024](evidence/p03-r1/comparacao-participacoes-1024.webp) | [390](evidence/p03-r1/comparacao-participacoes-390.webp) | [320](evidence/p03-r1/comparacao-participacoes-320.webp) |

Na inspeção visual foi corrigida a largura das linhas empilhadas no celular. O teste compara a largura do cartão com a tabela. Em Pagamentos no celular, as duas capturas começam nas abas. As diferenças visíveis restantes têm as seguintes origens.

- O cabeçalho conserva a troca de perfil e os setores da P03. Ocupa uma linha adicional no celular. A ficha e o catálogo conservam o acesso de volta e o quarto artista da base. O catálogo distingue carreiras configuradas e cadastros ainda incompletos. [Catálogo em 390 px](evidence/p03-r1/comparacao-artistas-390.webp)
- O modal de participações acrescenta titular da participação própria, vigência e restante. Essas informações sustentam o corte por venda e a privacidade do demonstrativo. O formulário ocupa mais altura. O perfil mantém o histórico de configurações como consulta secundária. [Editor em 320 px](evidence/p03-r1/comparacao-participacoes-320.webp)
- As datas, destinos sintéticos e textos de conferência vêm dos registros do laboratório. O sinal tem estado comercial e confirmação financeira. Os atalhos para depósitos parciais e correções e as faltas do fechamento ocupam espaço conforme o estado. No caso externo, a ficha identifica o escopo separadamente da existência de obrigação pontual. [Recebimentos em 1024 px](evidence/p03-r1/comparacao-recebimentos-1024.webp) · [Pagamentos em 390 px](evidence/p03-r1/comparacao-pagamentos-390.webp)
- Agenda, Comercial e Produção mantêm o desenho das versões anteriores. Os controles registram as telas no mesmo laboratório e as permissões continuam verificadas nas suítes funcionais. [Agenda](evidence/p03-r1/r1-agenda-1440.png) · [Comercial](evidence/p03-r1/r1-comercial-390.png) · [Produção](evidence/p03-r1/r1-aurora-team-390.png)

## U2 · apuração e esforço operacional

Noite de Veredas parte do preço individual de R$ 10.000,00. O cachê de R$ 7.000,00 é a base de Fee e comissão, cada um de R$ 700,00. Os R$ 5.035,50 de custos incluem R$ 3.300,00 já pagos. O resultado da carreira é R$ 3.564,50. Com participações de 60%, 25% e 15%, o motor de centavos e maiores restos entrega R$ 2.138,70, R$ 891,13 e R$ 534,67. O total dos três repasses fecha exatamente.

O Financeiro ajusta Fee ou comissão pela própria linha. A composição comercial, a versão da carreira na venda, as partes e a responsabilidade alimentam o cálculo. Em um acordo expresso, com condições verificadas, a primeira baixa legítima registra o compromisso e a transferência na mesma gravação. O fechamento pode reconhecer um acordo integralmente zerado. Uma previsão indeterminada, destino ausente, mudança de titular ou divergência exige a conferência correspondente. A finalidade logística é resolvida no lançamento quando afeta a apuração. Valores desconhecidos aparecem como “A definir”.

Contagem para o caso conhecido, da lista até o demonstrativo, com Financeiro já selecionado e sete transferências simuladas. Cada ativação de controle conta uma ação. Rolagem, navegação ao comprovante e troca opcional de perfil ficam fora da medida.

| Ação | Estudo | R1 |
| --- | ---: | ---: |
| Abrir a ficha | 1 | 1 |
| Conferir o sinal informado | 1 | 2 |
| Registrar a parcela final e abrir Pagamentos | 2 | 2 |
| Registrar sete quitações integrais | 7 | 7 |
| Concluir o fechamento | 1 | 2 |
| Abrir a prévia do estudo ou baixar o PDF da R1 | 1 | 1 |
| **Total** | **13** | **15** |

As duas decisões adicionais confirmam o sinal já informado e a criação do fechamento definitivo. O caminho comum dispensa classificação coletiva, digitação dos valores de quitação e reconhecimento separado de direitos. Parcelas e depósitos admitem vínculos parciais e múltiplos, com origem e histórico preservados. [Jornada automatizada](../prototype/tests/settlement.browser.test.mjs) · [Testes de apuração e zero](../prototype/tests/r1.test.mjs)

## U3 · correções contextuais

Editar o lançamento muda o custo corrente, o destino pertinente e a apuração. A exclusão justificada retira uma duplicata ainda sem fato de pagamento e conserva o histórico. Um custo pago continua associado aos seus fatos. O histórico de pagamento permite corrigir valor, data ou destino e desfazer individualmente uma anotação que não ocorreu. Os ensaios cobrem custo de R$ 150,00 para R$ 105,00, anotação de R$ 1.500,00 para R$ 150,00, preservação de transferência real de R$ 1.500,00, parcial, revisão após entrega, custo tardio e reabertura do escopo afetado. A entrega da Produção e o PDF anterior continuam verificáveis por versão. [Casos no navegador](../prototype/tests/r1.browser.test.mjs) · [Regressão operacional](evidence/p03-r1/navegador.log)

## U4 · perfil e informações reutilizáveis

Responsabilidades, mínimo, foto, rider e participações têm editores por seção. As participações aceitam pessoas e empresas sem usuário, inclusão/remoção, destino e vigência. O participante próprio é explícito e as vendas anteriores mantêm sua configuração. O artista consulta seus Shows e seu demonstrativo individual. A cópia do rider vinculada ao Show, as adaptações e o documento assinado têm registros distintos. O mínimo compara o cachê informado, gera aviso e admite ciência de ADMIN. Foram testados valores abaixo, iguais, acima, base desconhecida e mínimo ausente.

Foto aceita PNG/JPEG e rider aceita PDF/TXT/PNG/JPEG, até 256 KiB cada. O conteúdo sintético é lido, validado e armazenado localmente. As imagens têm avatar de reserva e o rider pode ser consultado pelo arquivo salvo. O fluxo não verifica juridicamente uma assinatura. [Perfil](evidence/p03-r1/comparacao-perfil-1440.webp) · [Ensaios com arquivos e recarga](../prototype/tests/r1.browser.test.mjs)

## U5 · responsabilidades e pacote

Produção e Financeiro herdam padrões independentes do artista. ADMIN/Gestor podem alterar o Show com autoria. O Comercial mantém sua confirmação. Foram exercitadas as quatro combinações Nine/externa e não aplicável. Uma operação externa pura fica fora dos totais internos e da fila de fechamento. Uma entrada externa comprovada abate o saldo do contratante com indicação da origem. O total de obrigações da Nine inclui custos próprios e deduções pontuais devidas em uma operação externa. Fee ou comissão externa depende de base, pagador, credor e condição específica. Uma mudança de responsabilidade conserva os fatos originais.

S49 foi exercitado com um acordo, dois artistas e dois Shows. Um único depósito de R$ 5.000,00 sustentou R$ 3.500,00 na abertura e R$ 1.500,00 no encerramento. O primeiro fechamento deixou o irmão aberto. O segundo usou sua própria configuração, e os dois documentos preservaram o mesmo identificador de depósito. O primeiro PDF continuou idêntico após o segundo fechamento. A autorização do artista e a composição faltante foram exercitadas por acesso direto. A gestão conjunta de artistas em uma única apresentação continua para estudo posterior. [Teste do pacote](../prototype/tests/r1.test.mjs) · [Tela do pacote](evidence/p03-r1/pacote-1024.png)

## C1–C3 · reprodução e correção

| Achado | Observado na base P03 | Comportamento verificado na R1 |
| --- | --- | --- |
| C1 | Crédito de 150.000 centavos ao Show B, embora o sinal vinculado cobrisse apenas A. | Revalida a atribuição ao vincular em qualquer ordem. Um vínculo importado incompatível indica revisão e deixa de creditar o irmão. Preserva depósito e evidência para correção explícita. |
| C2 | 100.001 unidades da taxa e 100.000 do direito produziam o mesmo centavo, sem indicar diferença. | Compara base, pagador, titular, percentuais e participação própria. Uma mudança material exige conciliação mesmo quando o valor monetário coincide. Uma revisão equivalente preserva os direitos. O PDF anterior permanece acessível. |
| C3 | A retirada de uma anotação inequívoca falhava antes de existir direito. | Verifica o fato escolhido. Uma transferência divergente distinta continua registrada. O ensaio cobre tentativa de ocultar o próprio pagamento real e retirada legítima de outro registro. |

[Reprodução isolada antes das alterações](evidence/p03-r1/c1-c3-baseline.log) · [Reprodutor da base](evidence/p03-r1/repro-baseline.mjs) · [Casos positivos e negativos no domínio](../prototype/tests/r1.test.mjs) · [Casos no navegador](../prototype/tests/r1.browser.test.mjs)

## Execução, evidências e limites

| Verificação | Base P03 | Entrega R1 |
| --- | --- | --- |
| Domínio | 63 passaram | 73 passaram |
| Navegador, integração e jornadas | 64 passaram | 70 passaram |
| Avaliações axe | 196 sem violações detectadas | 224 sem violações detectadas, sendo 104 regressões, 92 estados financeiros e 28 estados comparativos |
| Responsividade | Quatro larguras | 1440, 1024, 390 e 320 px. Foram verificados overflow, linhas no celular, teclado, menus e emulação de toque. |
| PDF | Motor da P03 | Jornada R1 em uma página, controle da P03 em uma página e documento de cinco páginas. Texto, privacidade, limites de página e repetição dos bytes por versão verificados. |

Node.js 24.22.3, Chromium, Playwright, axe-core, ImageMagick e Poppler. A suíte conserva P01, P02-R3, P03 A–E, A1–A8 e B1–B11, incluindo foto/rider, reuso de dados, caixa por escopo, concorrência em duas abas, erro de quota, duplo clique, histórico, migração e reset. A chave da R1 é separada. A leitura de P03 ou legados mantém a fonte e os identificadores. A revisão de inconsistência importada preserva o demonstrativo emitido. O fallback sem Web Locks detecta a aba obsoleta nos casos ensaiados. Armazenamento de navegador continua sujeito a quota e às garantias do ambiente.

[Base domínio](evidence/p03-r1/base-domain.log) · [Base navegador](evidence/p03-r1/base-browser.log) · [Base axe](evidence/p03-r1/base-axe.log) · [Base financeira](evidence/p03-r1/base-evidence.log) · [R1 domínio](evidence/p03-r1/r1-domain.log) · [R1 navegador](evidence/p03-r1/navegador.log) · [R1 axe](evidence/p03-r1/r1-a11y.log) · [R1 financeira](evidence/p03-r1/r1-evidence.log) · [R1 visual e itens de revisão manual](evidence/p03-r1/r1-axe.json)

O HTML autônomo foi produzido duas vezes e comparado byte a byte. O SHA-256 da entrega é `54231eff83be1bb9d37737556ec79b625681cc3824259aa2a738b494d856474b`. O Chromium Cloud bloqueou a abertura direta por `file://`. A jornada offline serviu os mesmos bytes em memória com rede desativada e baixou o PDF. A abertura do arquivo baixado em aparelho físico, os comportamentos de clipboard do sistema, leitores de tela e o aceite visual humano dependem da homologação. O axe registrou itens para inspeção manual, inclusive cor e atributos ARIA em alguns estados. [Build reproduzível](evidence/p03-r1/build.log) · [PDF e margens](evidence/p03-r1/pdf.log) · [PDF multipágina](evidence/p03-r1/demonstrativo-longo.pdf)

Os dados, perfis e registros de transferências são sintéticos. O escopo desta branch termina na revisão independente funcional e visual e na avaliação de operador e Financeiro. RF-04 segue aberta para déficit, excedentes e exceções materiais. E4/E6 e o estudo de equipes externas, integração ampliada e operação multiartista seguem no planejamento. [Checkpoint](../docs/CURRENT_STATE.md)

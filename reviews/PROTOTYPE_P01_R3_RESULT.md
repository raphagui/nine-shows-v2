# Nine Shows 2.0 · Resultado da P01-R3

03/12/2026 · Pré-produção E5 · Aguardando revisão do ChatGPT e homologação humana.

| Referência | Estado |
| --- | --- |
| Branch de trabalho | `prototype/e5-commercial-agenda-r3` |
| Origem R2 | `b3fd5792900ffbfade918e1d7bec218edfda7495` |
| Fundação documental | `bd55571146fd7bbec8c9a1ee3fc3298e44d89464` |
| Código, HTML, testes e evidências | `65aa970f6c7382e02cd5b21d99752bd0f5c6c09f` |
| Main verificada | `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 continua aberta. |

A missão, os cenários S86/S87 e a direção C foram consultados na fundação. A lista de arquivos e o diff estão disponíveis na comparação R2 → R3. O HEAD de entrega acrescenta este relatório e o checkpoint. [Missão autorizada](https://github.com/raphagui/nine-shows-v2/blob/bd55571146fd7bbec8c9a1ee3fc3298e44d89464/reviews/PROTOTYPE_P01_R3_MISSION.md) · [Comparação R2 → R3](https://github.com/raphagui/nine-shows-v2/compare/b3fd5792900ffbfade918e1d7bec218edfda7495...65aa970f6c7382e02cd5b21d99752bd0f5c6c09f)

## A. Cadastro comercial

- A tela segue artista, cliente, negociação, evento e local, apresentação e condições especiais. As seções são contínuas. Forma de composição, valor do artista, parcelas e condições especiais abrem sob demanda. A direção C foi preservada no cabeçalho, na navegação inferior e nas ações, com a ficha e a Agenda da R2 como base.
- A busca e a criação de cliente e local acontecem no cadastro. Os campos já preenchidos ficam no rascunho da sessão. O vendedor usa sua carteira e ADMIN pode escolher o responsável autorizado. Homônimos na mesma carteira são distinguidos por contato privado quando ele identifica a opção ou por uma referência curta do cadastro.
- O contato comercial preenchido por reaproveitamento pode ser editado no Show. Essa edição torna o contato específico da apresentação. O cadastro da carteira permanece íntegro. O mesmo vale para os ajustes de endereço do Show em relação ao local compartilhado.
- O valor negociado é opcional, distingue vazio de zero e aceita centavos. A composição preserva valores divergentes e as parcelas ficam separadas dos sinais. O valor autorizado do artista fica separado do valor comercial. A data comercial pode ficar em aberto na negociação. Para confirmar, continua necessária a data comercial. O horário pode ficar a definir e só passa para D+1 por escolha explícita.
- A disponibilidade inequívoca no recorte aceito continua valendo para o novo compromisso. O radar de conflitos entre apresentações é informativo. Reagendamento, correção histórica, fechamento tardio, escopo de evidência e acesso por perfil mantêm as regressões anteriores cobertas.

## B. Cliente obrigatório e autonomia de correção

- Salvar, confirmar e substituir o vínculo exigem um cliente da carteira do responsável. A validação de domínio também vale para submissões diretas, reenvios, recuperação e pacotes. Na tela, o aviso do cadastro e da troca aparece junto ao campo, recebe foco e conserva os valores digitados. O rascunho incompleto segue disponível durante a sessão e só entra no Comercial e na Agenda após salvar.
- **Trocar cliente** aparece junto ao cliente atual. O vendedor responsável e ADMIN podem escolher ou criar outro cliente autorizado, inclusive depois da confirmação. A troca mantém o Show, seu ID, horários, preços, parcelas e confirmação. Se o contato ainda vier do cliente anterior, passa a usar o novo contato ou fica a definir. O contato já personalizado permanece no Show e pode ser revisado em **Local e contato**. A trilha automática registra nomes, IDs, autor e instante da troca.
- Sinais e contratos simulados preservam o vínculo registrado no ato, o arquivo de referência, a abrangência e os demais fatos. A ficha exibe o cliente da evidência e informa quando a revisão de documento, pagador ou obrigações pode ser necessária. A alteração cadastral é direta. Documentos assinados, baixa de caixa, cessão, adendo e alçadas de uma mudança material seguem fora do laboratório.
- O cliente pertence ao acordo compartilhado. Antes de salvar a troca em pacote, a ficha explicita quantas apresentações ela abrange. As apresentações irmãs mantêm sua identidade, agenda e estado, e outros acordos ficam fora da alteração. Um contratante diferente para uma única apresentação do pacote fica para análise em D02.

## C. Condições especiais e limites experimentais

A seção opcional inclui três campos de texto livre para exclusividade, rider e passagem de som ou ensaio. A R3 preserva esse texto no acordo sintético e registra correções no histórico. Política geográfica, regras de exclusividade, reutilização de rider, cronograma e integração com Artistas, Produção ou Contratos seguem para S83–S85. A seção é uma proposta de captura para avaliação da operação.

O laboratório guarda os dados no navegador e usa um espaço local próprio por rodada. O rascunho incompleto dura a sessão. O HTML R3 inicia com dados sintéticos da R3. As evidências antigas que chegarem sem identificação do cliente continuam a indicar a ausência dessa informação. O contrato simulado guarda referência ao arquivo e ao ato comercial. Arquivamento real do binário, auditoria de produção e persistência compartilhada ficam fora da missão. O mínimo operacional, algumas regras de D+1 e as exceções de disponibilidade para fatos ocorridos continuam em avaliação.

## Validação

| Verificação | Resultado |
| --- | --- |
| Domínio | 23 testes. Casos antigos e S86/S87, incluindo vazio, carteira alheia, reenvio, vínculo anterior, contatos, sinal e contrato com confirmação preservada, pacote e outros acordos. |
| Navegador | 21 testes. Inclui ações de cadastro e troca em 1440×900, 1024×900, 390×844 e 320×740, toque em mobile, foco nos erros, teclado, homônimos, contrato, sinal e edições independentes. |
| Axe | 28 combinações de rota/estado e largura. Nenhuma violação automatizada nas regras WCAG 2.0 e 2.1 nível A/AA examinadas. O axe também não sinalizou verificações incompletas. |
| HTML autônomo | Cadastro, criação de cliente, parcela, confirmação por contrato, troca após confirmação e recarga sem requisições externas no Chromium com rede desativada. |
| Capturas | 17 imagens. As duas capturas da sequência completa usam altura expandida para mostrar seções e ações na mesma imagem. |

O Chromium gerenciado bloqueou a navegação via `file://`. O teste autônomo usou a resposta em memória com os mesmos bytes do HTML e rede desativada. A prova cobre execução e persistência no navegador de teste. A repetição do build a partir da raiz gerou os mesmos bytes. A abertura direta da R3, o teclado virtual, a leitura assistiva e a avaliação do ritmo do cadastro em aparelhos físicos ficam para homologação. [Log bruto e checksum](evidence/p01-r3/verificacoes.log)

### Evidências visuais

| Jornada | Capturas |
| --- | --- |
| Início e sequência | [Desktop](evidence/p01-r3/01-cadastro-desktop.png) · [Sequência desktop](evidence/p01-r3/02-sequencia-completa-desktop.png) · [Mobile](evidence/p01-r3/03-cadastro-mobile.png) · [Sequência mobile](evidence/p01-r3/04-sequencia-completa-mobile.png) · [1024 px](evidence/p01-r3/05-cadastro-1024.png) · [320 px](evidence/p01-r3/06-cadastro-320.png) |
| Cadastro | [Cliente obrigatório](evidence/p01-r3/07-cliente-obrigatorio.png) · [Criação contextual](evidence/p01-r3/08-criar-cliente-sem-perder-rascunho.png) · [Composição e parcelas](evidence/p01-r3/09-composicao-e-parcelas.png) |
| Sinal e troca desktop | [Sinal confirmado](evidence/p01-r3/10-sinal-confirmado.png) · [Troca após sinal](evidence/p01-r3/11-troca-apos-sinal-desktop.png) · [Histórico da troca](evidence/p01-r3/12-historico-da-troca-desktop.png) |
| Contrato e troca mobile | [Troca após contrato](evidence/p01-r3/13-troca-apos-contrato-mobile.png) · [Evidência original](evidence/p01-r3/14-contrato-original-mobile.png) · [Histórico da troca](evidence/p01-r3/15-historico-da-troca-mobile.png) |
| Acordo compartilhado | [Alcance da troca](evidence/p01-r3/16-escopo-do-pacote.png) · [Apresentações irmãs](evidence/p01-r3/17-irmaos-preservados.png) |

## Visualização, publicação e próximo checkpoint

Baixe o HTML pelo botão **Download raw file** e abra no navegador. Para rodar o mesmo código no computador, clone a branch R3, entre em `prototype/` e use `npm start` com Node.js 22 ou superior. O endereço é `http://127.0.0.1:4173`. O roteiro inclui os comandos para regenerar o HTML e reproduzir os testes. [HTML autônomo](../prototype/offline/nine-shows-p01-r3.html) · [Roteiro de execução e testes](../prototype/README.md)

Publicação restrita à R3. A fundação, a R2, a main, a versão 1.x e a PR #1 permanecem nas referências verificadas. Integrações reais, arquitetura definitiva, deploy e P02 ficam fora deste resultado.

O próximo checkpoint é a revisão do ChatGPT sobre o diff e S86/S87, seguida da homologação humana no desktop e no celular. Registrar o feedback do operador sobre sequência, correção após confirmação, abertura offline e troca em pacote. [Checkpoint](../docs/CURRENT_STATE.md)

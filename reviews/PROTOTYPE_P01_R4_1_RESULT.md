# Nine Shows 2.0 · Resultado da P01-R4.1

03/12/2026 · Laboratório E5 · Entrega para revisão do ChatGPT e avaliação humana focal.

| Referência | Estado |
| --- | --- |
| Branch de trabalho | `prototype/e5-commercial-agenda-r4-1` |
| Base de código R4 | `91a6094703da6ca32dc446082c1b13723081ad38` |
| Fundação documental consultada | `51a7e5efb3dbf4d0c4ac309a8bd9c0fbc89ed09e` |
| Código, HTML, testes e evidências | `1905830b7e14e78815bc76f45c9677cb907aae2d` |
| Main e integração | Main `9b99f04eb30b12ae07ab43750d5ba652643a6a49`. PR #1 aberta. |

O HEAD de entrega acrescenta este relatório e o checkpoint. A R4.1 preserva a direção C e usa dados sintéticos. [Missão autorizada](https://github.com/raphagui/nine-shows-v2/blob/51a7e5efb3dbf4d0c4ac309a8bd9c0fbc89ed09e/reviews/PROTOTYPE_P01_R4_1_MISSION.md) · [Revisão da R4](https://github.com/raphagui/nine-shows-v2/blob/51a7e5efb3dbf4d0c4ac309a8bd9c0fbc89ed09e/reviews/PROTOTYPE_P01_R4_REVIEW.md) · [Diff R4 → implementação R4.1](https://github.com/raphagui/nine-shows-v2/compare/91a6094703da6ca32dc446082c1b13723081ad38...1905830b7e14e78815bc76f45c9677cb907aae2d)

## 1. Adiar e reagendar na mesma ficha · S93

O F5 relatado pelo operador não foi necessário nas oito execuções do baseline. O teste cobriu vendedor responsável em desktop (1440 px) e ADMIN em mobile emulado (390 px), negociação e confirmado, tanto no servidor local quanto com o HTML R4 em memória e rede desativada. Em todos os casos, a ficha mostrou **Adiado** e o controle de reagendamento apareceu recolhido. Foi possível expandir o controle, reagendar e salvar com D+1 sem recarga. A causa no ambiente do operador segue indeterminada.

Na R4.1, após confirmar o adiamento, a ficha exibe uma mensagem junto à ação, abre **Reagendar apresentação** e leva o foco ao controle. O editor comum de data continua ausente no estado adiado. As regras de reagendamento, recuperação e fato ocorrido continuam nas rotinas de domínio existentes. S93 verifica mesma página e ID, cliente, valor, evidências e histórico preservados, retorno ao estado coerente e nova data comercial visível na Agenda. A prova offline cobre vendedor, ADMIN e os dois estados. [Desktop](evidence/p01-r4-1/01-reagendamento-automatico-desktop.png) · [Após reagendar](evidence/p01-r4-1/02-reagendado-valor-e-historico.png) · [Mobile](evidence/p01-r4-1/03-reagendamento-automatico-mobile.png)

## 2–4. Cadastro, valor próprio e condições especiais · S94

A ordem segue **Artista e cliente → Evento e local → Apresentação → Negociação → Condições especiais**. Pacotes continuam vinculados por ID estável e mantêm artista, campos e radar sincronizados. A rodada preserva composição comercial, centavos, ação contextual de cliente e as opções de confirmação da R4.

O campo experimental de valor próprio saiu do cadastro e da edição. Uma edição comercial sem o campo preserva `artistValue`. Os valores já registrados continuam na ficha autorizada e na projeção própria do artista, e novos Shows ficam com valor desconhecido. O laboratório mantém as mesmas chaves da R4 para conservar dados sintéticos e histórico na mesma origem. A abertura de outro caminho de arquivo ou em outro navegador pode usar armazenamento separado. A implementação do futuro mínimo permanece fora da rodada. A decisão de produto é aviso não bloqueante com ciência administrativa. [Decisão D01](https://github.com/raphagui/nine-shows-v2/blob/51a7e5efb3dbf4d0c4ac309a8bd9c0fbc89ed09e/docs/decisions/D01-VALOR-MINIMO-ARTISTA.md)

O rider vem antes de exclusividade, passagem de som e ensaio. Campos das condições têm alinhamento superior e a mesma altura inicial, com redimensionamento vertical dos textos preservado. [Sequência desktop](evidence/p01-r4-1/04-nova-ordem-desktop.png) · [Rider a 1024 px](evidence/p01-r4-1/05-rider-e-alinhamento-1024.png) · [Sequência a 320 px](evidence/p01-r4-1/06-nova-ordem-320.png)

## 5–6. Hoje no calendário e artista no resumo · S94

Hoje usa a data local do dispositivo e aparece com contorno e `aria-current="date"`. A seleção mantém seu preenchimento. O seletor abre no mês da data válida já preenchida ou no mês atual para campo vazio ou inválido, preservando o que foi digitado até uma ação de escolha ou limpeza. O atalho **Hoje** apenas navega e posiciona o foco. A Agenda mantém a data de teste usada nos cenários e na lógica de expiração. Os testes fixam o relógio próximo à virada em UTC para verificar o dia local, além de seleção entre meses, virada de ano, data inválida e limpeza. [Hoje e seleção](evidence/p01-r4-1/07-hoje-e-selecao-mobile.png) · [Sem seleção](evidence/p01-r4-1/08-hoje-sem-data-selecionada-mobile.png) · [Agenda](evidence/p01-r4-1/09-hoje-e-dia-de-teste-na-agenda.png)

O nome do artista ganhou tamanho e peso equivalentes ao título do evento. O laboratório usa iniciais, pois os cenários atuais não têm foto autorizada. A projeção, os perfis, a rota direta e o retorno ao contexto da Agenda foram preservados. [Popup desktop](evidence/p01-r4-1/10-artista-no-resumo-desktop.png) · [Popup mobile no perfil artista](evidence/p01-r4-1/11-artista-no-resumo-mobile.png)

## Validação e limites

| Verificação | Resultado |
| --- | --- |
| Runtime | Node.js **v24.22.3**, npm **11.19.1**, Chromium **156.0.8078.79**. Os testes e o build offline usaram Node.js 24. |
| Domínio | 27/27, com regressões R4 e preservação de valor próprio, histórico e evidências. |
| Playwright | 31/31, incluindo S93, S94, pacotes, D+1, cadastros internacionais, troca de cliente e privacidade. Cadastro e edição verificados a 1440, 1024, 390 e 320 px. |
| Axe | 44 combinações de rota/estado e largura, sem violações automatizadas. O log identifica elementos inconclusivos no popup e registra a conferência complementar do contraste pelas cores computadas. |
| HTML | Build reproduzível byte a byte. A prova usou os mesmos bytes do HTML em memória, com rede desativada, pois o Chromium Cloud bloqueou `file://`. Inclui adiar e reagendar na mesma ficha, contrato, troca de cliente e persistência após recarga. |
| Capturas | 11 PNGs focais. As imagens da sequência completa usam altura expandida para mostrar o formulário inteiro. |

Abertura direta em aparelho físico e avaliação com tecnologias assistivas seguem para homologação. O mínimo declarado do pacote e as dependências foram preservados. Node.js 24 é a preferência do laboratório. A fundação registra a opção 24.x no hPanel. A compatibilidade efetiva do plano, dependências, execução e rollback depende de uma futura validação E6. D08 preserva IDs, vínculos, documentos e fatos da 1.x como requisitos da migração futura. [Log bruto e checksum](evidence/p01-r4-1/verificacoes.log) · [HTML autônomo](../prototype/offline/nine-shows-p01-r4-1.html) · [Roteiro e comandos](../prototype/README.md)

## Próximo checkpoint

ChatGPT revisa o diff, o relato da reprodução e S93/S94. O operador valida em desktop e celular o reagendamento imediato, a sequência do cadastro, o calendário e o popup. Após registrar o retorno humano, a organização documental ocorre em ciclo próprio, com consolidação de S92–S94 e retomada via RESUME. Publicação restrita à R4.1. [CURRENT_STATE](../docs/CURRENT_STATE.md)

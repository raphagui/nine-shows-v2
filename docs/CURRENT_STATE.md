# CURRENT STATE | Nine Shows 2.0

**PRÉ-PRODUÇÃO E5 · P01-R3 concluída no laboratório, aguardando revisão do ChatGPT e homologação humana.** A direção C segue aprovada. O ajuste focal da sequência de cadastro e a troca após confirmação ainda precisam passar pela avaliação do operador.

## Estado verificável

- Repo privado `raphagui/nine-shows-v2`. Branch experimental `prototype/e5-commercial-agenda-r3`, originada de `b3fd5792900ffbfade918e1d7bec218edfda7495` (R2). Fundação `bd55571146fd7bbec8c9a1ee3fc3298e44d89464`. Implementação, testes, HTML e evidências em `65aa970f6c7382e02cd5b21d99752bd0f5c6c09f`. O HEAD de entrega acrescenta o relatório e este checkpoint. [Missão P01-R3](https://github.com/raphagui/nine-shows-v2/blob/bd55571146fd7bbec8c9a1ee3fc3298e44d89464/reviews/PROTOTYPE_P01_R3_MISSION.md)
- Main `9b99f04eb30b12ae07ab43750d5ba652643a6a49`, PR #1 aberta e branches anteriores preservadas. Publicação restrita à R3 com dados sintéticos, sem PR adicional, merge, deploy, integração real, alteração da 1.x ou P02. [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1)
- **A:** a jornada começa por artista e cliente, segue por negociação, evento e local, apresentação e condições especiais. Busca e criação mantêm o rascunho. Termos, parcelas, composição, D+1, radar, recuperação e correção histórica têm cobertura de regressão. [Roteiro](../prototype/README.md)
- **B:** S86/S87 validam cliente obrigatório da própria carteira e troca direta pelo vendedor responsável ou ADMIN, antes ou após confirmação. A ficha explicita a abrangência em pacote. O histórico guarda os vínculos anterior e novo com autoria e data. O contato reaproveitado acompanha o novo cliente. Contatos personalizados, datas, preços, confirmação e evidências anteriores são preservados. [Relatório P01-R3](../reviews/PROTOTYPE_P01_R3_RESULT.md)
- **C:** a seção opcional de exclusividade, rider e passagem de som ou ensaio é uma proposta de captura em texto livre. S83–S85, contratante específico por apresentação em D02 e os efeitos de mudança material de contratante seguem em aberto. E4/RF seguem abertos. D08 e arquitetura ficam em E6. [Relatório P01-R3](../reviews/PROTOTYPE_P01_R3_RESULT.md)
- Validação técnica com 23 testes de domínio, 21 de navegador e 28 verificações axe sem violações automatizadas. Capturas em 1440, 1024, 390 e 320 px. HTML gerado das mesmas fontes e testado com rede desativada, incluindo confirmação, troca e recarga. O Chromium Cloud bloqueou `file://`. A abertura da R3 em aparelhos físicos segue pendente. A R3 usa seu próprio armazenamento experimental. [Log e checksum](../reviews/evidence/p01-r3/verificacoes.log) · [HTML autônomo](../prototype/offline/nine-shows-p01-r3.html)

## Próxima ação concreta

ChatGPT revisa o diff, a trilha de cliente e as evidências S86/S87. Na homologação, o operador baixa o HTML atualizado, refaz o cadastro com e sem cliente e troca o cliente de um Show confirmado por sinal e outro por contrato. Conferir o caso de pacote, o contato e a abertura no desktop e no celular. Registrar o aceite humano ou os ajustes apontados na documentação do ciclo antes de iniciar P02. [Retomada](RESUME.md)

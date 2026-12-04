# CURRENT STATE | Nine Shows 2.0 · P02-R1

E5 experimental. A reprovação humana da P02 original segue como pendência até nova avaliação e aceite. A direção de simplificação e a execução da R1 foram autorizadas. E4 permanece aberto.

## Estado verificável

- Repositório privado `raphagui/nine-shows-v2`. Branch da entrega `prototype/e5-p02-production-handoff-r1`. A fundação vigente foi lida em `58b133d30ae2d68344cde5ddf379c28d5b3e3114`. A [missão autorizada](https://github.com/raphagui/nine-shows-v2/blob/58b133d30ae2d68344cde5ddf379c28d5b3e3114/reviews/PROTOTYPE_P02_R1_MISSION.md) e a [D06.5 atualizada](https://github.com/raphagui/nine-shows-v2/blob/58b133d30ae2d68344cde5ddf379c28d5b3e3114/docs/DECISIONS-D06.md) prevalecem nos pontos alterados.
- Base de código P02 `1da0f32396ceb96db2ec597b8cbc760d6b6fddb6`. Referência de Comercial, Agenda e direção C em P01-R4.3 `02bfc30b484f8387bf360bc5c7eaa0a9f5a9a2a2`. Código e HTML da R1 em `9c74524a4135d9f43ae1d7b4db66aeefe277129f`. O HEAD da branch reúne o relatório, as evidências e este checkpoint.
- A Produção passou a lançar custos buscando pelo nome, com cadastro reutilizável de pessoa e Pix em pop-up. O Financeiro tem resumo e lista de pagamentos, corrige anotações, registra pagamentos ocorridos e complementa a prestação sem redigitação. A1–A8, verificação e limitações estão no [resultado da R1](../reviews/PROTOTYPE_P02_R1_RESULT.md).
- Node.js 24.22.3, 42/42 domínio, 53/53 navegador, 84 auditorias axe sem violações e 45 PNGs. O HTML foi reproduzido byte a byte e validado com rede desativada em memória porque o Chromium Cloud bloqueou file://. Teste em aparelho físico é pendência da homologação.
- A R1 importa P01/P02 quando a origem dá acesso ao estado local, preserva a chave fonte e permite atribuir Shows sem responsável. Divisão entre Shows foi retirada das operações. Registros experimentais anteriores com custo comum, recursos, pagamentos e prestação estão preservados para consulta autorizada.
- [HTML autônomo](../prototype/offline/nine-shows-p02-r1.html) · [roteiro por papel e reset](../prototype/README.md) · [evidências e logs](../reviews/evidence/p02-r1/). A [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1) segue aberta. Publicação restrita à branch R1.

## Próxima ação

1. Fazer revisão independente do diff P02 → R1, conferindo A1–A8, privacidade, correções de pagamento, estado legado e reproduzibilidade do HTML.
2. Operador, Produção e Financeiro avaliam o HTML local em desktop e celular. Executar cadastro/contexto de Pix, prestação, complemento, parcial, correção Lia/Rui e registro de pagamento já ocorrido. Registrar o aceite humano separadamente da execução técnica.
3. RF-04 aguarda validação de déficit/zero, excedente, Pix e alçadas de dados de destino. Segurança real, migração, quitação, P03/E6 e integração inaugural seguem em seus portões próprios.

# P02-R3 · Resultado técnico B10 e B11

O operador adiou a homologação humana da R2 e autorizou esta correção experimental. A base de código é a R2 `5a6fa61b1fdb6220a7d1b1a6f8869bddcb7c3267`. A missão foi publicada na fundação `1f9d2655e14532a5b5b94f50071fa047b4899626`, após `613e8fc4fd473461bd5ad7cb3f0f74271f93dd69`. A execução segue D01, D03, D05.2–5 e D06.5. [Missão](https://github.com/raphagui/nine-shows-v2/blob/1f9d2655e14532a5b5b94f50071fa047b4899626/reviews/PROTOTYPE_P02_R3_MISSION.md) · [Revisão R2](https://github.com/raphagui/nine-shows-v2/blob/1f9d2655e14532a5b5b94f50071fa047b4899626/reviews/PROTOTYPE_P02_R2_REVIEW.md)

## B10 · Autonomia ADMIN

Na R2, as guardas de equipe, custo, cadastro e destino em Produção exigiam vínculo com Produção interna e prestação em aberto para todos, inclusive ADMIN. O ensaio no navegador reproduziu o bloqueio sem produtor e após entrega. A inclusão financeira funcionou no cenário reproduzido de Show confirmado e entregue, com persistência, autoria ADMIN e entrega intacta. A causa do relato humano sobre o Financeiro segue indeterminada.

| Estado ou ação | Regra aplicada na R3 |
| --- | --- |
| Comercial | ADMIN conserva a edição de acordo de outro vendedor. O ensaio confirma autoria ADMIN, vendedor original e a confirmação prévia. D01 continua exigindo evidência comercial válida. |
| Produção confirmada ou histórica | ADMIN registra ou corrige equipe e despesas sem atribuição, com outro produtor ou após a prestação. A mesma guarda governa ficha, mutação, busca, cadastro, edição de destino e reaproveitamento. |
| Produção externa ou não aplicável | Registrar um item exige afirmar no formulário a responsabilidade da Nine por aquele custo. O histórico guarda a indicação. O cadastro individual comporta equipe e despesa eventual. A atribuição externa permanece e a prestação interna e a cópia em lote ficam indisponíveis. |
| Entrega | A transição tem guarda própria. ADMIN e o produtor responsável podem concluir uma prestação aplicável de Produção interna. Entrega repetida conserva a primeira versão e seu autor. Após a entrega, o complemento e a correção ficam registrados no histórico administrativo. |
| Financeiro | ADMIN pode cadastrar, incluir, revisar custos e anotar pagamentos ou entradas em ficha elegível, inclusive antes da entrega. Em caso de pagamento prévio, continuam valendo a preservação do destinatário histórico e a guarda de retirada. Correções mantêm a versão e o autor. |
| Fora de edição | Negociação sem confirmação fica em contexto comercial e consulta administrativa de Produção. Show cancelado com evidência conserva consulta financeira. Um fato novo associado a cancelamento depende de tratamento fora deste protótipo. Gestor mantém supervisão e atribuição. Artista, Vendedor e produtor alheio seguem sem edição de custos ou acesso ao destino Pix. O produtor responsável fica sem edição após a entrega. |

A confirmação contextual de custo da Nine resolve a atribuição daquele item. A definição de titularidade de pagamentos e recebimentos em gestão financeira externa continua dependendo de D03 e RF-04. O protótipo representa uma organização sintética com perfis locais.

## B11 · Conferência de sinal compartilhada

Na R2, Comercial lia `evidence.check` enquanto Financeiro usava o vínculo do recebimento e `receiptReviews`. A reprodução exibe um sinal aguardando no Comercial e confirmado no Financeiro para o mesmo acordo. A R3 usa a mesma projeção nos módulos. Comercial e Produção recebem a informação pertinente ao seu contexto. A ação financeira fica na ficha autorizada de Financeiro ou ADMIN, e o controle legado de simulação saiu do Comercial.

A projeção dá prioridade a um único recebimento ativo e válido vinculado pelo ID do sinal. Na ausência de vínculo ativo, lê a última revisão financeira e, na ausência dela, o estado legado do comunicado. Uma revisão `confirmed` desacompanhada de entrada ativa volta a pendência. Mais de um vínculo ativo ou um vínculo inválido fica identificado para conferência localizada, preservando as entradas e vedando confirmação adicional do mesmo sinal. O operador pode reaproveitar um depósito identificado com valor ou data distintos do informado. Correção preserva o ID, os valores e a data anterior. Desfazer uma anotação errada preserva o histórico e retorna o sinal à conferência. A evidência e o `confirmedWith` do Show permanecem íntegros.

Em pacote, o sinal mantém seu escopo e o total de entradas fica no acordo. O teste abre os dois Shows confirmados e confere o total único. O Show fora do escopo de confirmação permanece no estado comercial original. A importação usa chave R3 isolada, prefere R2 e preserva os estados de conferência, legados e revisões, destinos, anexos, prestação e IDs que já existem. Reabertura, migração repetível, reset explícito e gravação desatualizada foram verificados.

## Evidência focal e direção C

| Cenário | Comparação |
| --- | --- |
| ADMIN sem produtor, 1440 e 320 px | [R2](evidence/p02-r3/r2-admin-sem-responsavel-1440.png) · [R3](evidence/p02-r3/r3-admin-sem-responsavel-1440.png) · [R3 320](evidence/p02-r3/r3-admin-sem-responsavel-320.png) |
| ADMIN após entrega, 1024 e 390 px | [Bloqueio na R2](evidence/p02-r3/r2-admin-entregue-1024.png) · [Complemento R3](evidence/p02-r3/r3-admin-complemento-producao-1024.png) · [Entrega original](evidence/p02-r3/r3-admin-entrega-original-390.png) · [Autoria](evidence/p02-r3/r3-autoria-admin-390.png) |
| Financeiro ADMIN e custo externo | [Inclusão R2](evidence/p02-r3/r2-admin-financeiro-1024.png) · [Mesa R3](evidence/p02-r3/r3-admin-financeiro-1024.png) · [Menu/Pix R3](evidence/p02-r3/r3-mesa-menu-390.png) · [Custo pontual R3](evidence/p02-r3/r3-admin-custo-pontual-390.png) |
| Mesmo sinal após conferência | [Comercial R2](evidence/p02-r3/r2-sinal-comercial-1440.png) · [Financeiro R2](evidence/p02-r3/r2-sinal-financeiro-1440.png) · [Comercial R3](evidence/p02-r3/r3-sinal-comercial-1440.png) · [Financeiro R3](evidence/p02-r3/r3-sinal-financeiro-1440.png) · [Pacote R3](evidence/p02-r3/r3-pacote-sinal-parcial-390.png) |
| Controles da direção C | [Agenda R2](evidence/p02-r3/r2-agenda-1440.png) · [Agenda R3](evidence/p02-r3/r3-agenda-1440.png) · [Comercial R2](evidence/p02-r3/r2-comercial-lista-390.png) · [Comercial R3](evidence/p02-r3/r3-comercial-lista-390.png) |

Os quatro pares de controle de Agenda e lista Comercial em 1440 e 390 px são idênticos pixel a pixel na rodada registrada. O ajuste comercial troca o texto e retira o antigo botão na seção de evidência. O histórico de conferência aparece no Financeiro quando há mais de um evento. Na Produção, ADMIN usa os formulários existentes e recebe contexto sobre a prestação. A mesa preserva a ação de um clique, o Pix copiável, os menus e as parcelas da R2.

## Verificações e limites

O cenário de regressão de Festival Aurora confere seis custos somando R$ 1.045,88, saldos quitados e prestação preservada. O mesmo acordo recebe R$ 2.000 de sinal, R$ 3.000 de complemento e R$ 7.500 da segunda parcela. Vendedor, Financeiro e ADMIN preservam o mesmo Show e a evidência comercial. Exercícios de A1 cobrem rascunho, quota e aba desatualizada.

- Node.js 24.22.3 LTS, npm 11.19.1, Chromium 156.0.8078.79 e axe-core 4.11.1. A baseline R2 passou nos 45 testes de domínio e 96 auditorias axe. No navegador, 55 de 56 cenários passaram juntos. A falha intermitente do calendário S94 em 390 px passou na repetição isolada da própria R2.
- Na R3, 48 testes de domínio, 60 testes de navegador e 104 auditorias axe concluídos sem falhas reportadas. O ensaio S94 passou a aguardar a remoção do diálogo antes de digitar a próxima data, com as mesmas assertivas. Os testes de sinal mantêm os checks de evidência pendente, ausência de entrada antes da conferência e confirmação comercial preservada, e exercitam a nova ação no Financeiro. A análise axe teve itens inconclusivos de contraste/ARIA já presentes no roteiro-base. Os dois estados novos foram verificados em cada uma das quatro larguras, sem violações reportadas. Foram geradas 58 capturas. [Log de verificação](evidence/p02-r3/verificacoes.log)
- O HTML de 400.807 bytes foi reproduzido byte a byte. SHA-256 `6c33096c08b94ac8534377153373dfc172d573ded3cce77d0086caeba76bdfc8`. A política do Chromium Cloud bloqueou `file://`. Os mesmos bytes foram carregados em memória com a rede desativada e usados para verificar navegação e persistência após recarga. O suporte a `file://`, o clipboard e o toque em aparelho físico continuam no roteiro de homologação.

A próxima etapa é a revisão independente de suficiência B10/B11. A homologação humana R2/R3 foi adiada pelo operador. Integração bancária, gestão completa de permissões, regras econômicas e P03 pertencem a portões próprios. RF-04 permanece em aberto.

[HTML autônomo](../prototype/offline/nine-shows-p02-r3.html) · [Roteiro consolidado](../prototype/README.md) · [Capturas e log](evidence/p02-r3/) · [Checkpoint](../docs/CURRENT_STATE.md)

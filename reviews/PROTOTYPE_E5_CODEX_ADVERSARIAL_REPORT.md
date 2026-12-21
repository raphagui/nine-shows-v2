# Nine Shows 2.0 — Revisão adversarial independente da consolidação E5

**Parecer técnico — recomendo correção focal antes de promover esta consolidação a baseline funcional.**

Reproduzi independentemente **RP01–RP05**, confirmei problemas adicionais previstos na triagem RP06 e encontrei outras falhas de autorização, integridade financeira, rastreabilidade e autonomia operacional.

Os problemas mais graves permitem consultar valores de outras operações, atribuir pagamentos ao beneficiário errado e apresentar como definitivo um resultado financeiro ainda em revisão.

A direção visual e a organização funcional da E5 podem ser preservadas. As correções necessárias concentram-se principalmente na projeção dos dados, nas permissões e na integração entre os módulos.

## 1. Escopo e integridade da revisão

| Referência           | Verificação                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Repositório          | `raphagui/nine-shows-v2`                                                                                                              |
| Branch funcional     | `prototype/e5-consolidation-reports`                                                                                                  |
| HEAD funcional       | [`6e1c04c268901919ec4568b4cf0abde3efc71c95`](https://github.com/raphagui/nine-shows-v2/tree/6e1c04c268901919ec4568b4cf0abde3efc71c95) |
| Fundação documental  | [`25cddf65e2169227b4e6e81d832e544e7ff674a5`](https://github.com/raphagui/nine-shows-v2/tree/25cddf65e2169227b4e6e81d832e544e7ff674a5) |
| Ancestral funcional  | `aec6c16f2f643d6442a28bfcb9507698921dffd3`                                                                                            |
| Diff da consolidação | 4 commits, 51 arquivos                                                                                                                |
| `main`               | `9b99f04eb30b12ae07ab43750d5ba652643a6a49`, preservada                                                                                |

Conferi os SHAs no remoto antes e depois da investigação.

Consultei as instruções do projeto, checkpoints, índices, decisões pertinentes, cenários, missão de consolidação, referência UX-04 R3 e os quatro documentos centrais da revisão.

- [Revisão independente anterior](https://github.com/raphagui/nine-shows-v2/blob/25cddf65e2169227b4e6e81d832e544e7ff674a5/reviews/PROTOTYPE_E5_CONSOLIDATION_REVIEW.md)
- [Relatório do executor](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/reviews/PROTOTYPE_E5_CONSOLIDATION_REPORT.md)
- [Matriz de cobertura](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/reviews/E5_COVERAGE_MATRIX.md)
- [Catálogo de indicadores](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/reviews/UX04_METRIC_CATALOG.md)

Executei os testes em materiais extraídos dos commits fixados, em diretório isolado, com dados sintéticos. Os ensaios adversariais utilizaram comandos do domínio e, quando necessário, datas determinísticas de ensaio.

**Nenhuma alteração funcional, commit, push, PR, merge, deploy ou intervenção na versão 1.x foi realizada.**

---

## 2. Resultado da reprodução dos achados anteriores

| ID   | Resultado independente                                                         | Prioridade   |
| ---- | ------------------------------------------------------------------------------ | ------------ |
| RP01 | Confirmado, com exposição adicional no CSV do artista e erro após cancelamento | Crítica      |
| RP02 | Confirmado, inclusive invertendo a ordem dos Shows e usando atribuição manual  | Crítica      |
| RP03 | Confirmado para Fee e comissão, com extensões em taxas e mudança de gestão     | Alta         |
| RP04 | Confirmado, também em operações internas sem base econômica                    | Alta         |
| RP05 | Confirmado no ranking e na síntese de remuneração própria                      | Média        |
| RP06 | Parcialmente confirmado por diversos casos concretos                           | Crítica/alta |

Adoto prioridade crítica para exposição indevida de informações ou atribuição financeira pessoal incorreta. A prioridade alta identifica erros capazes de comprometer prestação de contas, acompanhamento financeiro ou decisões operacionais.

---

# 3. Achados críticos

## E5-ADV01 — Financeiro externo recebe informações de outras equipes

**Relacionado a RP02/RP06, D03, D07.1, D07.6, R11 e R13.**

Preparei uma venda conjunta com três equipes.

| Apresentação               | Valor         |
| -------------------------- | ------------- |
| DJ Aimi — Nine             | R$ 5.000      |
| DJ Alexia — equipe externa | R$ 10.000     |
| DJ Keevin — equipe C       | R$ 15.000     |
| **Total**                  | **R$ 30.000** |

Registrei um depósito integral na Nine e um repasse de R$ 15.000 exclusivamente para a equipe C.

Na sessão do Financeiro da equipe Alexia, obtive os seguintes resultados.

| Indicador                 | Resultado observado |
| ------------------------- | ------------------- |
| Venda própria             | R$ 10.000           |
| Recebido dos contratantes | R$ 30.000           |
| Previsão negociada        | R$ 30.000           |
| Repasse Nine → equipe C   | R$ 15.000           |

Confirmei o resultado no Chromium, no modal de origem e no CSV efetivamente baixado.

O arquivo exportado identificou o repasse de R$ 15.000 entre Nine e equipe C como contribuição associada ao Show de Alexia.

Existe também uma inconsistência entre funções. Com as funções Gestor e Financeiro acumuladas, a mesma pessoa recebeu uma projeção mais restrita. Ao permanecer somente como Financeiro, passou a consultar informações adicionais.

**Impacto:** exposição de movimentações entre outras equipes e possibilidade de prestação de contas incorreta.

**Localização:** [reports.mjs, linhas 882–1064](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/prototype/src/reports.mjs#L882-L1064), `buildReportProjection`, especialmente as condições que restringem apenas `viewMode === 'team'`.

**Recomendação:** autorizar individualmente cada depósito, parcela, repasse, obrigação e contribuição antes da agregação, considerando a equipe do contexto e o vínculo efetivo do movimento.

---

## E5-ADV02 — Escopo vazio do Financeiro Nine continua revelando Shows

Criei um pacote de R$ 15.000 com Aimi e Jhow e ajustei as permissões do Financeiro Nine utilizando `updatePersonAccess`.

| Escopo concedido                           | Shows retornados |
| ------------------------------------------ | ---------------- |
| Somente Jhow                               | Aimi e Jhow      |
| Nenhum artista                             | Aimi e Jhow      |
| Vendedor sem artistas, como controle       | Nenhum           |
| Gestor externo sem artistas, como controle | Nenhum           |

O caso de escopo vazio do Financeiro foi confirmado também na interface e no download de CSV.

O problema contradiz a própria tela de gerenciamento de acesso, que informa que nenhum artista selecionado significa escopo vazio.

Em outro ensaio, um gestor externo autorizado somente para Alexia recebeu um depósito integral de R$ 20.000 pertencente a Alexia e Jhow, embora a lista de artistas exibisse corretamente apenas Alexia.

**Impacto:** o ADMIN pode acreditar que restringiu um usuário e continuar permitindo acesso financeiro abrangente.

**Localização:**

- [teams.mjs, linhas 544–572](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/prototype/src/teams.mjs#L544-L572), `canSeeShow`.
- `teams.mjs:689–704`, `canOpenShowFinance`.
- `reports.mjs:306–348`, `isShowAuthorizedForMode`.
- `ux03b-views.mjs:1823–1841`, instruções de escopo.

**Recomendação:** aplicar a interseção entre função, organização, artista autorizado e responsabilidade histórica nas consultas. Preservar a autorização transversal já aceita para ADMIN Nine.

---

## E5-ADV03 — Comissão de terceiro aparece como comissão própria do vendedor

**RP06 confirmado — PF-C02 e M26.**

Utilizei o caso técnico existente `p03-palco`.

- Vendedora responsável pela venda: Ana Torres.
- Credora registrada da comissão: Bia Passo.
- Comissão paga por `payAgreed`: R$ 700.

O fato financeiro preservou corretamente `personId = bia` e a destinatária Bia Passo.

Entretanto, o relatório da vendedora Ana exibiu:

> Minhas comissões pagas — Ana Torres — R$ 700,00

A composição exportável também atribuiu o pagamento a Ana.

Após alinhar legitimamente o credor para Ana em outro ensaio independente, o pagamento passou a pertencer de fato à vendedora, como esperado.

**Impacto:** uma pessoa pode consultar remuneração alheia e interpretar como recebida uma comissão que foi paga a outra pessoa.

**Localização:** `reports.mjs:290–304` e [700–754](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/prototype/src/reports.mjs#L700-L754), `canonicalPersonId`, `personDisplayName` e `sellerOwnsComm`.

O motor considera suficiente que o usuário seja dono comercial do acordo. Também utiliza `recipient`, frequentemente um nome textual, onde deveria utilizar uma identidade canônica.

**Recomendação:** separar autoria comercial, credor vigente e destinatário efetivo. Verificar a titularidade de cada obrigação e pagamento pelos respectivos identificadores.

---

## E5-ADV04 — Pacote global atribuído integralmente a cada artista

**RP01 confirmado.**

Venda global de R$ 30.000, com Aimi e Jhow, sem preço individual.

| Consulta                       | Resultado                          |
| ------------------------------ | ---------------------------------- |
| ADMIN — todas as apresentações | R$ 30.000                          |
| ADMIN — somente Aimi           | R$ 30.000                          |
| ADMIN — somente Jhow           | R$ 30.000                          |
| Login pessoal de Aimi          | R$ 30.000                          |
| Distribuição por artista       | Aimi recebe os R$ 30.000 integrais |

O CSV baixado na visão pessoal da artista em viewport de 390 px apresentou o valor global como contribuição completa de Aimi.

A média de cachê e o ticket bruto permanecem corretamente como **Sem base** nesse cenário. O defeito está no volume e nas respectivas projeções.

**Extensão descoberta durante a revisão**

Após cancelar somente Aimi, o relatório passou a apresentar simultaneamente R$ 30.000 vigentes e R$ 30.000 cancelados. Após cancelar também Jhow, os indicadores de volume original e cancelamento caíram para zero.

O valor comercial original deixou de ser representado.

**Localização:** `reports.mjs:892–916`, `1412–1443`, `1471–1478` e `2420–2472`.

**Recomendação:** manter o valor global na granularidade do acordo. Nos subconjuntos sem atribuição econômica legítima, indicar cobertura insuficiente. Preservar o histórico do acordo independentemente da existência de apresentações ainda ativas.

Não exigir rateio prévio para realizar a venda.

---

# 4. Achados de prioridade alta

## E5-ADV05 — Recebimentos dependem da ordem das apresentações

**RP02 confirmado e ampliado.**

Pacote individualizado de R$ 5.000 para Aimi e R$ 10.000 para Alexia, integralmente recebido pela Nine.

As atribuições canônicas continham exatamente R$ 5.000 e R$ 10.000.

| Ordem do pacote | Recebido no filtro full | Recebido no filtro externo |
| --------------- | ----------------------- | -------------------------- |
| Aimi → Alexia   | R$ 15.000               | R$ 0                       |
| Alexia → Aimi   | R$ 0                    | R$ 15.000                  |

Repeti com duas apresentações internas e com depósitos separados atribuídos manualmente. O erro persistiu.

No teste manual, o recebimento de outubro, atribuído inteiramente a Alexia, apareceu no filtro Aimi.

O saldo contratado sem previsão datada também repetiu os R$ 15.000 integrais em ambos os recortes.

**Causa:** `reports.mjs:933–1009` procura `attributions[].showId`, enquanto a estrutura efetiva utiliza `attributions[].values`. A associação acaba recaindo na primeira apresentação.

**Recomendação:** utilizar `receiptAssignments`, `accountReceipts` e `dealTeamPosition`. Separar o depósito por titular das contribuições econômicas individuais, sem duplicar dinheiro ou transformar trânsito em receita própria.

---

## E5-ADV06 — Cancelamento comercial elimina fatos financeiros dos indicadores

**RP03 confirmado.**

| Indicador                 | Antes     | Após cancelar |
| ------------------------- | --------- | ------------- |
| Venda vigente             | R$ 10.000 | R$ 0          |
| Venda original            | R$ 10.000 | R$ 10.000     |
| Recebimento real          | R$ 10.000 | R$ 10.000     |
| Fee efetivamente acertado | R$ 1.000  | **R$ 0**      |

O domínio continuou contendo o fato `own_fee_settlement` de R$ 1.000.

Também confirmei as seguintes variantes.

- Comissão paga de R$ 700 desaparece dos Relatórios após cancelamento.
- Fee pago de R$ 500 desaparece após mudança pontual de responsabilidade financeira para equipe externa, embora o fato permaneça registrado.
- Taxa confirmada de R$ 1.000, posteriormente reduzida para R$ 800, preserva o recebimento, mas perde o indicador de excedente de R$ 200 após cancelamento.
- Taxa informada de R$ 50 e marcada como não localizada desaparece dos indicadores de conferência após cancelamento, embora `teamFeeSummary` continue registrando a pendência.

**Controle positivo:** a isenção posterior de uma taxa já confirmada preservou o recebimento de R$ 1.000 na amostra. Esta suspeita específica de RP06 não se confirmou como perda do pagamento.

**Localização:** `reports.mjs:599–754`, `team-fees.mjs:265–390` e `artist-profile.mjs:169–241`.

**Recomendação:** consultar fatos efetivos independentemente da situação comercial vigente e da responsabilidade atual. Derivar obrigações abertas, excedentes e divergências separadamente.

---

## E5-ADV07 — Resultado fechado muda durante revisão sem novo fechamento

Este é um dos achados adicionais mais relevantes.

Realizei um fechamento financeiro legítimo, abri revisão e alterei os direitos mediante novo acordo explícito.

| Estado                         | Snapshot v1 | Relatório de carreira fechada | Carreira provisória |
| ------------------------------ | ----------- | ----------------------------- | ------------------- |
| Fechamento original            | R$ 5.300    | R$ 5.300                      | R$ 0                |
| Revisão aberta                 | R$ 5.300    | R$ 5.300                      | R$ 0                |
| Novos direitos durante revisão | R$ 5.300    | **R$ 4.600**                  | R$ 0                |

No último estado, `isClosedForTeam` retornava `false`, havia pendências financeiras e nenhum fechamento v2 havia sido realizado.

Mesmo assim, o relatório exibiu R$ 4.600 como resultado fechado v1.

**Impacto:** divergência entre demonstrativo anteriormente emitido, prestação de contas e resultado apresentado ao usuário.

**Localização:**

- `reports.mjs:525–528` e `815–865`.
- `teams.mjs:753–768`, `isClosedForTeam`.
- `settlement.mjs:1526–1625`, `beginReview` e `closeAccount`.

**Causa:** o relatório detecta a existência de um fechamento anterior e combina essa informação com os direitos da posição corrente.

**Recomendação:** obter resultados definitivos diretamente do snapshot correspondente e identificar separadamente a revisão aberta e seus efeitos provisórios.

---

## E5-ADV08 — Prestação por beneficiário duplica pessoas e atribui despesas incorretamente

Confirmei dois problemas independentes.

### Identidade multipapel

Samyr recebeu, na mesma operação:

- R$ 250 como profissional de Produção.
- R$ 500 de comissão.

A prestação exibiu duas linhas chamadas Samyr e contabilizou dois beneficiários.

O resultado esperado seria uma identidade, com duas naturezas e total pago de R$ 750.

### Destinatário corrigido

Registrei uma despesa de R$ 500 para Bruno e um pagamento parcial de R$ 300. Depois, corrigi o registro para R$ 200 efetivamente pagos a outro fornecedor.

O domínio registrou a divergência de destinatário. O relatório manteve os R$ 200 como pagamento recebido por Bruno.

O modal ainda apresentou R$ 200 de total original e R$ 700 de subtotal sem qualquer filtro adicional, somando pagamento e obrigação.

**Localização:** `reports.mjs:741–808`, `1698–1738`, `reports-views.mjs:1268–1288` e `production.mjs:643–693`.

**Recomendação:** identificar separadamente beneficiário contratual, destinatário efetivo, natureza, obrigação e pagamento. Consolidar identidades canônicas e manter subtotais pagos e devidos independentes.

---

## E5-ADV09 — Dados financeiros ausentes aparecem como zero confirmado

**RP04 confirmado e ampliado.**

No Show externo de Caio Nuvem, sem despesas ou carreira conhecidas, o motor retornou `status: ok` e R$ 0 para despesas e participações pagas.

O texto de cobertura parcial existe, mas não altera o estado do indicador.

Outros casos reproduzidos:

| Situação                                                                        | Resultado indevido                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Show confirmado sem preço conhecido                                             | Venda R$ 0, estado completo                                                                       |
| Bruto de R$ 10.000 sem composição econômica                                     | Fee devido e comissão previstos em zero                                                           |
| Recebimento externo de R$ 1.800 com duas equipes possíveis e titular indefinido | Total recebido R$ 1.800, titulares identificados R$ 0 e nenhuma origem desconhecida contabilizada |

**Localização:** `reports.mjs:955–978`, `1287–1355`, `1432–1443`, `1572–1585` e `2177–2228`.

**Recomendação:** calcular cobertura a partir da população que deveria contribuir para a métrica. Diferenciar explicitamente valor conhecido, parcial, desconhecido e não aplicável, propagando o estado às análises e exportações.

---

## E5-ADV10 — Produção e Financeiro externos recebem custos internos da Nine

Registrei uma despesa pontual de R$ 300 assumida pela Nine em um Show de gestão externa.

O gestor externo não recebeu a despesa na projeção. Ao alterar a função para Financeiro ou Produtor externo, o pagamento interno passou a integrar os relatórios dessas funções, com beneficiário e valor.

**Localização:** `reports.mjs:756–779` e `production.mjs:226–232`, `activeEntries`.

O filtro de equipe recebe `null` em determinados contextos externos, permitindo incluir lançamentos de todas as equipes.

**Recomendação:** aplicar a titularidade do lançamento e a autorização pertinente ao usuário antes de compor custos, pagamentos e beneficiários.

---

## E5-ADV11 — Autoria comercial externa está demonstrada por dados preparados

**Lacuna relevante de S38, S60, D03 e D07.1.**

O teste de S60 consegue distinguir vendas Nine de vendas externas acompanhadas porque adiciona diretamente ao acordo:

```
deal.externalSale = true;
deal.originTeamId = originTeamId;
```

Em ensaio independente, `addDeal` não preservou esses campos. Uma venda externa de R$ 10.000 registrada por vendedor Nine apareceu integralmente como venda Nine.

Não localizei uma jornada operacional equivalente que estabeleça essa distinção para um novo acordo.

**Localização:** `domain.mjs:816–861`, `tests/e5-reports.test.mjs:154–155`, `reports.mjs:456–466`.

**Impacto:** risco de inflar vendas institucionais e ranking ao cadastrar operações externas apenas para acompanhamento.

**Recomendação:** conectar a classificação comercial autorizada à fonte canônica já prevista nas decisões. Não transferir ao vendedor a responsabilidade por configurar gestão financeira.

---

## E5-ADV12 — Notificações podem ocultar parcelas realmente vencidas

Preparei duas parcelas de R$ 2.500.

- Primeira com vencimento em 30/11/2026.
- Segunda com vencimento em 10/02/2027.

Registrei um pagamento explicitamente vinculado à segunda parcela.

| Fonte                   | Resultado                                 |
| ----------------------- | ----------------------------------------- |
| `accountReceipts`       | Primeira parcela ainda devida em R$ 2.500 |
| `accountReceipts`       | Segunda parcela quitada                   |
| Central de notificações | Aviso da primeira parcela desapareceu     |

O aviso existia antes do pagamento.

**Impacto:** o Financeiro pode deixar de acompanhar uma cobrança vencida.

**Localização:** [ux03b-views.mjs:269–309](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/prototype/src/ux03b-views.mjs#L269-L309), `deriveNotifications`, e `receipts.mjs:49–120`.

**Recomendação:** derivar os avisos dos saldos individuais já calculados pelo Financeiro. A soma cumulativa de todos os recebimentos não representa corretamente pagamentos explicitamente vinculados.

---

# 5. Coerência entre indicadores, gráficos e exportações

## E5-ADV13 — Ranking e remuneração própria ignoram filtros

**RP05 confirmado.**

| Venda | Cidade    | Valor     |
| ----- | --------- | --------- |
| Ana   | São Paulo | R$ 10.000 |
| Bruno | Santos    | R$ 20.000 |

Com filtro Santos, o vendido foi corretamente reduzido para R$ 20.000. O ranking continuou apresentando Bruno e Ana.

Acrescentei um Fee acertado de R$ 1.000 exclusivamente à venda de São Paulo. No recorte Santos, o Fee do indicador ficou em zero e a síntese de remuneração própria continuou apresentando R$ 1.000.

Em outra reprodução, o ranking de um pacote global apresentou R$ 30.000 de volume, enquanto seu modal e CSV continham somente duas contribuições sem base.

**Prioridade média**, com elevação para alta quando utilizado para avaliação comercial ou prestação de contas.

**Localização:** `reports.mjs:1660–1684`, `1769–1811` e `reports-views.mjs:657–754`.

**Recomendação:** sincronizar os filtros pertinentes ou identificar claramente os indicadores institucionais que permanecem gerais. Preservar a privacidade do ranking compartilhado.

## E5-ADV14 — Série de previsão repete o futuro em todos os dias

Uma única parcela futura de R$ 2.500, prevista para fevereiro de 2027, produziu 30 pontos de R$ 2.500 no gráfico de setembro de 2026.

Confirmei o resultado no navegador. O CSV aberto a partir de um desses pontos estava identificado como setembro, mas continha a parcela de fevereiro.

O horizonte futuro independente é coerente com D07.2. O erro está em reapresentar o mesmo total para cada intervalo temporal.

Também confirmei que um cancelamento registrado em dezembro ficou fora do gráfico de todo o histórico quando a última data comercial e de apresentação era novembro.

**Prioridade alta.**

**Localização:** `reports.mjs:1596–1599`, `2019–2028`, `2380–2417` e `reports-views.mjs:309–432`.

**Recomendação:** construir o intervalo temporal a partir dos eventos da métrica selecionada. Não representar uma posição atual como série histórica reconstruída.

## E5-ADV15 — Modal e CSV utilizam cálculos e coberturas divergentes

Ensaio com três apresentações, totalizando R$ 18.000,02 em cachês.

| Componente                     | Resultado                                      |
| ------------------------------ | ---------------------------------------------- |
| Ticket médio no indicador      | R$ 6.000,01                                    |
| Subtotal do modal sem filtros  | R$ 6.000,00                                    |
| CSV filtrado somente para Jhow | Um registro, mas cobertura declarada de 3 em 3 |

A diferença de centavo ocorre porque o motor arredonda a divisão e o modal a trunca.

Também confirmei uma linha individual de R$ 10.000 cujo modal carregava R$ 18.000,02 como total original para apenas um registro.

**Prioridade média.**

**Localização:** `reports.mjs:1319–1340`, `2492–2538`, `reports-views.mjs:626–655` e `1346–1376`.

**Recomendação:** reutilizar o mesmo cálculo de métrica para indicador, agrupamento, linha, filtro local e CSV, recomputando numeradores, denominadores e cobertura.

---

# 6. Funcionalidades aceitas e autonomia operacional

## E5-ADV16 — Expiração automática de negociações não conectada à aplicação

**Prioridade média/alta — S27 e C27.**

A função `expirePastNegotiations` funciona corretamente quando chamada diretamente.

Entretanto, não encontrei sua execução no carregamento da aplicação ou nos fluxos operacionais. O código também não aparece no bundle final como função utilizada.

Preparei uma negociação não confirmada de 15/11/2026. Com a data de referência do laboratório em 02/12/2026, após carregar e recarregar o HTML:

- A negociação continuou em andamento.
- O Comercial permitiu revisar a confirmação.
- O relatório contabilizou uma negociação aberta.

Ao chamar diretamente `expirePastNegotiations`, a negociação passou corretamente para expirada.

**Localização:** `domain.mjs:1639–1659`, `app.mjs`, `tests/e5-consolidation-c.test.mjs`.

**Recomendação:** conectar a rotina à atualização determinística do estado experimental. A infraestrutura de agendamento definitivo pode permanecer em E6/E7.

## E5-ADV17 — Devolução real possui cobertura de leitura, sem jornada comprovada

**Prioridade alta para a confiabilidade da cobertura financeira.**

O teste de S62 insere diretamente `canceledAt` e `refunds` no Show.

A leitura do valor devolvido funciona com esses dados preparados. Não encontrei comando ou ação operacional correspondente para registrar uma devolução real.

A retirada de um recebimento anotado por engano continua sendo uma operação distinta.

**Localização:** `tests/e5-reports.test.mjs:309–312`, `reports.mjs:867–879`, `918–931` e `receipts.mjs:728–740`.

Recomendo registrar a cobertura como parcial até existir evidência da jornada legítima, respeitando D05 e sem decidir novas políticas de retenção, multa ou devolução.

---

# 7. Confiabilidade da matriz de cobertura

A [matriz global](https://github.com/raphagui/nine-shows-v2/blob/6e1c04c268901919ec4568b4cf0abde3efc71c95/reviews/E5_COVERAGE_MATRIX.md) é uma boa base de rastreabilidade documental.

A conferência estrutural independente encontrou:

| Verificação                            | Resultado                                   |
| -------------------------------------- | ------------------------------------------- |
| IDs S01–S102                           | 102 presentes                               |
| IDs C01–C59                            | 59 linhas presentes                         |
| C48                                    | Ausência documental registrada corretamente |
| IDs M01–M32                            | 32 presentes                                |
| Cenários classificados com risco baixo | 91                                          |
| Cenários classificados com risco médio | 9                                           |
| Cenários classificados com risco alto  | 2                                           |

As referências documentais dos cenários foram localizadas. A confiança nos respectivos estados de cobertura é desigual.

| Cenário | Problema de evidência                                                             |
| ------- | --------------------------------------------------------------------------------- |
| S27     | Função testada diretamente, sem integração automática comprovada                  |
| S37     | Matriz ainda contém a indicação anterior de ausência de UI para transferência     |
| S38     | Autoria externa não demonstrada pela criação normal do acordo                     |
| S60     | Venda acompanhada construída por alteração direta do estado                       |
| S62     | Cancelamento datado e devolução inseridos artificialmente                         |
| S63     | Pacote global testado com o mesmo artista, sem explorar segregação entre artistas |
| S64     | Parte dos desfechos é criada atribuindo diretamente a fase                        |
| S65     | Isolamento insuficientemente coberto para credor diferente do vendedor            |
| C22     | Problemas reproduzidos em cancelamento, revisão e gestão externa                  |
| R13     | Escopo vazio e valores compartilhados ainda apresentam exceções                   |
| UX4-Q02 | Cobertura parcial textual coexistindo com zero confirmado                         |

Encontrei também referências pontuais desatualizadas, como S98 indicando uma linha superior ao tamanho atual de `numeric-inputs.mjs`.

**Conclusão sobre a matriz:** a presença de todos os identificadores está comprovada. A classificação de risco baixo e o estado demonstrado precisam de revisão nos recortes acima.

Recomendo distinguir, por cenário, evidência de domínio, jornada de interface, dados preparados, teste negativo de autorização e validação humana.

---

# 8. Resultados técnicos favoráveis

A investigação também confirmou avanços relevantes que merecem ser preservados.

| Verificação independente                             | Resultado                                |
| ---------------------------------------------------- | ---------------------------------------- |
| Testes unitários oficiais                            | **196/196 aprovados**                    |
| Navegador, execução original                         | 136/151 aprovados                        |
| Casos bloqueados pela política `file://` do Chromium | 15                                       |
| Reexecução dos 15 casos com HTML em memória          | **15/15 aprovados**                      |
| Acessibilidade automatizada global                   | 108 estados, zero violações detectadas   |
| Evidência P03 isolada                                | 92 avaliações, zero violações detectadas |
| PDFs verificados com Poppler                         | 3/3 aprovados                            |
| Builds técnicos independentes                        | 2 idênticos ao publicado                 |
| Builds HO05 independentes                            | 2 idênticos ao publicado                 |
| Escala de 1.200 apresentações                        | Aprovada na suíte oficial                |
| Upgrade encadeado dos HTMLs históricos               | Aprovado                                 |

Ambiente utilizado: Node 24.22.3, Chromium 156, Playwright 1.58.2 e Linux.

Os hashes SHA-256 obtidos coincidiram integralmente com os publicados pelo executor.

```
Técnico
7b738d299b51c5451bce7a104a8ed128ed1819cadd30a078e896f64a20558f7d

HO05
ee7dcffa1be264e7b92bd66fc586c07d1a399daa61012dc3321be03c3d82521d
```

### Controles positivos específicos

- R14 preservou os vínculos nos cenários exercitados.
- R15 preservou a equipe histórica após transferência de gestão de artista.
- H14 distinguiu a taxa informada da necessidade de novo pagamento.
- A revogação completa do acesso externo interrompeu a consulta sem apagar os fatos.
- Desfazer um repasse incorretamente registrado restaurou o trânsito pendente.
- Desfazer um Fee inexistente e um recebimento incorreto atualizou os indicadores correspondentes.
- O ranking permaneceu privado por padrão.
- A separação entre cachê e bruto funcionou nas amostras com base conhecida.
- A jornada integrada, as larguras de 320/390/1024/1440 px e os testes de continuidade anteriores apresentaram resultados favoráveis nos casos cobertos.

A suíte de escala executou a projeção de 1.200 apresentações em aproximadamente 126 ms neste ambiente. É uma medição de laboratório, sem equivalência automática a desempenho de produção.

---

# 9. Parecer de UX e autonomia

A direção da UX-04 R3 permanece adequada. A seleção de indicador, atualização do gráfico, composição sob demanda e exportação são uma evolução útil.

Os principais riscos de experiência encontrados decorrem do significado apresentado ao operador.

- Uma pessoa precisa poder confiar que **Minhas comissões** contém somente os seus pagamentos.
- **Resultado fechado** precisa corresponder à versão efetivamente concluída.
- **Recebido** precisa informar claramente titularidade e recorte econômico.
- **Sem base** precisa ser distinguível de um zero financeiro confirmado.
- A ausência de um aviso deve corresponder à resolução da pendência.
- O operador não deveria precisar conhecer códigos como D07, regras internas de atribuição ou estruturas de dados para interpretar um indicador.

Recomendo manter os componentes atuais e corrigir essas situações dentro da experiência existente.

Não encontrei fundamento para reabrir as decisões aceitas sobre liberdade de pagamentos, confirmação comercial, autonomia posterior ao fechamento, ausência de classificação obrigatória ou ausência de rateio obrigatório na venda.

---

# 10. Ordem recomendada para a próxima missão corretiva

| Ordem | Correção                         | Critério mínimo de saída                                                                                  |
| ----- | -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1     | Autorizações e isolamento        | Nenhum valor de terceiros em projeções, totais, opções, gráficos, detalhes e CSV                          |
| 2     | Pacotes e titularidade           | Invariância à ordem dos Shows, atribuições manuais e automáticas corretas, depósitos únicos reconciliados |
| 3     | Integridade financeira histórica | Cancelamento, alteração de responsabilidade e revisão preservam fatos e snapshots                         |
| 4     | Comissões e beneficiários        | Credor e destinatário efetivo corretos, identidade única e separação de pagos/devidos                     |
| 5     | Cobertura e indicadores          | Estados desconhecido, parcial, zero e não aplicável consistentes                                          |
| 6     | Autonomia operacional            | S27 integrado, avisos de parcelas reconciliados e lacunas S38/S62 explicitadas                            |
| 7     | Gráficos, filtros e CSV          | Mesma contribuição e resultado em todos os componentes pertinentes                                        |
| 8     | Matriz e regressão               | Atualização das evidências e novos testes negativos reproduzindo os achados                               |

Todos os testes corretivos deveriam preservar como referência o HEAD examinado nesta revisão.

## 11. Limitações

- Não houve avaliação por vendedores, artistas, produtores, Financeiro ou gestores humanos.
- A revisão funcional foi ampla e adversarial, mas não constitui execução independente de todas as variantes possíveis dos 102 cenários e dos 32 indicadores.
- As verificações de autorização ocorreram sobre o modelo experimental offline. Segurança de servidor, autenticação real e isolamento de banco permanecem fora desta revisão.
- Os 15 testes impedidos pela política de arquivos locais foram repetidos com transporte alternativo em memória, sem modificar o HTML funcional. A abertura direta por `file://` nesses casos permanece sem verificação neste ambiente.
- As verificações de acessibilidade tiveram itens automatizados inconclusivos, apesar de nenhuma violação detectada.
- Formatos definitivos de relatórios, integrações, migração, infraestrutura e demais entregas de E6/E7/E8 não foram classificados automaticamente como falhas da E5.
- O parecer foi entregue integralmente nesta conversa, pois o ambiente não permitiu criar o diretório externo destinado aos arquivos de saída.

---

## Parecer final

**A consolidação apresenta progresso técnico substancial, especialmente em integração, continuidade funcional, organização visual e regressão automatizada.**

Entretanto, a investigação demonstrou que os resultados positivos das suítes atuais coexistem com falhas materiais de segregação e integridade financeira.

Minha recomendação é preservar o trabalho realizado e autorizar posteriormente uma missão corretiva focal, com prioridade absoluta para permissões, titularidade, destinatários, cancelamentos e versões de fechamento.

**Não recomendo promover o HEAD `6e1c04c` como baseline consolidado neste momento.**

A homologação humana permanece pendente. A E5 permanece aberta.

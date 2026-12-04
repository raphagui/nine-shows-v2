# Nine Shows 2.0 · resultado da P02-R1

A P02 original teve a experiência de Produção e Financeiro reprovada pelo operador. Este laboratório executa a simplificação aceita e segue para revisão independente e nova avaliação humana.

| Referência | Revisão |
|---|---|
| Fundação vigente | [58b133d](https://github.com/raphagui/nine-shows-v2/tree/58b133d30ae2d68344cde5ddf379c28d5b3e3114) |
| Escopo autorizado | [Missão R1](https://github.com/raphagui/nine-shows-v2/blob/58b133d30ae2d68344cde5ddf379c28d5b3e3114/reviews/PROTOTYPE_P02_R1_MISSION.md) · [D06.5](https://github.com/raphagui/nine-shows-v2/blob/58b133d30ae2d68344cde5ddf379c28d5b3e3114/docs/DECISIONS-D06.md) |
| Base de código | [P02 1da0f32](https://github.com/raphagui/nine-shows-v2/commit/1da0f32396ceb96db2ec597b8cbc760d6b6fddb6) |
| Referência visual e regressões | [P01-R4.3 02bfc30](https://github.com/raphagui/nine-shows-v2/commit/02bfc30b484f8387bf360bc5c7eaa0a9f5a9a2a2) |
| Código e HTML da R1 | [9c74524](https://github.com/raphagui/nine-shows-v2/commit/9c74524a4135d9f43ae1d7b4db66aeefe277129f) |
| Sincronização de regressões | [c7a36f1](https://github.com/raphagui/nine-shows-v2/commit/c7a36f1f071c58522d92696238b46b5eeba7b2a8) |
| Checkpoint da entrega | [HEAD R1](https://github.com/raphagui/nine-shows-v2/commits/prototype/e5-p02-production-handoff-r1) |
| Diff contra a base | [P02 → P02-R1](https://github.com/raphagui/nine-shows-v2/compare/1da0f32396ceb96db2ec597b8cbc760d6b6fddb6...prototype/e5-p02-production-handoff-r1) |

A fundação avançou de `8c98b25` para `58b133d` com seis arquivos documentais de aceite, missão e continuidade. A R1 referencia a autoridade vigente no GitHub. A branch alvo foi criada localmente após confirmar sua ausência no remoto e verificar a base. Na retomada, `main` era `9b99f04eb30b12ae07ab43750d5ba652643a6a49` e a PR #1 estava aberta.

## A1–A8

| Achado | Tratamento |
|---|---|
| A1 · estado em abas | Reproduzido na P02 em Chromium. A aba Comercial apagou um custo gravado pelo Financeiro. A R1 usa a mesma guarda para negociação, edição, evidências, conferência de sinal, rascunho contratual, cadastros, responsabilidade, custos, anexos, entrega, recebimentos, pagamentos e reset. A transição usa cópia de estado, checagem da versão antes de mutar e antes de gravar, e serialização por Web Locks quando a origem oferece esse recurso. Conflito explícito oferece carregar dados atuais e revisar os campos mantidos. Falha de gravação mantém a última versão persistida. |
| A2 · quem recebe | Equipe e despesas identificam a pessoa ou empresa pelo nome, com destinatário diferente disponível como exceção na equipe. Pix ou outro meio fica no cadastro. Custo e entrega aceitam dados pendentes e o Financeiro indica o ponto a conferir. |
| A3 · legado e estado vazio | Chave R1 isolada, leitura da P02/P01 quando a origem permite. IDs, comprovantes, pagamentos, destinatários, histórico e prestação são preservados. Gestor ou ADMIN pode atribuir Shows antigos sem responsável individualmente. Reset é explícito e a chave de origem é preservada. |
| A4 · cadastro contextual | Pesquisa por nome e seleção explícita, com pop-up do padrão Comercial. Novo cadastro separado de login, foco devolvido ao fechar, seleção imediata e reutilização em outro Show ou despesa. Homônimos seguem com IDs distintos. Edição do cadastro altera o destino atual e conserva o destino já registrado nos pagamentos. |
| A5 · Produção | Equipe e despesas em listas compactas e totais, ações de adicionar e entregar visíveis. Valores reaproveitados só por escolha explícita. Campos de situação financeira e seção de recursos foram retirados do fluxo corrente. |
| A6 · Financeiro | Resumo, itens a pagar, recebimentos e ações de pagamento. Financeiro e ADMIN acrescentam e corrigem custos, inclusive tardios, preservando a entrega. Pagamentos parciais e anteriores à entrega são permitidos. Histórico concentra correção de data/valor e anulação da anotação errada. |
| A7 · custo comum anterior | R1 retira a operação de alocação, inclusive do roteiro. A conciliação histórica aparece para o Financeiro somente quando há registros correspondentes. Custo, parcelas, pagamentos e trilha da P02 permanecem no Show de origem, com consulta no Show relacionado. O teste S47 passou a verificar essa preservação e a ausência de nova alocação. |
| A8 · densidade e identidade | Agenda e Comercial usam os componentes da P01. Produção é ficha de custos, Financeiro é mesa de pagamentos, com ações secundárias recolhidas por item e atalhos para contexto, recebimentos e prestação. Foi exercitada uma ficha com 15 profissionais e 20 despesas nas quatro larguras. |

## Jornadas verificadas

- S56/S57 e avaliação anterior do operador. R$ 1.050 de equipe mais R$ 150 de despesas. A jornada navegada de Palco Amanhecer repetiu 3 × R$ 150 mais R$ 44 e R$ 49,42, com entrega de R$ 543,42 e reaproveitamento de destinatário. Comprovante e Pix em branco são permitidos no registro e na entrega.
- S58/S59. Importação parcial da equipe preserva a origem e usa valor em branco por padrão. Passagem já paga de R$ 2.000, Uber de R$ 80 e técnico de R$ 300 formam R$ 2.380 de custo, com R$ 380 a pagar. O registro histórico de recurso disponibilizado fica fora do custo.
- S18/S35/S46/S53. Pagamento de R$ 200 de um item de R$ 500 deixa R$ 300. A prestação de R$ 2.000 é preservada ao acrescentar R$ 150. A alteração de Pix conserva o destino anotado no pagamento anterior. Após desfazer a anotação atribuída a Rui e registrar o pagamento de Lia, o custo é R$ 300, o pago é R$ 150 e o saldo de Rui volta a R$ 150.
- Um pagamento que nunca ocorreu sai da apuração corrente mediante confirmação e motivo. A versão anterior fica no histórico, sem criar movimento de caixa. Um pagamento real para destinatário diferente fica registrado como diferença, mantendo o saldo do destinatário esperado. Excedentes ficam visíveis para conferência.
- Negativas por rota, filtro e papel, legado sem atribuição, recuperação de rascunho e falha de quota foram exercitados no navegador. Os originais da P01 permanecem no conjunto de regressão. Os testes de interface aguardam a conclusão da gravação, preservando as assertivas de DOM, navegação e valores. O teste offline da P02 foi adaptado para verificar também o novo HTML.

## Verificações

- Node.js **24.22.3**, npm **11.19.1**, Chromium **156.0.8078.79** via Playwright. `npm ci` instalou as dependências do lockfile existente, com o cache em `/tmp`. O npm avisou sobre o script de instalação do esbuild. O build concluiu usando a dependência nativa disponível.
- Linha de base reexecutada no código imutável da P02, com 40/40 testes de domínio, 48/48 de navegador e 76 auditorias axe. O log da reprodução de A1 confirma que a edição de nome em uma aba do Comercial anterior à gravação do Financeiro apagava o custo.
- `npm run build:offline` reproduziu o [HTML autônomo](../prototype/offline/nine-shows-p02-r1.html) byte a byte. SHA-256 `20be4280bfeb46a503ce0ac16ed3651d3a4d51b92e58076833b068adcc88ca49`.
- Domínio **42/42**. Navegador **53/53**. A bateria inicial após a mudança de persistência leu alguns resultados antes do retorno da gravação. A espera foi aplicada também às duas vias de confirmação iniciadas no rascunho, preservando as assertivas.
- Acessibilidade **84 auditorias axe**, zero violações detectadas, seis casos inconclusivos de contraste. As medições complementares encontraram 6,28:1 no radar, 5,90:1 nos dados auxiliares, e 14,76:1 no título e 5,90:1 no texto auxiliar do popup móvel. Teclado, foco e toque foram exercitados em Chromium, em 1440×900, 1024×900, 390×844 e 320×740.
- **45 PNGs**. Em Agenda/Comercial, os quatro pares R4.3/R1 foram idênticos pixel a pixel. Três dos quatro pares P02/R1 ficaram idênticos. O par Agenda desktop com a P02 mostrou diferença localizada em uma região de 3×6 pixels na borda direita. A mesma captura R1 coincidiu integralmente com a R4.3. Também foram capturados popup, fichas densas, correção, pendências e histórico legado.
- Na tarefa automatizada de pagar R$ 200 de um lançamento de R$ 500, foram dois cliques de ação e dois campos preenchidos em cada protótipo. A amostra foi de 402 ms na P02 e 375 ms na R1, sem medição de desempenho humano. [Capturas e logs](evidence/p02-r1/)

## Limites e próximo portão

A simulação usa dados locais e papéis do navegador. Web Locks coordena as gravações da R1 na mesma origem quando disponível. Em outras origens, a guarda de versões é usada antes de mutar e antes de gravar. A arquitetura multiusuário e a política bancária seguem para E6. Pix é um dado reutilizável de recibo/pagamento, sem conexão bancária. A confirmação de destino, titularidade, excedentes e déficit continua em RF-04. O armazenamento dos anexos depende do navegador, com limite de 256 KB por arquivo.

A escolha para o erro Lia/Rui foi desfazer a anotação errada e registrar o fato no lançamento correto, com trilha explícita. A classificação intencional de uma transferência real para outro recebedor fica preservada como divergência. Documentos e comprovantes sintéticos anteriores permanecem com os registros históricos. Cadastros legados de destinatário em texto livre são preservados como recebidos. O laboratório permite escolher um cadastro reutilizável na edição de custo em aberto.

O Chromium Cloud bloqueou `file://`; a validação do arquivo usa os mesmos bytes servidos em memória e rede desativada. A abertura e a persistência em navegador físico, a ergonomia no aparelho e a homologação ficam com operador, Produção e Financeiro. A comparação automatizada de operação é uma amostra de roteiro, sem Excel anonimizado ou tempo humano. [Roteiro de avaliação](../prototype/README.md) · [checkpoint](../docs/CURRENT_STATE.md)

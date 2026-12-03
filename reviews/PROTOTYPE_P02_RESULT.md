# Nine Shows 2.0 · resultado da P02

03/12/2026. Execução experimental E5 autorizada pelo operador. A entrega segue para revisão independente e avaliação humana.

## Origem e escopo

| Referência | Revisão |
|---|---|
| Fundação consultada | [bff3db5](https://github.com/raphagui/nine-shows-v2/tree/bff3db563cf6750007e5ef11d5990ea6c7080018) |
| Base de código P01-R4.3 | [02bfc30](https://github.com/raphagui/nine-shows-v2/tree/02bfc30b484f8387bf360bc5c7eaa0a9f5a9a2a2) |
| Código, testes e build | [bdfadbd](https://github.com/raphagui/nine-shows-v2/commit/bdfadbda97ff1ac2761c5e135b5dd6c59feca134) |
| Entrega, evidências e checkpoint | [HEAD da branch P02](https://github.com/raphagui/nine-shows-v2/commits/prototype/e5-p02-production-handoff) |
| Diff contra a base | [P01-R4.3 → P02](https://github.com/raphagui/nine-shows-v2/compare/02bfc30b484f8387bf360bc5c7eaa0a9f5a9a2a2...prototype/e5-p02-production-handoff) |

Na retomada, `main` apontava para `9b99f04eb30b12ae07ab43750d5ba652643a6a49` e a [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1) estava aberta. A branch autorizada ainda não existia e foi criada a partir do SHA exato da R4.3. Desde a referência anterior à autorização, `683a29f`, a fundação acrescentou missão, aceite, referências e continuidade visual. Foram incorporados somente AGENTS, RESUME, missão e proposta como referências documentais, em commits próprios. Todos os HTMLs históricos e o lockfile são idênticos à base.

## Jornada entregue

| Critério | Evidência técnica |
|---|---|
| Comercial e Agenda → Produção, S67/S70/S96 | Sinal ou contrato confirmam o Show no mesmo ID. Sinal em conferência ou não localizado não altera o compromisso nem registra caixa. Data, hora efetiva D+1, local e autoria ficam no contexto operacional. O histórico operacional usa os dados pertinentes da mudança e preserva o histórico Comercial. |
| Equipe, despesas e comprovantes, S56/S57 | R$ 1.050 de equipe e R$ 150 de despesas, total de R$ 1.200. Uber com recibo fictício e efeitos sem anexo. O ressarcimento indica destinatário real e usa o mesmo lançamento de custo. |
| Reaproveitamento, S58 | Seleção parcial de pessoas de Show anterior do mesmo artista no escopo autorizado. Valores em branco por padrão, opção explícita para sugerir valores, zero preservado, manutenção do registro anterior. |
| Recursos da Nine, S59 | R$ 2.380 em custos, R$ 380 de saldo externo conhecido no cenário. O registro de R$ 100 disponibilizados é separado do custo. O recurso listado abre uma pendência contextual de conferência, sem atribuição ou ajuste automático. |
| Entrega, parcial e correções, S35/S53/S18/S46 | Prestação de R$ 2.000 preservada, custo tardio de R$ 150 registrado uma vez e total corrente de R$ 2.150. Desembolso de R$ 200 de um custo de R$ 500 deixa R$ 300. Há correção auditada de valor/data registrados e retirada de custo lançado por engano sem operação de caixa. A alteração no cadastro do profissional preserva o destino do desembolso anterior. |
| Custo compartilhado, S47 | Um registro de R$ 100 e dois Shows vinculados. R$ 60/R$ 40 por informação explícita, com rejeição de excesso em centavos. Valor parcial ou desconhecido mantém a alocação pendente e deixa a prestação seguir. |
| Acesso, S32/S33/S67/S70/S72 | Produtor vinculado, produtor sem vínculo, vendedor, artista, Financeiro, Gestor, ADMIN e papel acumulado com negativas por navegação direta e filtros. Artista pode consultar sua equipe e estado de Produção e seu valor próprio autorizado. Dados de destino, comprovantes, equipe alheia e carteira comercial seguem restritos nas vistas do laboratório. |

## Decisões experimentais

- Reutilização do shell, calendário, tabelas, ficha, estilos de formulário, fonte e navegação da R4.3. Os setores habilitados aparecem conforme o papel. Em Produção e Financeiro, equipe e despesas usam blocos na ficha, e a síntese de custo usa o padrão de destaque da R4.3 em desktop e mobile.
- O armazenamento da P02 tem chave própria e lê os registros da R4.3 e chaves anteriores quando disponíveis na mesma origem. O reset confirmado restaura o estado de teste da P02. O rascunho contextual de Produção/Financeiro dura na sessão e mantém campos e anexo ao ir e voltar para o mesmo Show. A edição da P02 em aba desatualizada recusa gravação quando outra aba já persistiu mudanças.
- A prestação preserva o total conhecido, os IDs, os dados e a autoria na entrega. O custo com valor desconhecido segue visível. O valor devido apresentado é a soma conhecida de itens com pagamento direto ou ressarcimento, descontados os desembolsos registrados. A alocação de custo comum fica separada da origem e afeta a atribuição por Show.
- O laboratório usa um conjunto sintético de destinatários, com edição contextual de destino associada a um profissional do Show. Gestor ajusta a responsabilidade operacional. Financeiro e ADMIN operam a vista financeira simulada. A atribuição padrão de Lia para Luna Vale e Banda Horizonte na criação é um cenário de teste. Sem vínculo conhecido em registros mais antigos, o Gestor ou ADMIN define a responsabilidade explicitamente.

## Verificações e evidências

- Node.js **24.22.3**, npm **11.19.1**, Chromium **156.0.8078.79** via Playwright. `npm ci` na versão do lockfile, com cache gravável em `/tmp`. A primeira tentativa falhou porque o cache padrão no diretório de usuário não era gravável. A repetição instalou cinco pacotes. O aviso de script de instalação do esbuild apareceu, com build concluído pela cópia nativa da dependência opcional.
- `npm run build:offline` concluído. Os dois builds comparados por `cmp` são idênticos. SHA-256 do [HTML autônomo](../prototype/offline/nine-shows-p02.html): `9b2aac013bdd9a66df98d173621973c388f566ee1bde7661f9e398da5494e075`.
- Domínio **40/40** (33 regressões P01 + 7 P02). Navegador **48/48** (42 regressões P01 + 6 P02). Os testes originais mantêm as assertivas. Quatro referências de chave nas regressões P01 foram ajustadas para o estado da P02, com teste específico da importação da chave R4.3 e reset isolado.
- Acessibilidade **76 auditorias axe**, zero violações detectadas. O axe sinalizou quatro verificações inconclusivas de contraste no resumo contextual da Agenda. A medição complementar encontrou 6,28:1 no radar e 5,90:1 no texto de referência da ficha. As checagens adicionais de contraste e a ausência de rolagem horizontal cobriram 1440×900, 1024×900, 390×844 e 320×740. Houve testes com teclado e toque emulado.
- `npm run evidence` gerou **35 PNGs**. Quatro pares antes/depois da Agenda e do Comercial usam a mesma origem de dados, papel, hora e viewport, com igualdade pixel a pixel nesses recortes. Também há listas, fichas e recortes das seções de Produção e Financeiro. [Capturas](evidence/p02/) · [Comandos e resultados](evidence/p02/verificacoes.log)

## Limites e próximo portão

O Chromium Cloud bloqueou a navegação `file://` por política. A verificação usou os bytes do HTML da P02 interceptados em memória, com rede desativada, cadastro de despesa, persistência após recarga e nenhuma requisição externa. A abertura direta e o armazenamento no computador/celular do operador precisam ser observados na homologação. Dados, perfis, autorizações e dinheiro neste laboratório são simulações no navegador. O eventual controle de acesso no servidor, a concorrência multiusuário e as políticas de documentos continuam para E6.

Nesta fatia, a alocação comum cobre a origem e um segundo Show por custo. A correção de desembolso abrange valor/data do registro, com versão anterior e destino histórico. O cadastro sintético é pequeno, com destino editável e identificação avulsa na ficha. O anexo é local, opcional e limitado a 256 KB por arquivo. A disponibilidade global do armazenamento depende do navegador. O Excel anonimizado e os dados de referência para métricas comparativas de tempo ou cliques não estavam disponíveis.

RF-04 aguarda Financeiro para tratar déficit/zero, excesso após custo tardio, mudanças de destino e Pix. O próximo portão é revisão independente ChatGPT, seguida de avaliação local do operador, Produção e Financeiro pelo [roteiro](../prototype/README.md). O aceite visual e funcional dessa avaliação deve ser registrado em rodada própria. Publicação restrita à branch experimental, sem PR, merge, deploy, release, migração ou intervenções na 1.x.

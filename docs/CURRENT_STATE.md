# Estado atual · Nine Shows 2.0

20/12/2026 BRT · V88 · E7.5 · [branch corretiva não integrada](https://github.com/raphagui/nine-shows-v2/tree/feature/e7-quality-recovery). **Candidata recomendada à homologação humana experimental em lote. H75 continua reprovada até novo aceite humano.**

## Retomada

- Ler AGENTS, [RESUME](RESUME.md), [INDEX](INDEX.md), [missão](../reviews/E7_5_QUALITY_RECOVERY_MISSION.md), [revisão independente V87](../reviews/E7_5_QUALITY_RECOVERY_V87_REVIEW.md) e [conclusão técnica V88](../reviews/E7_5_QUALITY_RECOVERY_V88.md).
- Base V87 afba1cf04ff5ca53283adcc50f2af03174f6e5db. HEAD funcional validado c18e0a32c5d6d3e8f9e744d59f44962dfd55de92. Commit de checkpoint posterior limitado a documentação e evidências. Confirmar HEAD remoto na retomada. Main 9b99f04, feature/e7-integrated 4eba787 e [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1) preexistente fora do lote.

## Resultado técnico

- V87-R01 resolvido no cenário positivo reproduzido. Uma venda, saldo comum do contratante, custódia por equipe e obrigação no titular registrado. A troca de gestão não reaplica o padrão de comissão. Sem termo, pagamento de obrigação ou fechamento que fixe a origem, vale a responsabilidade financeira vigente. Não presumir divisão entre empresas. Condições positivas concorrentes sem contrapartida definida ficam para esclarecimento antes de liquidar.
- [S37](../tests/e73-browser.test.mjs) pela interface. Show de R$ 10 mil, externa recebe R$ 2 mil, Nine recebe R$ 8 mil, repasse real de R$ 2 mil. Uma comissão de R$ 1 mil e resultado de R$ 9 mil na origem. Dois livros v1/v2, correção de pagamento, quatro PDFs, D07, CSV, comissão própria e revogação. [S76](../tests/e73-http.test.mjs) cobre sentido inverso, retorno, custo pago de R$ 400, ADMIN institucional no livro correto, negativa de nova remuneração e autonomia sobre fatos próprios. B10 preservado.
- A07 verificado também com perda da resposta após gravação e falha da própria reconciliação. Após recarregar a aba, a primeira tentativa recupera o registro, a segunda intenção exige confirmação própria. Sem continuidade prometida entre dispositivos ou após encerrar a aba. Conservar marcadores até haver proteção contra POST tardio após expurgo.
- [Acervo e virada econômica](../reviews/evidence/e7-quality-v88/upgrade-volume.txt). Sem cortes de 5/100. Busca e páginas de 25 sobre a coleção autorizada carregada no cliente. Duas mil comissões somam R$ 199.950. Conferidos 101º, virada civil de 5% para 10% e demonstrativo original na posição 106 com hash preservado e download pela quinta página. Financeiro manteve 498 SELECT no cenário de 2.000 recibos. Capacidade na hospedagem não medida.
- [Comparação mobile](../reviews/evidence/e7-quality-v88/antes-depois-390.jpg). Conta e navegação mais compactas sem esconder módulos. Vendedor cadastra o Show, sem escolhas internas obrigatórias. Conferidos estudos navegáveis, papéis e larguras 1440, 1024, 390 e 320. Ritmo de uso, toque, avisos de entrega e espaço até a edição contratual seguem para avaliação humana.
- [Build, lint, tipos e 55 unitários](../reviews/evidence/e7-quality-v88/build-unit.txt), [42 HTTP, 16 Chromium e reinício](../reviews/evidence/e7-quality-v88/web.txt) passaram. Complemento mobile de multa recebida após devolução parcial confirmou base de R$ 1.800 sem comissão presumida. Ensaio SQL sintético de 0001–0011 com dados para 0012 preservou as linhas das 48 tabelas anteriores. Migrations intactas. Prisma Client via TypeScript. CLI nativo não validado, checksum anteriormente bloqueado por 403.

## Próxima ação

Obter autorização específica para preparar e publicar laboratório isolado com dados sintéticos e realizar a rodada humana em lote. Incluir vendedor, ADMIN, Produção, Financeiro das duas equipes e Artista nas jornadas da V88. Registrar aceites e reprovações por recorte. Nenhum laboratório publicado nesta entrega. HO06/R2.1, revisão jurídica, migração real e implantação exigem tratamento separado. Sem deploy, merge, novo PR, hospedagem, dados reais, 1.x ou E8.

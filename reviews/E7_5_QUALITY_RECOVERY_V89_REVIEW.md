# V89 · Revisão independente e recomendação de homologação experimental

20/12/2026 BRT · [Missão corretiva](E7_5_QUALITY_RECOVERY_MISSION.md) · [Achado reproduzido V87](E7_5_QUALITY_RECOVERY_V87_REVIEW.md) · [Execução V88](E7_5_QUALITY_RECOVERY_V88.md)

**Recomendação: avançar para homologação humana experimental em lote da candidata V88, mediante autorização específica do operador para preparar e disponibilizar um laboratório isolado.** Esta revisão não homologa, não autoriza produção, não integra branches e não avança E8. H75 somente muda mediante novo aceite humano.

## 1. Rastreabilidade e conferência

- Remoto da corretiva 917f72070a814e1e6cdb348f03b896058738dd2a; funcional exato c18e0a32c5d6d3e8f9e744d59f44962dfd55de92. Base V87 afba1cf. Commits funcionais 637c0ed, d901b06, c18e0a3; checkpoint 917f720 somente documentação/evidências. 16 arquivos no diff funcional. Diff --check sem erro. Nenhum arquivo de Prisma ou migration alterado desde V87. Main 9b99f04, integrada 4eba787 e único PR #1 preexistente conferidos. Fundação ae33d46 antes desta revisão.
- Checkout destacado do HEAD publicado, Node 24.24.0: **55/55 unitários novamente aprovados**, sem fail/skip. Executei também o trecho reproduzível de [posicao.txt V88](evidence/e7-quality-v88/posicao.txt) no código exato. Comparei fontes alteradas, testes de S37/S76, registros da bateria e painéis antes/depois, vendedor, Produção, contrato, dois livros, acervo, Financeiro e Novo Show. Os painéis são evidência visual, não execução independente da aplicação. Não repeti HTTP/Chromium/MariaDB, nem consultei/modifiquei a hospedagem.
- A entrega executora registra build/lint/tipos, 55 unitários, 42 HTTP, 16 Chromium, reinício e ensaios adicionais. Conferi os totais dos logs. C18e0a3 é o último funcional, inclusive correção B10 da confirmação de custo Nine quando apenas Produção é externa. SQL direto com upgrade sintético 0001–0011 → 0012 preservou as linhas das 48 tabelas existentes segundo o log e relatório. Prisma Migrate via CLI ainda não validado por bloqueio anterior de checksum 403. Não equivale a migração de legado ou medição de hospedagem.

## 2. Gate V87-R01

Replicação de domínio independente com a mesma venda de R$ 10.000,00, recebimentos de R$ 2.000 e R$ 8.000, repasse de R$ 2.000, origem econômica registrada externa e alíquota de 10% fornecida a ambos os contextos:

| Contexto | Comissão projetada | Resultado projetado | Pendência indevida de receber cachê integral |
|---|---:|---:|---|
| Externa titular | R$ 1.000,00 | R$ 9.000,00 | Não |
| Nine que assumiu gestão | R$ 0,00 | R$ 0,00 | Não |

Este ensaio não prepara pagamento ou regra de carreira. As duas pendências legítimas na externa são configurar participações e pagar comissão. Diferentemente de V87, o novo helper economicScope separa titular econômico e responsabilidade financeira corrente; o cálculo recebe settlement com saldo contratual comum e custódia local. A fonte confirma as chamadas no Financeiro e D07; os recortes de comissões consideram titular e pagamentos, e posição corrente não é omitida por existência de livros antigos. Em gestão institucional financeBook usa o responsável explícito; a escolha de contexto mantém capacidade de ADMIN operar livros autorizados. Taxa/registro de fatos reais continuam separados. O teste S76 verifica negativa de remuneração duplicada no novo livro e preservação de custo pago quando só Produção muda.

V88 S37 no Chromium cria venda e sinal pela interface; transfere gestão, recebe parcelas, repassa, perde respostas, encerra livros, revisa e corrige comissão, encerra v2. Li as assertivas: comissão e resultado por versão, quatro IDs/PDFs, conteúdo sem Pix, um Show em D07, R$ 9.000 nas participações fechadas, R$ 1.000 de comissão devida e paga, CSV com dois livros, consulta pelo vendedor e revogação. S76 HTTP demonstra operação inversa e retorno com custódia de R$ 10.000 sem duplicar saldo, R$ 400 de custo e resultado R$ 8.600. As provas anteriores de isolamento e A07 continuam na bateria. O defeito concreto da V87 fica tecnicamente resolvido no escopo exercitado; casos de duas remunerações verdadeiramente independentes sem contrapartida definida continuam decisão de Produto, não autorização de rateio presumido.

## 3. UX, acervo e limites

A comparação da mesma ficha ADMIN em 390 px mostra recuperação concreta do espaço de conteúdo; a composição financeira aparece mais cedo. O recorte vendedor não pede alçadas internas. Produção e contrato mantêm diferenças de hierarquia, ritmo, densidade e ergonomia de toque; visualmente suficientes para **testar com o operador**, não aprovadas por mim nem equivalentes pixel a pixel aos protótipos. O executor abriu os estudos navegáveis e comparou viewports/papéis. Não abrir nova missão genérica de redesign antes de receber feedback de operação real no laboratório.

Acervo: fonte remove cortes de 100, implementa busca/páginas de 25 no cliente com coleção autorizada. O ensaio registra 2.000 comissões, total R$ 199.950,00, virada civil 5→10%, documento original na posição 106 com hash preservado e download. Financeiro 498 SELECT em 2.000 recebimentos no laboratório. Não é capacidade garantida na Hostinger; leitura completa deve ser reavaliada se volume efetivo exigir. Pendem revisão jurídica, HO06/R2.1, condições de publicação/migração real, segurança de ambiente, aplicação nativa de migration, comportamento em concorrência/capacidade de hospedagem e homologação humana. A07 não promete continuidade entre aparelhos/aba encerrada. Esses limites não impedem teste humano experimental isolado com dados fictícios; impedem tratá-lo como ambiente de produção.

## 4. Próximo gate: preparar laboratório sem comprometer as referências

A autorização corretiva anterior terminou quanto ao código desta candidata. Solicitar autorização específica, única e proporcional, para preparar e disponibilizar laboratório de homologação experimental com o código funcional c18e0a3, base e arquivos privados **exclusivamente sintéticos**, acesso autenticado por papéis, sem produção, migração de legado, contratos reais, disparos reais ou integrações externas. Preservar a 1.x, a branch integrada, main e a publicação experimental V73 usada como referência. Não conectar ao banco, arquivos ou credenciais da 1.x nem sobrescrever a referência V73. Aproveitar capacidade/recursos experimentais existentes somente se a separação puder ser comprovada e sem custo novo; se exigir substituir referência, criar recurso oneroso, alterar infraestrutura fora do escopo ou usar conta/titular novo, apresentar alternativa e obter autorização. Não criar PR, fazer merge, release ou E8.

Após autorização: verificar capacidade/disponibilidade e isolamento de URL, base, storage, sessão e configurações; preparar pacote reproduzível, checksums, backup/retorno quando pertinente e aplicar os SQL versionados exclusivamente na base sintética isolada com verificação de versão, alvo e estado, nunca mascarando o bloqueio do CLI. Validar login/roles, rotas, anexos protegidos, persistência, smoke e jornadas críticas no endereço publicado. Se bloqueio de acesso ou instalação exigir intervenção do operador, agrupá-la. Fornecer URL e acesso de teste por canal apropriado sem registrar credenciais no GitHub. Registrar HEAD funcional, ambiente, evidências, limitações e como retornar/desativar. Nenhum destes passos foi executado em V89.

### Rodada humana em lote — roteiro breve, não roteiro de QA exaustivo ao operador

- Vendedor: partir de Novo Show, cliente/local já existente ou incompleto, artista comum e pacote misto; editar valores/parcelas, confirmar sinal ou contrato, ver Agenda e comissão; sem definir estrutura interna.
- ADMIN: Início, equipe/artista, pessoa com papéis acumuláveis, controle de acesso e correção/atribuição contextual; produção livre e transferências sem entrave indevido.
- Produção Nine/externa: receber aviso, assumir, equipe/despesas, Pix/anexo, correção e entrega ao Financeiro; testar no celular.
- Financeiro de cada equipe: recebimentos, taxa/Fee/comissão, custos, quitação, devolução/repasse e revisão/fechamento, demonstrativo e relatório; focar clareza de titularidade e poder de ação, não exigir ao operador executar todos os testes técnicos automatizados.
- Artista e relatórios: resumo, demonstrativo próprio, privacidade, histórico; filtros e detalhamento. Contratos: modelo, complemento contextual, revisão/edição/prévia e PDF sem afirmar validade jurídica.

Avaliar conforto desktop/mobile, obstáculos, dados repetidos, paridade visual e operacional. Time técnico prepara cenários e recolhe provas; operador testa naturalmente e registra aceites/reprovações do conjunto. Sem microaprovações de correções; agrupar feedback por impacto. Caso laboratório não seja autorizado, candidata permanece congelada, sem publicar.

**V89 registra revisão focal e recomendação de teste humano, não aceite.** Nenhum código funcional nem ambiente foi alterado.

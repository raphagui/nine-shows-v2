# Matriz de conflitos e dependências | modelo macro v0.2

**PROPOSTA para discussão de Produto, 01/12/2026.** Não schema, API, implementação ou política aprovada. Fonte [PRODUCT_MASTER](PRODUCT_MASTER.md), [DECISIONS](DECISIONS.md), [SCENARIOS](SCENARIOS.md) e [revisão calibrada](../discovery/DISCOVERY_REVIEW.md). IDs C são conflitos, não substituem D/S. Cada bloqueio deve ter motivo, escopo afetado, responsável e ação de resolução. Atraso de um módulo não congela outros por padrão.

## Matriz central: qual ação depende de qual fato?

- [C01-C10: Comercial, responsabilidade, Produção](CONFLICT_MATRIX-C01-C10.md)
- [C11-C24: Rateio, economia, correções, integrações e migração](CONFLICT_MATRIX-C11-C24.md)
- [C25-C39: Sinal, pacote, acesso, prestação e externos](CONFLICT_MATRIX-C25-C39.md)
- [C40-C50: Composição, carreira, pagamentos e centavos (C48 ausente)](CONFLICT_MATRIX-C40-C50.md)
- [C51-C59: Carteira, setores e UX](CONFLICT_MATRIX-C51-C59.md)

## Ordem histórica da discussão (D01–D07 e D09 núcleos aceitos; D08 aberta)
1. D01: autonomia Comercial, aceite, sinal não localizado, agenda; D02: unidade de venda/evento/apresentação e correções.
2. D03: quem vende, produz, recebe, paga, deve, beneficia e vê; D04: economia por apresentação, bases Fee/comissão, logística e alocações.
3. D05: pagar, corrigir, conciliar, fechar, revisar; D06: Produção mínima e atribuições reais.
4. D07: semântica de relatórios; D09: experiência e critérios de comparação, protótipo posterior. D08: requisitos de migração desde já, decisão tecnológica no portão posterior.
A cada aceite registrar alternativa, limites e cenários; dúvidas de negócio não podem ser resolvidas por contagem de código. Antes de protótipo, conciliar regras centavo a centavo, resolver contradições prioritárias e explicitar o que ficará em aberto. O portão D08 não deve forçar escolha de stack antes do protótipo.

## Leitura transversal reconciliada — 02/12/2026
C01–C59 (C48 ausente; S48 existe e C47 cobre o tema) continuam candidatos de validação das políticas registradas, não enumeração de etapas/guardas cumulativas. Para cada ação, verificar autorização por escopo, fato anterior preservado, dependência realmente necessária e consequência do erro. Salvar fato ocorrido não equivale a autorizar compromisso futuro, calcular destinação ou fechar. C02/C03/C04/C26/C29 prevalecem sobre eventual exigência documental genérica; C12/C25/C40–C45 sobre exemplos econômicos antigos; C18/C34/C35/C47 sobre linguagem de fechamento/compensação antiga; C51/C53/C55 restringem C32/C33 (Gestor sem catálogo/ficha integral por papel); C56 não permite bypass de integridade. C23 deve preservar capacidade de regularização de histórico (S79). C19/C21 e D08 exigem prova futura de segurança/concorrência; não escolher mecanismo agora. Cruzamentos adicionais S75–S79 cobrem confirmação parcial, mudança externa, revisão de custo compartilhado, privacidade por papel composto e histórico corrigível. Consultar DECISIONS para questões abertas e autoridade. A matriz não é backlog de módulos nem catálogo final de campos/permissões. Parecer independente recebido; triagem e encaminhamento em reviews/ADVERSARIAL_REVIEW.md.

# CURRENT STATE | Nine Shows 2.0

Atualizado: 01/12/2026. **DESCOBERTA / pré-produção — etapa 3, modelo macro e matriz de conflitos.**

## Checkpoint
- Repositório raphagui/nine-shows-v2. PR #1 aberta, não integrada; main 9b99f04eb30b12ae07ab43750d5ba652643a6a49 na conferência. Branch docs/preproduction-foundation; conferir HEAD e PR a cada retomada.
- Missão Antigravity entregue e revisão independente recebida. Aproveitável com ressalvas, suficiente para avançar descoberta conforme operador. [Registro PR #1](https://github.com/raphagui/nine-shows-v2/pull/1#issuecomment-7325707921) e [revisão retificada](../discovery/DISCOVERY_REVIEW.md) guardam hash, E/R/INV, crosswalk S/D, limites e correções. ZIP original restrito, não publicado.
- Caderno Mestre v0.2, [CONFLICT_MATRIX](CONFLICT_MATRIX.md) e [MIGRATION_STRATEGY](MIGRATION_STRATEGY.md) são **propostas** de modelo, jornadas, conflitos e migração gradual, não especificação aprovada. Núcleo de D01 aceito, detalhamentos abertos; D02 direção parcialmente aceita, D03–D09 abertas. S01–S13 preservados e S14–S28 adicionados como candidatos; nenhum cenário 2.0 executado.
- Complemento D04/D05: direção de Produto aceita de centralizar Fee/comissão no Financeiro, preservar termos efetivamente negociados e estimativa autorizada no Comercial, retirar gates internos sem dependência e reduzir complexidade total. Política econômica e alçadas ainda abertas; ver [DECISIONS](DECISIONS.md), PRODUCT_MASTER §3/§5, C12/C25 e S19. D01 núcleo aceito; D02 em discussão.
- [LEGACY_REFERENCES](LEGACY_REFERENCES.md) separa triagem 1.x de necessidades 2.0. Legado main 186837f1, #872 integrada, #874/835/838 abertas na conferência. Nenhuma alteração na 1.x.
- Sem programação, stack/schema, protótipo, migração real, deploy ou homologação. Nenhuma reexecução de laboratório/Hostinger por ChatGPT nesta retomada.

- D01 núcleo ACEITO (DECISIONS/PRODUCT_MASTER §3; C02–C06/C10/C26/C27; S05/S17/S20–S27): confirmação por sinal informado ou contrato assinado anexado; conferência financeira posterior, sinal parcial sem regra prévia, comprovante/observação opcionais; contrato não trava via sinal; divergência não cancela automaticamente; prioridade do primeiro fechamento, vários Shows no dia e horário a definir; negociação sem confirmação e data passada sai das ativas com histórico recuperável. Alerta ADMIN separado sugerido, formato/cadência a validar. Detalhes pendentes: conflitos/compatibilidade, registros tardios, datas/fuso e pacotes, assinatura/UX, alçadas/prazos. Nenhuma homologação técnica.

- D02 direção ACEITA (DECISIONS/PRODUCT_MASTER §2/§4, C11/C28, S28): venda/Show/Produção/prestação individuais como fluxo predominante; mesmo contratante não obriga pacote; preparar pacote multidata/multilocal sem módulo de turnê; Produção conjunta e gastos comuns opcionais, independentes de agrupamento comercial. Proposta UX de ficha simples, despesa comum registrada uma vez, sem forçar fundir Produções. Abrangência de confirmação em pacote, alterações/cancelamento parcial, cardinalidades, alçadas e dependências econômicas abertos.

## Próxima ação concreta
Continuar D02: discutir abrangência de sinal/contrato em pacote e confirmação por apresentação; depois alteração/cancelamento parcial, preservação de identidade e dependências reais. Detalhamentos D01 permanecem registrados, alçadas específicas em D03/D05/D06. Em seguida D03 (responsabilidade), D04/D05 (dinheiro, autonomia/correção/fechamento), D06/D07/D09. D08 requisitos de transição desde já, decisão técnica no portão posterior. A cada resposta do operador registrar aceite/ressalvas e cenários no GitHub. Depois modelo reconciliado → parecer adversarial → protótipo e aceite humano → viabilidade/arquitetura. Não solicitar nova auditoria completa.

## Pendências / autorização
- Revisão original e pacote disponíveis na conversa/arquivo do operador; 12 PNGs distintos históricos, JSON A–L recuperado; sem scripts/log brutos atuais, Excel real, Chromium interativo atual, comprovação direta de versão hospedada. 2248 pass / 8 fail relatados; causa CRLF não provada em todos. Pedir evidências focais somente se decisão depender.
- PR inaugural aguarda autorização expressa de merge; não alterar main. Sem autorização de implementar, migrar, alterar dados/produção ou 1.x, liberar ou implantar.

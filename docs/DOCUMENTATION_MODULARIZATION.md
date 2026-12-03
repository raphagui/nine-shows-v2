# Modularização documental | 03/12/2026

Autorização: aceite inicial P01-R4.3 para avançar, reorganização antes de planejamento P02. Base imutável [cf4000a](https://github.com/raphagui/nine-shows-v2/commit/cf4000ad2812e1defc5bbae08cae73422988abd3). Sem código, PR novo, merge, implantação, tecnologia ou migração.

- DECISIONS, PRODUCT_MASTER e SCENARIOS: segmentos contíguos integrais, reconstrução textual por concatenação igual à base; cabeçalhos antigos permanecem no índice como encaminhamentos, caminhos relativos preservados em docs/. Cada módulo declara faixa original. Índices apontam à versão fixa anterior.
- CONFLICT_MATRIX: 58 linhas C01–C59, sem C48, igualdade textual e ordem verificadas; introdução e encerramento preservados no índice, cabeçalhos repetidos e separadores vazios removidos para renderização coerente.
- S92–S102: catálogo resumido central com referências de autoridade e revisão; retificação S97 prevalece. Complementos continuam autoridade de aceites; revisões evidência datada. Sem promover hipótese a aceite.
- Links locais dos arquivos novos/alterados conferidos por existência na árvore base + alterações. Âncoras de cabeçalhos antigas mantidas nos índices; referências antigas por número de linha devem usar a versão fixa. Sem renderizador GitHub ou auditoria de URLs externas. Nenhum teste de código aplicável.

Próximo passo: revisão remota, depois proposta P02 conforme CURRENT_STATE; autorização experimental específica pendente.

## Verificação remota posterior
Commit de modularização [fc73b6e](https://github.com/raphagui/nine-shows-v2/commit/fc73b6e8632c18d5caf949d92ededdff6be5fbc2). Diff remoto: 42 arquivos exclusivamente em docs/. Releitura remota por módulos e reconstrução comparada à base cf4000ad: DECISIONS 10 módulos/122676 caracteres, PRODUCT_MASTER 9/100416, SCENARIOS 10/82948, todos iguais caractere a caractere; 58 linhas C iguais e C48 ausente; catálogo S92–102 contém 11 IDs em ordem, sem lacuna. 260 links locais da modularização verificados por caminho antes da publicação; 12 links locais da proposta P02 conferidos na árvore remota. Não houve renderização ou verificação de links externos. Proposta P02 registrada separadamente em [09286a0](https://github.com/raphagui/nine-shows-v2/commit/09286a0d3524ee160042767c6a45fce8f73b3c4e); execução ainda não autorizada. Consultar CURRENT_STATE para o próximo passo vigente.

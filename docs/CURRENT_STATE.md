# CURRENT STATE | Nine Shows 2.0

**03/12/2026 · PRÉ-PRODUÇÃO E5 · P01-R4.2 implementada no laboratório.** Seguem a revisão do ChatGPT e a avaliação focal pelo operador e vendedor. A direção C mantém o aceite como referência.

## Estado verificável

- Repositório privado `raphagui/nine-shows-v2`. Branch `prototype/e5-commercial-agenda-r4-2`, base R4.1 `8d354b69f9eafe0dfe221fdd584b0c95981441b8`, fundação `169a98539e290ba751c9b2eb9c6d00cd9b65aa93`. Código, testes e evidências em `337ef41f9469a63d765655c2f724af92f21a9ff4`. O HEAD acrescenta o relatório e este checkpoint. [Missão R4.2](https://github.com/raphagui/nine-shows-v2/blob/169a98539e290ba751c9b2eb9c6d00cd9b65aa93/reviews/PROTOTYPE_P01_R4_2_MISSION.md)
- Main `9b99f04eb30b12ae07ab43750d5ba652643a6a49`, PR #1 aberta. Publicação só na R4.2. Dados sintéticos. Produção, 1.x, integrações, arquitetura definitiva, migração e P02 ficam fora deste ciclo. [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1)
- **S95–96.** Modais de cliente e local preservam rascunho, foco e seleção por apresentação. Contatos redundantes saíram da edição Comercial. Dados anteriores e referências autorizadas seguem disponíveis, e troca de cliente atualiza somente a herança.
- **S97–98.** Parcelas numeradas aceitam valor ou percentual em centavos, com ajuste de resíduo quando aplicável, soma e diferença. Mudança de total conserva parcelas já pactuadas até ação de recálculo. `8000` foi aceito na R4.1 no servidor e HTML em memória. O relato original permanece sem causa demonstrada.
- **S99–100.** Composição adaptativa com três opções e estado a definir. Valor global e componentes parciais são preservados. Divergências anteriores exigem revisão explícita para substituir o total. Grupos do cadastro separados com direção C. S86–94 cobertos por regressão, incluindo adiar e reagendar direto.
- **Validação.** Node.js v24.22.3 e npm 11.19.1. Domínio 31/31, navegador 35/35, 44 verificações axe sem violações automatizadas, conferência complementar e 11 capturas. O Chromium Cloud bloqueou `file://`. O teste usou os mesmos bytes com rede desativada. Abertura em aparelho físico fica para avaliação. [Relatório](../reviews/PROTOTYPE_P01_R4_2_RESULT.md) · [Log e checksum](../reviews/evidence/p01-r4-2/verificacoes.log) · [HTML autônomo](../prototype/offline/nine-shows-p01-r4-2.html)
- E4/RF, S92 e alçadas financeiras permanecem abertos. Migração, arquitetura e validação Hostinger seguem em E6/D08. [Índice da fundação](https://github.com/raphagui/nine-shows-v2/blob/169a98539e290ba751c9b2eb9c6d00cd9b65aa93/docs/INDEX.md)

## Próxima ação concreta

ChatGPT revisa o diff e S95–100. Operador e vendedor baixam o HTML e testam criação contextual, modos comerciais e parcelas em desktop e celular. Registrar o retorno e organizar documentos de autoridade em ciclo próprio, consolidando S92–100 e preservando decisões, IDs e histórico. Retomar via RESUME antes de abrir um novo ciclo. [Roteiro](../prototype/README.md) · [Retomada](RESUME.md)

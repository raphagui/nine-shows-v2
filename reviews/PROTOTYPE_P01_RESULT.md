# Resultado P01 · Comercial e Agenda

Executado em 02/12/2026 no repositório privado `raphagui/nine-shows-v2`. Entrega experimental para revisão do ChatGPT antes de qualquer homologação humana. [Missão autorizada](PROTOTYPE_BRIEF.md#missão-p01-para-codex)

## Revisões e escopo

| Referência | Identificador |
| --- | --- |
| Branch P01 | `prototype/e5-commercial-agenda` |
| Base remota conferida no início | `75cedaf47fee04956bd7847c529b4d8e37c8afa4` |
| Commit de implementação, testes e capturas | `d3633e3a0c7da328e5a441867ef543b8ecaea561` |
| HEAD de entrega | Commit subsequente com este relatório e o checkpoint da P01 |
| Main conferida | `9b99f04eb30b12ae07ab43750d5ba652643a6a49` |
| Fundação posterior, observada durante a missão | `38b95ace09c2090c6e42679997e5a5d52e74efc2` |

A branch partiu do HEAD autorizado da fundação com workspace limpo. A PR #1 foi conferida aberta e sem integração. O diff da missão acrescenta o protótipo, o relatório e as capturas, e atualiza o checkpoint da própria branch. Para revisar do checkout P01, use `git diff --stat 75cedaf..HEAD` e `git log --oneline 75cedaf..HEAD`. [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1)

O complemento posterior aceita indisponibilidade expressa por artista/ADMIN e orienta impedir nova confirmação incompatível, preservando fatos. S82 e seus detalhes de virada, privacidade e alçada entram na revisão da evolução. O próprio complemento preserva a missão em andamento. A fixture de 06/12 permanece informativa, conforme o baseline P01. O radar de conflito entre Shows é informativo em ambos os documentos. [Complemento pós-baseline](https://github.com/raphagui/nine-shows-v2/blob/38b95ace09c2090c6e42679997e5a5d52e74efc2/docs/decisions/D01-DISPONIBILIDADE.md)

## Entrega e escolhas descartáveis

- HTML, CSS e módulos JavaScript nativos, com servidor estático Node.js local. Um estado de laboratório sustenta Agenda e Comercial, com IDs preservados e histórico local. A aplicação exige zero dependências de execução. Playwright fica restrito às verificações e às capturas.
- A Agenda usa calendário mensal, programação do dia e lista mensal. No desktop, calendário e programação aparecem lado a lado. No celular, a navegação fica ao alcance do polegar e tocar a data leva à programação. A ficha abre a partir do resumo conforme o perfil.
- A negociação começa unitária. Cliente próprio e local compartilhado são reutilizáveis. Evidências têm escopo explícito. O sinal registra valor/data, autor e situação de conferência. O contrato sintético assinado pode ser anexado pelo arquivo local de exemplo. O anexo posterior registra novo fato na mesma ficha.
- A data comercial posiciona o cartão. A data/hora efetiva orienta o radar. A sugestão de madrugada usa a janela experimental 00:00–06:59 e depende de marcação explícita. A proximidade de 3 horas é uma referência visual de laboratório. A diferença de cidade indica logística a conferir. A prioridade do primeiro fechamento é apresentada para decisão humana, sem arbitragem automática.
- ADMIN, vendedor responsável, colega, Gestor e artista têm projeções simuladas. Gestor consulta o resumo comum enquanto os campos contextuais seguem em discussão. Edição de endereço e contato afeta a apresentação, e o catálogo compartilhado conserva seus dados originais. Produção e Financeiro aparecem somente como áreas futuras.
- Identidade provisória com marca textual Nine, navegação em petróleo, ações em verde, avisos em âmbar e texto explícito de estados. Fonte Manrope local com licença SIL OFL e foto de palco gerada para o laboratório. O layout segue para avaliação humana. [Execução e roteiro](../prototype/README.md)

## Verificações executadas

Ambiente Linux Cloud isolado, Node.js 24.22.3, npm 11.19.1, Playwright 1.58.2 e Chromium 156.0.8078.79. As interações foram executadas em Chromium headless com viewport desktop de 1440 × 900 e viewport de celular de 390 × 844 com toque emulado. Dados e anexos de teste são sintéticos.

| Verificação | Resultado |
| --- | --- |
| `cd prototype && npm test` | **9 passaram, 0 falharam.** Regras locais, validações, datas, radar, escopo, trilha e projeção. |
| `cd prototype && PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:browser` | **6 passaram, 0 falharam.** Dois fluxos completos em cada viewport mais os exercícios de papéis, teclado e pacote. |
| `cd prototype && PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run evidence` | **13 capturas** produzidas a partir da aplicação em execução. |
| Checagem adicional no navegador | Cinco rotas a 320, 375, 768 e 1024 px sem rolagem horizontal. Axe-core 4.11.1, regras WCAG A/AA 2.0/2.1, sem violações automáticas nas cinco rotas avaliadas em cada viewport. O contraste sobre a imagem da Agenda exige avaliação visual. |
| Verificação Git | `git diff --check` e comparação com a base autorizada. A fundação inicial era exclusivamente documental e não trazia suíte executável ou configuração de CI. |

| Cenários | Exercício realizado |
| --- | --- |
| S20/S23/S24 | Valor/data em sinal, erro com campos ausentes e preservação do preenchimento, sinal sem anexo, contrato sintético vinculado, relato sem anexo rejeitado, rascunho conhecido rejeitado e contrato posterior sem nova confirmação. |
| S05/S26/S80 | Divergência separada de pendência de conferência, confirmação inicial e histórico preservados, horário a definir, sugestão com fronteiras 00:00, 06:59 e 07:00, D+1 explícito, virada do mês e do ano. |
| S22/S81 | Mesmo dia com horários distintos, sobreposição entre datas comerciais adjacentes, aviso de logística, confirmação com alerta, edição que remove sobreposição e adiamento que preserva fatos. |
| S29/S30/S75 | Cadastro unitário com ampliação opcional, escopo parcial/total, preço global sem atribuição individual, sinal único, recuperação e cancelamento isolados. |
| S27/S66/S70/S71/S72 | Fixture expirada e filtro sem data, carteira restrita, catálogo comum, resumo mínimo e valor próprio, tentativa de abrir ficha de terceiro, correção contextual, foco/teclado, toque, reset e persistência após recarregar. |

Na primeira rodada de navegador, a localização de campos e avisos em alguns casos era ambígua. O texto dos rótulos recebeu associação explícita, e os testes passaram a localizar o cartão pelo link da apresentação. A rodada seguinte encontrou um falso alerta no formulário de edição, porque a duração digitada chegava como texto. A aritmética agora usa minutos numéricos e ganhou verificação de regressão. As contagens da tabela registram a última execução.

## Evidências visuais

| Jornada | Evidência |
| --- | --- |
| Agenda e Comercial | [Agenda desktop](evidence/p01/01-desktop-agenda.png) · [Agenda celular](evidence/p01/02-mobile-agenda.png) · [Comercial desktop](evidence/p01/03-desktop-comercial.png) |
| Novo cadastro | [Radar no desktop](evidence/p01/04-desktop-cadastro-radar.png) · [Madrugada no celular](evidence/p01/05-mobile-cadastro-madrugada.png) |
| Radar antes e depois | [Sobreposição na ficha](evidence/p01/06-desktop-ficha-conflito.png) · [Horário ajustado no celular](evidence/p01/07-mobile-ficha-ajuste.png) |
| Evidências comerciais | [Sinal não localizado](evidence/p01/12-mobile-sinal-nao-localizado.png) · [Anexo de contrato simulado](evidence/p01/13-desktop-contrato-assinado.png) |
| Escopo por papel | [Pacote parcial para ADMIN](evidence/p01/08-desktop-admin-pacote.png) · [Agenda do Gestor](evidence/p01/09-desktop-gestor-agenda.png) · [Resumo do colega](evidence/p01/10-mobile-colega-resumo.png) · [Valor próprio da artista](evidence/p01/11-mobile-artista-valor.png) |

## Limites e próximo portão

- A persistência é local a um navegador. O histórico demonstra a jornada, e o controle de acesso existe somente na aplicação cliente. Autenticação real, auditoria resistente a adulteração, concorrência, sincronização, armazenamento de arquivo e validação de assinatura dependem de projeto futuro. Só os metadados dos anexos são persistidos.
- Expiração é fixture recuperável. Fuso e calendário foram exercitados com cenário civil brasileiro. A janela de sugestão é candidata. Deslocamento, critérios de compatibilidade, detalhes da indisponibilidade e precedência sob concorrência exigem avaliação focal.
- Fluxos financeiros, comprovantes reais, integrações e regras de Produção não foram exercitados. RF-04 permanece antes da jornada financeira. D08 continua no portão E6. Sem PR, merge, release, deploy, contato com produção ou alteração da 1.x.
- Verificações técnicas em Chromium e inspeção das capturas. Safari/Firefox, aparelhos físicos, leitor de tela, comparação de tempo/cliques com Excel/Agenda e homologação humana ainda pendentes. A comparação depende de exemplos anonimizados.
- Próxima ação: ChatGPT confere o diff e reproduz as jornadas a partir do HEAD P01, cruza a decisão posterior de indisponibilidade e registra achados e eventuais correções. Depois dessa revisão, operador e usuários dos papéis envolvidos podem avaliar as tarefas sintéticas nos próprios dispositivos. [Checkpoint P01](../docs/CURRENT_STATE.md)

# V80 — prova visual isolada de responsabilidades

Componente real ArtistResponsibilitiesPanel em React, usando CSS de app/styles.css e um perfil fictício Sol da Serra, com Next router e transporte substituídos por stubs. Navegação Chromium headless, larguras 1440, 390 e 320. Este ensaio não usa banco, não testa autorização e não é captura de uma jornada E7.5 completa.

Em cada largura, abrir Alterar produção, selecionar Caio Luz · Brisa Produções, salvar; interceptação do comando comprovou envio apenas da responsabilidade production, sem finance. Sem overflow horizontal da raiz. As capturas mostram estado inicial e edição pré-envio; nomes longos podem ficar truncados pelo select nativo em mobile.

| Largura | Inicial | Editando Produção |
|---|---|---|
| 1440 | [captura](padroes-1440.png) | [captura](editar-padrao-1440.png) |
| 390 | [captura](padroes-390.png) | [captura](editar-padrao-390.png) |
| 320 | [captura](padroes-320.png) | [captura](editar-padrao-320.png) |

Teste funcional de sistema correspondente foi escrito em tests/browser.test.mjs e depende do laboratório descrito no V80. Não substituir esse teste pelas imagens.

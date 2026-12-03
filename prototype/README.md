# Nine Shows 2.0 · laboratório P02

Protótipo com dados fictícios. Comercial, Agenda, Produção e Financeiro trabalham sobre o mesmo Show.

## Abrir no computador ou celular

Abra [nine-shows-p02.html](offline/nine-shows-p02.html) no GitHub, use **Download raw file** e abra o arquivo salvo no navegador. O HTML inclui código, estilos, fonte e amostras. Para continuar uma sessão, volte ao mesmo arquivo e navegador. A disponibilidade do armazenamento local depende do navegador. Quando a origem permite, a primeira abertura importa os dados locais da P01 para a chave da P02 e preserva o estado de origem. Use **Reiniciar dados sintéticos** no menu de perfil para restaurar a P02.

## Roteiro de avaliação por papel

1. **Comercial · Ana Torres.** Abra **Sessão Horizonte** e confirme com sinal informado (R$ 500, data de teste) ou com **Usar arquivo assinado de exemplo**. Para provar a outra via no mesmo Show, restaure os dados e repita. A opção **Simular sinal não localizado** mantém a confirmação e aparece como aviso na Produção. Ajuste data, horário ou endereço e consulte o mesmo Show na Agenda e na Produção. Em **Virada no Mirante**, confira a data comercial e a madrugada D+1.
2. **Produção · Lia Nascimento.** Abra **Festival Aurora**, registre equipe de R$ 300, R$ 200, R$ 150, R$ 150 e R$ 250. Lance Uber de R$ 60 com recibo fictício e efeitos de R$ 90 sem anexo, identificando os pagadores que recebem os ressarcimentos. Confira equipe R$ 1.050, despesas R$ 150 e total R$ 1.200. Abra **Concluir prestação** e confirme a entrega. Para experimentar o reaproveitamento, registre a equipe anterior em **Som no Jardim** e abra uma ficha posterior do mesmo artista. Selecione somente parte da equipe e confira os valores em branco antes de testar a opção explícita de trazê-los.
3. **Financeiro · Dani Lopes.** Abra o mesmo Show e compare os custos, a autoria e a prestação original. Para testar o pagamento parcial, lance um profissional de R$ 500 em um Show e registre desembolso de R$ 200. Confira saldo de R$ 300 antes e depois da entrega da prestação. Teste um custo tardio e confira que a entrega original permanece no histórico. Para uma despesa de R$ 100, abra **Alocação entre Shows**, deixe as parcelas vazias para ver a pendência e depois informe R$ 60/R$ 40. Os dois Shows referenciam a mesma despesa.
4. **Acessos simulados.** Com **Ivo Luz** (Produção), tente abrir Festival Aurora pelo endereço da ficha. Com **Luna Vale** (Artista), compare sua própria ficha e a de outro artista. **Rafa Monte** (Gestor) pode ajustar a responsabilidade sem abrir a ficha comercial. **Marina Costa** (ADMIN) navega entre os setores. **Nina Prado** demonstra papéis Comercial e Produção, cada qual no próprio escopo. **Encontro da Serra** representa Produção externa e **Noites de Lua**, Produção não aplicável.

A amostra de comprovante é oferecida no próprio formulário. Para testar anexo, use arquivo fictício PNG, JPEG, WebP, PDF ou TXT de até 256 KB. Sinal informado, desembolso anotado e recebimento simulado têm registros distintos. Os identificadores como `IVO-TESTE` servem apenas para ilustrar o destino informado ao Financeiro.

## Servidor e testes locais

Prefira Node.js 24 LTS. O laboratório declara Node.js 22 como mínimo. Em um checkout da branch `prototype/e5-p02-production-handoff`, entre em `prototype/` e execute `npm start`. Abra `http://127.0.0.1:4173`. O servidor local funciona sem instalar dependências.

```sh
node --version
npm --version
npm ci
npx playwright install chromium
npm run build:offline
npm test
npm run test:browser
npm run test:a11y
npm run evidence
```

Com Chromium instalado, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` nas rotinas de navegador. Para repetir também as imagens de referência, informe `NINE_P01_SERVER` com o caminho absoluto de `prototype/server.mjs` de um checkout em `02bfc30b484f8387bf360bc5c7eaa0a9f5a9a2a2`. O comando de evidências grava em `reviews/evidence/p02/`. [Resultado e limitações](../reviews/PROTOTYPE_P02_RESULT.md)

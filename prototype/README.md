# Nine Shows 2.0 · laboratório P02-R3

Baixe [nine-shows-p02-r3.html](offline/nine-shows-p02-r3.html) pelo botão **Download raw file** do GitHub e abra o arquivo salvo no navegador. Use dados fictícios. O HTML contém código, estilos e fonte. O armazenamento local depende de como o navegador isola arquivos na abertura.

A R3 usa uma chave própria. Ela lê dados R2, R1, P02 ou P01 quando a origem do navegador dá acesso a eles. Para começar do zero sem afetar outra sessão, use um perfil de navegador separado. **Reiniciar dados sintéticos**, no menu de perfil, pede confirmação e restaura a demonstração da R3. Se outra aba salvar primeiro, use **Carregar dados atuais**, confira os campos preservados e repita a ação pretendida.

## Homologação local da R2 e da R3

1. **Comercial e ADMIN.** Abra **Palco Amanhecer** com ADMIN, ajuste o nome e confira que Bruno continua responsável pelo acordo. Para ensaiar um Show sem produtor, crie uma negociação de teste e confirme por contrato sintético assinado ou por sinal. Abra-a na Produção com ADMIN e inclua um custo sem atribuir produtor. Confira a autoria no histórico.
2. **Produção.** Em **Festival Aurora**, use a busca por nome e o pop-up de cadastro. Registre uma despesa de R$ 500 com recebedor e Pix fictícios no próprio lançamento, depois reutilize um contato existente em outra despesa. Conclua a prestação no perfil autorizado. Com ADMIN, complemente ou corrija um custo pela Produção e confira **Ver entrega original**. Em **Encontro da Serra**, teste o registro de um custo pontual da Nine com Produção externa e confira que a responsabilidade do Show continua externa.
3. **Financeiro.** Com Dani ou ADMIN, confira quem recebe, motivo, valor, saldo e Pix na linha. Copie a chave fictícia e clique uma vez em **Marcar como pago**, simulando pagamento externo já efetuado. Use **Mais ações** para registrar um parcial em data anterior, depois quite o saldo restante. Em **Histórico de pagamentos**, confira a autoria e corrija ou desfaça somente uma anotação equivocada.
4. **Sinal e parcelas.** Informe um sinal em **Sessão Horizonte** pelo Comercial. No Financeiro, marque o sinal como não localizado e confira o mesmo estado de volta no Comercial, com o Show confirmado. Retorne à conferência e confirme a entrada, ou vincule a entrada já registrada. Confira no Comercial o estado **Recebimento confirmado**. Em um pacote, veja o escopo do sinal e o total global único. O cenário de regressão de **Festival Aurora**, com R$ 2.000 de sinal e saldos de R$ 3.000 e R$ 7.500 nas parcelas, está no [relatório da R3](../reviews/PROTOTYPE_P02_R3_RESULT.md).
5. **Papéis e aparelho.** Compare Artista, Vendedor, Gestor e Produtor com ADMIN. Confira a ausência de Pix para Artista e Comercial e de edição pelo Produtor alheio ou após a entrega. No celular, teste menu, foco, pop-up, clipboard e reabertura do HTML. Anote papel, Show, ação e resultado observado.

Comprovantes de teste podem ser PNG, JPEG, WebP, PDF ou TXT de até 256 KB. Os perfis e os registros financeiros são simulados no navegador.

## Executar e verificar

Na branch `prototype/e5-p02-production-handoff-r3`, entre em `prototype/` com Node.js 24 LTS. `npm start` inicia o laboratório em `http://127.0.0.1:4173`.

```sh
npm ci
npx playwright install chromium
npm run build:offline
npm test
npm run test:browser
npm run test:a11y
npm run evidence
```

Com Chromium instalado, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium`. Para incluir os controles anteriores, use `NINE_R2_SERVER` com o caminho absoluto do `prototype/server.mjs` em um checkout isolado da R2 (`5a6fa61`). As capturas são gravadas em [reviews/evidence/p02-r3](../reviews/evidence/p02-r3/).

# Nine Shows 2.0 · laboratório P02-R1

Roteiro de homologação com dados fictícios. Produção registra equipe e despesas. Financeiro confere e registra o que efetivamente foi pago ou recebido.

## Abrir e retomar

Baixe [nine-shows-p02-r1.html](offline/nine-shows-p02-r1.html) pelo botão **Download raw file** do GitHub e abra o arquivo salvo no navegador. O HTML reúne código, estilos e fonte. A persistência depende do navegador e da origem de abertura.

A R1 mantém seus próprios dados e importa a P02 ou P01 quando o mesmo navegador disponibiliza o estado anterior à origem. Se houver Shows sem responsável, use **Gestor** ou **ADMIN** e atribua o responsável na ficha de **Produção**. A equipe passa a ver o Show atribuído. Para testar com os dados de demonstração sem perder alterações, use outro perfil de navegador. **Reiniciar dados sintéticos**, no menu de perfil, requer confirmação e restaura a demonstração da R1.

Se duas abas estiverem abertas, use **Carregar dados atuais** ao receber o aviso e revise o rascunho antes de tentar salvar de novo.

## Avaliar por papel

1. **Comercial · Ana Torres.** Confirme **Sessão Horizonte** por sinal informado ou por contrato de teste. Confira que aparece o mesmo Show na Produção de **Lia Nascimento**, inclusive com conferência de sinal pendente. Em **Virada no Mirante**, confira a data comercial e o horário de madrugada D+1.
2. **Produção · Ivo Luz.** Em **Palco Amanhecer**, abra **Adicionar profissional**, pesquise pelo nome ou use **Cadastrar novo profissional**. Cadastre três pessoas de teste, cada uma por R$ 150, e adicione duas despesas, de R$ 44 e R$ 49,42. Escolha quem recebe pelo nome e anexe um recibo fictício em apenas uma despesa. Experimente deixar um Pix vazio. Veja o total de **R$ 543,42** e confirme **Concluir prestação**. Use o mesmo destinatário em outra despesa ou no Show **Encontro das Marés** e confira que o Pix aparece sem redigitação.
3. **Financeiro · Dani Lopes.** Abra o mesmo Show e compare os itens com **Ver entrega original**. Acrescente um custo tardio. Para um item de R$ 500, registre um pagamento ocorrido de R$ 200 e verifique o saldo de R$ 300. Para uma passagem que a Nine já pagou, registre o pagamento já realizado e indique o fornecedor efetivo. Sinal informado e recebimento registrado são consultáveis separadamente.
4. **Correção no Financeiro.** Lance R$ 150 para Lia e R$ 150 para Rui. Simule que pagou Lia, mas anotou no item de Rui. Em **Mais ações → Histórico de pagamentos**, use **Desfazer registro** no item de Rui, explique o erro e registre o pagamento em Lia. Confira saldo de R$ 150 para Rui e o histórico do erro. Para uma transferência que realmente ocorreu a outra pessoa, informe quem recebeu e observe a diferença a conferir com o saldo do beneficiário ainda aberto.
5. **Avaliação de acesso e celular.** Com Ivo, tente abrir Festival Aurora, vinculado a Lia. Com **Luna Vale** (Artista), verifique que vê a própria Produção sem Pix ou comprovantes. Em celular, teste busca e popup, cancelamento, foco, comprovante opcional e persistência após fechar e reabrir o arquivo. Registre o papel, a sequência e o resultado observado sem copiar dados pessoais.

Comprovante fictício aceito em PNG, JPEG, WebP, PDF ou TXT de até 256 KB. Dados Pix são de teste e destinados à consulta e ao registro de pagamentos simulados.

## Executar e verificar

Prefira Node.js 24 LTS. Em um checkout da branch `prototype/e5-p02-production-handoff-r1`, entre em `prototype/` e execute `npm start`. O servidor local usa `http://127.0.0.1:4173`. Para reproduzir as verificações:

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

Com Chromium já instalado, configure `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium`. Para obter também os controles visuais históricos, configure `NINE_P01_SERVER` e `NINE_P02_SERVER` com os caminhos absolutos dos respectivos `prototype/server.mjs` em checkouts da R4.3 (`02bfc30`) e da P02 (`1da0f32`). As imagens são gravadas em `reviews/evidence/p02-r1/`. [Resultado técnico](../reviews/PROTOTYPE_P02_R1_RESULT.md)

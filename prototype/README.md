# Nine Shows 2.0 · laboratório P02-R2

Baixe [nine-shows-p02-r2.html](offline/nine-shows-p02-r2.html) pelo botão **Download raw file** do GitHub e abra o arquivo salvo no navegador. Use apenas dados fictícios. O HTML inclui o código, os estilos e a fonte. Os dados ficam no navegador e a disponibilidade ao reabrir o arquivo depende de como ele isola arquivos locais.

A R2 tem uma chave própria e importa o estado R1, P02 ou P01 se a origem conseguir lê-lo. Para testar do zero sem afetar sua sessão, abra em um perfil separado. **Reiniciar dados sintéticos**, no menu de perfil, pede confirmação e restaura a demonstração da R2. Se receber um aviso sobre outra aba, use **Carregar dados atuais** e confira novamente os dados antes de salvar.

## Homologação local

1. **Produção · Lia Nascimento.** Em **Festival Aurora**, adicione equipe pelo nome e use **Cadastrar [nome]** se a pessoa faltar. Confirme que o pop-up conserva função, valor e observação ao voltar. Adicione uma despesa de R$ 500 com nome e Pix fictícios em texto livre. Depois adicione outra despesa escolhendo um profissional já cadastrado. Teste também entregar a prestação com um Pix pendente e confira a entrega original no Financeiro.
2. **Financeiro · Dani Lopes.** Na lista de **Pagamentos**, confira quem recebe, motivo, valor, saldo e Pix. Copie a chave fictícia, confira o texto colado e clique uma vez em **Marcar como pago**, simulando um pagamento já efetuado externamente. Confira o saldo e o histórico. Em outro item, use **Mais ações** para anotar um parcial com data anterior e, em seguida, marque o saldo restante como pago. No histórico de um item pago, corrija ou desfaça somente o registro de teste equivocado e confira a versão anterior.
3. **Financeiro · Recebimentos.** Em um acordo de R$ 12.500 com parcelas de R$ 5.000 e R$ 7.500 e sinal informado de R$ 2.000, confira o sinal, vincule-o à primeira parcela e marque os saldos de R$ 3.000 e R$ 7.500 como recebidos. Se o sinal já estiver registrado, escolha o recebimento existente. Confira que a previsão só vira entrada após o registro explícito. Em um acordo de dois Shows confirmados, confira o mesmo total global ao abrir cada ficha e observe o escopo do sinal. A [evidência automatizada](../reviews/PROTOTYPE_P02_R2_RESULT.md) traz os dados exatos desse cenário.
4. **Acesso e celular.** Verifique que Artista e Comercial ficam sem Pix e sem edição financeira. Em celular, confira busca, foco, menu e pop-up, inclusive na última linha. Feche e reabra o HTML para checar a persistência no seu navegador. Anote o papel, a ação e o resultado observado sem copiar dados pessoais.

Os comprovantes de teste podem ser PNG, JPEG, WebP, PDF ou TXT de até 256 KB. Os perfis são uma simulação local de acesso.

## Executar e verificar

Na branch `prototype/e5-p02-production-handoff-r2`, entre em `prototype/` com Node.js 24 LTS. `npm start` abre um servidor local em `http://127.0.0.1:4173`.

```sh
npm ci
npx playwright install chromium
npm run build:offline
npm test
npm run test:browser
npm run test:a11y
npm run evidence
```

Com Chromium já instalado, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium`. Para reproduzir também os controles históricos e a contagem de ações, use `NINE_P01_SERVER` e `NINE_R1_SERVER` com os caminhos absolutos de `prototype/server.mjs` em checkouts da P01-R4.3 (`02bfc30`) e da P02-R1 (`47ec3bf`). As imagens são gravadas em [reviews/evidence/p02-r2](../reviews/evidence/p02-r2/).

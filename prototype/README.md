# Nine Shows 2.0 · P01-R2

Protótipo de Comercial e Agenda com dados exclusivamente sintéticos.

## Abrir no celular ou no computador

Baixe [nine-shows-p01-r2.html](offline/nine-shows-p01-r2.html) pelo botão **Download raw file** no GitHub. Abra o arquivo salvo no navegador, como na P01-R. O arquivo já contém a aplicação, a fonte e a amostra de contrato. Quando o navegador libera armazenamento de arquivos locais, as alterações são mantidas nesse mesmo navegador. O menu de perfil permite reiniciar os dados de teste.

A aplicação contida no HTML passou por cadastro, inclusão de cliente e parcela, confirmação por contrato e recarga com rede desativada. O navegador gerenciado do laboratório bloqueia abertura direta por `file://`. A verificação executou o mesmo HTML em memória. A abertura desta versão no aparelho do operador segue para avaliação.

## Roteiro de avaliação

1. **Cadastro e sinal.** Abra **Nova negociação**. Preencha evento e artista e, se souber, a data. Use **Novo local** para registrar um local compartilhado e **Novo cliente** para incluir um cliente com contato privado. No acordo, informe R$ 5.000,00 e duas parcelas de R$ 2.000,00 e R$ 3.000,00. Em **Salvar e confirmar**, escolha **Informar sinal** e registre R$ 500,00 com a data do pagamento. Confira as duas parcelas preservadas e o sinal separado, em conferência.
2. **Composição e contrato.** Em outra negociação, escolha **Cachê e logística discriminados**. Digite R$ 7.000,00 de cachê e R$ 3.000,00 de logística e confira o total. Em **Salvar e confirmar**, escolha **Anexar contrato assinado** e use a amostra sintética. Na ficha, revise os termos em **Editar acordo** e veja a trilha no Histórico.
3. **Agenda e indisponibilidade.** Compare os dias 2, 3 e 6 de dezembro. Em **Virada no Mirante**, altere 03:00 para 05:30 mantendo **Madrugada seguinte**. O alerta de sobreposição se atualiza e a confirmação permanece. Tente colocar Luna Vale em 06/12 às 18:00, com D+1 desmarcado. A ficha sinaliza a restrição e preserva o compromisso anterior.
4. **Correção e papéis.** No Comercial, use **Histórico** para recuperar uma negociação vencida ou registrar um fechamento tardio. Na ficha de um Show confirmado, **Corrigir data de fato ocorrido** registra uma correção anterior ao dia de teste. Depois, troque de perfil no topo e compare o acesso de Bruno, ADMIN e Luna. O mesmo menu permite reiniciar os dados sintéticos.

## Alternativa no computador

Com Node.js 22 ou superior e acesso ao repositório privado:

```sh
git clone --branch prototype/e5-commercial-agenda-r2 --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra `http://127.0.0.1:4173`. A execução local da aplicação dispensa instalação de pacotes. Ctrl+C encerra o processo.

## Reproduzir testes e capturas

Na pasta `prototype/`:

```sh
npm ci
npx playwright install chromium
npm run build:offline
npm test
npm run test:browser
npm run test:a11y
npm run evidence
```

Com Chromium já instalado, aponte `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` nas rotinas de navegador. A captura usa `reviews/evidence/p01-r2/`. O HTML é gerado das mesmas fontes usadas no servidor local. [Relatório P01-R2 e limitações](../reviews/PROTOTYPE_P01_R2_RESULT.md)

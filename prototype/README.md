# Nine Shows 2.0 · P01-R4.1

Laboratório de Comercial e Agenda com dados sintéticos.

## Abrir no celular ou computador

Baixe [nine-shows-p01-r4-1.html](offline/nine-shows-p01-r4-1.html) usando **Download raw file** no GitHub e abra o arquivo salvo no navegador. O arquivo inclui aplicação, fonte e amostra de contrato. A persistência depende do navegador e da origem usada para abrir o laboratório. **Reiniciar dados sintéticos**, no menu de perfil, restaura os cenários iniciais.

## Roteiro de avaliação

1. Na ficha de **Virada no Mirante**, abra **Adiar apresentação** e confirme. O formulário **Reagendar apresentação** abre imediatamente na mesma ficha. Experimente 16/12/2026 às 02:00 com **Madrugada seguinte**. Confira a confirmação preservada, a data efetiva 17/12 e os dois atos no histórico. Na Agenda, selecione o dia 16.
2. Em **Nova negociação**, confira a ordem dos grupos e o rider no início das condições especiais. Abra o calendário e compare o contorno de hoje com o preenchimento da data selecionada. **Hoje** no seletor muda o mês e o foco. Use **Limpar data** para voltar ao campo vazio.
3. Na Agenda, abra **Festival Aurora**. Compare o nome e as iniciais da artista com o título do evento. Pela ficha comercial, altere um valor negociado. Mude para o perfil artista no menu e confira que o valor próprio já registrado permanece disponível no resumo.

## Servidor local no computador

Use Node.js 24 LTS de preferência. O mínimo declarado pelo laboratório é Node.js 22.

```sh
git clone --branch prototype/e5-commercial-agenda-r4-1 --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra `http://127.0.0.1:4173`. O servidor local funciona sem instalar dependências. Ctrl+C encerra o processo.

## Reproduzir a validação

Em `prototype/`:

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

Com Chromium já instalado, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` para os testes de navegador. O Chromium do laboratório bloqueou `file://`. A prova offline usou os bytes do HTML em memória com rede desativada. [Relatório técnico](../reviews/PROTOTYPE_P01_R4_1_RESULT.md)

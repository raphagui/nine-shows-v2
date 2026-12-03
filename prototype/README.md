# Nine Shows 2.0 · P01-R4.2

Laboratório de Comercial e Agenda com dados sintéticos.

## Abrir no celular ou computador

Baixe [nine-shows-p01-r4-2.html](offline/nine-shows-p01-r4-2.html) pelo botão **Download raw file** do GitHub e abra o arquivo salvo no navegador. O HTML reúne aplicação, fonte e amostra de contrato. A persistência depende do navegador e da origem de abertura. **Reiniciar dados sintéticos**, no menu de perfil, restaura os cenários iniciais.

## Roteiro de avaliação

1. Em **Nova negociação**, escolha o artista e abra **Novo cliente** ou **Novo local**. Teste cancelar e reabrir. Preencha o nome e, se quiser, dados internacionais sintéticos. Ao criar, confira a seleção automática e os dados já digitados no cadastro principal.
2. Em **Negociação**, escolha **Cachê e logística** e experimente **Valores separados** e **Valor global sem divisão**. Digite `8000` no valor global e saia do campo. Confirme que aparece `8.000,00`. Neste modo, **Componentes já conhecidos** permite registrar um detalhe parcial.
3. Adicione três parcelas e digite 30%, 30% e 40%. Confira R$ 2.400,00, R$ 2.400,00 e R$ 3.200,00. Salve, altere o total em **Editar acordo** e confira que as parcelas mantêm os valores. Use **Recalcular pelos percentuais registrados** somente quando quiser rever o acordo.
4. Em **Circuito Brisa · abertura**, confira a diferença entre valor global do pacote e valor individual. Em **Virada no Mirante**, o reagendamento segue abrindo na própria ficha após adiar.

## Servidor local

Prefira Node.js 24 LTS. O mínimo declarado pelo laboratório continua sendo Node.js 22.

```sh
git clone --branch prototype/e5-commercial-agenda-r4-2 --single-branch https://github.com/raphagui/nine-shows-v2.git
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

Se Chromium já estiver instalado, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` para as rotinas de navegador. Como o Chromium do laboratório bloqueou `file://`, a prova offline executou os bytes do HTML em memória com rede desativada. [Relatório técnico](../reviews/PROTOTYPE_P01_R4_2_RESULT.md)

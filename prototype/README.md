# Nine Shows 2.0 · P01-R4.3

Laboratório de Comercial e Agenda com dados sintéticos.

## Abrir no celular ou computador

Baixe [nine-shows-p01-r4-3.html](offline/nine-shows-p01-r4-3.html) pelo botão **Download raw file** do GitHub e abra o arquivo salvo no navegador. O HTML reúne aplicação, fonte e amostra de contrato. A persistência depende do navegador e da origem de abertura. **Reiniciar dados sintéticos**, no menu de perfil, restaura os cenários iniciais.

## Roteiro de avaliação

1. Em **Nova negociação**, escolha o artista e abra **Novo cliente** ou **Novo local**. Teste o CEP fictício `00000-001`, que sugere UF, cidade, rua e bairro. Digite uma rua antes da consulta para ver a confirmação de substituição. Os CEPs `00000-002`, `00000-003` e `00000-004` demonstram, respectivamente, CEP geral, outra cidade de teste e consulta indisponível. Experimente também trocar o país e informar um código postal alfanumérico.
2. Em **Negociação**, escolha **Cachê e logística → Valores separados**. Informe R$ 5.000 de cachê e deixe a logística vazia. O total fica a definir e a ficha explica o que falta. Adicione parcelas manuais de R$ 1.000, R$ 2.000 e R$ 3.000. Ao informar R$ 1.000 de logística, surgem 16,6667%, 33,3333% e 50%. Aumente uma parcela em um centavo e tente salvar. O formulário mantém os dados e indica o ajuste.
3. Em **Valor global sem divisão**, digite `8000` e confirme a formatação `8.000,00` ao sair do campo. Teste colar `R$ 8.000,00` e depois `8a000`. O segundo valor é recusado inteiro. Com 30%, 30% e 40%, confira R$ 2.400,00, R$ 2.400,00 e R$ 3.200,00. Ao aumentar o total em **Editar acordo**, os valores pactuados ficam preservados até recálculo explícito.
4. Em **Circuito Brisa · abertura**, confira o valor global do pacote e o individual. Abra um Show na **Agenda** e observe o artista antes do evento. Em **Virada no Mirante**, confirme que o reagendamento segue disponível na própria ficha logo após adiar.

## Servidor local

Prefira Node.js 24 LTS. O mínimo declarado pelo laboratório continua sendo Node.js 22.

```sh
git clone --branch prototype/e5-commercial-agenda-r4-3 --single-branch https://github.com/raphagui/nine-shows-v2.git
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

Se Chromium já estiver instalado, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` para as rotinas de navegador. Como o Chromium do laboratório bloqueou `file://`, a prova offline executou os bytes do HTML em memória com rede desativada. [Relatório técnico](../reviews/PROTOTYPE_P01_R4_3_RESULT.md)

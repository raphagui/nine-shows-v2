# Nine Shows 2.0 · P01-R4

Laboratório de Comercial e Agenda com dados sintéticos.

## Abrir no celular ou computador

Baixe [nine-shows-p01-r4.html](offline/nine-shows-p01-r4.html) usando **Download raw file** no GitHub e abra o arquivo salvo no navegador. O HTML inclui aplicação, fonte e amostra de contrato. Os dados são mantidos no navegador se ele permitir armazenamento para arquivos locais. **Reiniciar dados sintéticos**, no menu de perfil, restaura os cenários iniciais.

## Roteiro de avaliação

1. Em **Nova negociação**, escolha um artista, adicione outra apresentação e troque o segundo artista. Veja os nomes acompanharem a seleção em contato, negociação, evento e apresentação.
2. Selecione um cliente ou abra **Novo cliente**. O nome e o vínculo são necessários. Os demais dados cadastrais são opcionais. Experimente um código postal alfanumérico e um telefone com código de país. Em **Novo local**, use dados sintéticos e, se desejar, aplique **Usar contato operacional do local**.
3. Confira os valores, a opção de logística por conta do contratante, parcelas e condições especiais na tela. Abra o calendário ao lado da data comercial. Digite `01` no horário e avance para outro campo. Em **Madrugada seguinte**, confira a diferença entre data comercial e efetiva.
4. Na Agenda, abra **Virada no Mirante**. Feche o resumo e confira seu dia e filtros. Compare o mesmo resumo como vendedor responsável, colega e artista no menu de perfil. Na ficha comercial, **Trocar cliente** continua disponível após confirmar por sinal ou contrato simulado.

## Servidor local no computador

Com acesso ao repositório e Node.js 22 ou superior:

```sh
git clone --branch prototype/e5-commercial-agenda-r4 --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra `http://127.0.0.1:4173`. O servidor local funciona sem instalar dependências. Ctrl+C encerra o processo.

## Reproduzir a validação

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

Com Chromium já instalado, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` nas rotinas de navegador. O Chromium do laboratório bloqueou `file://`. A prova offline usou os próprios bytes do HTML em memória com rede desativada. [Relatório técnico](../reviews/PROTOTYPE_P01_R4_RESULT.md)

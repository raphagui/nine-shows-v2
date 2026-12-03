# Nine Shows 2.0 · P01-R3

Protótipo de Comercial e Agenda com dados sintéticos.

## Abrir no celular ou no computador

Baixe [nine-shows-p01-r3.html](offline/nine-shows-p01-r3.html) pelo botão **Download raw file** no GitHub e abra o arquivo salvo no navegador. O HTML inclui aplicação, fonte, dados sintéticos e amostra de contrato. As alterações são locais e a persistência depende do suporte do navegador ao armazenamento de arquivos locais. Para voltar aos cenários iniciais, use **Reiniciar dados sintéticos** no menu de perfil.

## Roteiro de avaliação

1. Abra **Nova negociação**. Escolha o artista, preencha o nome do evento e tente salvar com o cliente vazio. Confira o aviso ao lado do campo. Use **Buscar cliente** ou **Novo cliente** no mesmo cadastro. Revise o contato reaproveitado e, se precisar, digite um contato específico para o Show.
2. Siga por **Negociação**, **Evento e local**, **Apresentação** e **Condições especiais**. Experimente salvar com horário a definir. Para confirmar, escolha **Salvar e confirmar** e registre um sinal ocorrido com data ou use a amostra em **Anexar contrato assinado**.
3. Abra **Virada no Mirante** ou **Festival Aurora**. Em **Cliente → Trocar cliente**, selecione outro cliente da carteira e salve. Confira que o Show segue confirmado. Compare o cliente do Show, o cliente em **Confirmação e documentos** e os dois vínculos no **Histórico**.
4. Em **Circuito Brisa · abertura**, abra **Trocar cliente** para ver o alcance sobre as três apresentações. Depois de salvar, visite as apresentações irmãs e confira seus estados individuais.

## Execução local no computador

Com Node.js 22 ou superior e acesso ao repositório privado:

```sh
git clone --branch prototype/e5-commercial-agenda-r3 --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra `http://127.0.0.1:4173`. O servidor local funciona sem instalar dependências. Ctrl+C encerra o processo.

## Testes e evidências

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

Use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` para as rotinas de navegador se o Chromium já estiver instalado nesse caminho.

O teste autônomo usa o próprio HTML gerado pelo build. O Chromium gerenciado bloqueou `file://` e o teste executou o arquivo em memória com rede desativada. A abertura da R3 em aparelho físico segue para avaliação. [Relatório técnico e evidências](../reviews/PROTOTYPE_P01_R3_RESULT.md)

# Nine Shows 2.0 · P01-R Comercial e Agenda

Laboratório de homologação futura. Use apenas nomes, contatos e arquivos sintéticos.

## Abrir a prévia offline

Baixe [nine-shows-p01-r.html](offline/nine-shows-p01-r.html) com **Download raw file** no GitHub, ou baixe o ZIP da branch e extraia o arquivo de `prototype/offline/`. Abra o HTML salvo em um navegador. No computador, Chrome ou Chromium atual é uma opção. A página inclui a fonte, o código e as amostras. Funciona sem instalar Node e sem acessar a rede. As alterações usam o armazenamento do navegador quando disponível, com alternativa em memória para a sessão.

O Chromium gerenciado desta execução bloqueia navegação direta por `file://`. O HTML publicado foi executado com rede desativada por interceptação em memória, incluindo cadastro, confirmação com amostra local e recarga. A abertura direta no dispositivo do operador ainda precisa ser verificada. Se o visualizador de arquivos ou o perfil do navegador restringir JavaScript local, use a alternativa abaixo.

## Alternativa por servidor local

Com Node.js 22 ou superior e acesso de leitura ao repositório privado:

```sh
git clone --branch prototype/e5-commercial-agenda-r1 --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra `http://127.0.0.1:4173` no mesmo computador. A aplicação funciona sem instalar pacotes. Ctrl+C encerra o servidor. Para verificar o layout mobile no computador, use o modo responsivo do navegador, com 390 × 844 pixels e toque emulado.

## Experimentar

1. **Agenda.** Veja os alertas nos dias 2 e 3 de dezembro. Abra *Virada no Mirante* no dia comercial 02/12. Na ficha, altere o horário de 03:00 para 05:30 mantendo **Madrugada seguinte**. A sobreposição sai. Pode restar aviso de proximidade ou logística. Em **Contagem da Virada**, D+1 aparece em 01/01/2027.
2. **Histórico.** No Comercial, abra **Histórico** e *Mostra de Novembro*. Use **Recuperar negociação** para propor outra data ou deixar a data a definir. Teste **Registrar fechamento histórico** em outra fixture expirada, como *Circuito Brisa · segunda noite*. Uma evidência histórica fica no histórico. Para testar reagendamento de um confirmado, adie *Virada no Mirante* e informe uma data em **Reagendar apresentação**.
3. **Indisponibilidade.** Abra 06/12 na Agenda. Luna Vale aparece indisponível mesmo com zero Shows. Cadastre uma negociação sintética para Luna às 18:30 desse dia, duração de 60 min. Tente registrar um sinal com valor e data na ficha e confira o bloqueio localizado.
4. **Confirmação e correção.** Crie uma negociação datada com outro artista. Teste sinal ou **Anexar contrato assinado** e **Usar arquivo assinado de exemplo**. Corrija o nome do evento em **Identificação** e os dados do **Acordo comercial**. Compare a confirmação e o histórico. O pacote *Circuito Brisa* tem valor global conhecido e valor individual não atribuído.
5. **Perfis e reset.** No menu superior, selecione colega vendedor, Gestor, artista ou ADMIN. Compare o resumo de *Festival Aurora* e tente abrir a ficha direta `#show/aurora` como colega. Use **Reiniciar dados sintéticos** para repetir os roteiros com a base inicial.

## Verificação e geração

A partir de `prototype/`:

```sh
npm ci
npx playwright install chromium
npm run build:offline
npm test
npm run test:browser
npm run test:a11y
npm run evidence
```

Com Chromium já instalado, aponte `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` ao executar as três rotinas que usam navegador. O gerador do HTML usa as mesmas fontes do servidor local. Para outro caminho de saída, execute `npm run build:offline -- /caminho/previa.html`. Para as capturas, use `npm run evidence -- /caminho/capturas`.

A simulação P01-R usa estado cliente isolado da P01 original, perfis e anexos sintéticos por metadados. O acesso por perfil demonstra a UX. Autenticação, auditoria, banco e integrações seguem para validação futura. [Relatório de entrega](../reviews/PROTOTYPE_P01_R_RESULT.md)

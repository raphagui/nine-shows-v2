# Nine Shows 2.0 · P01 Comercial e Agenda

Protótipo experimental com dados sintéticos. A execução local requer Node.js 22 ou superior e um navegador. A aplicação carrega HTML, CSS e JavaScript do próprio diretório.

## Abrir

```sh
git clone --branch prototype/e5-commercial-agenda --single-branch https://github.com/raphagui/nine-shows-v2.git
cd nine-shows-v2/prototype
npm start
```

Abra http://127.0.0.1:4173. Se já tiver o repositório, faça um checkout da branch P01 e execute `npm start` na pasta `prototype`. A aplicação funciona sem instalar pacotes. Para usar outra porta no macOS/Linux, execute `PORT=4174 npm start` e abra http://127.0.0.1:4174. Encerre com Ctrl+C. Para experimentar o layout de celular no computador, ative a emulação de dispositivo do navegador e selecione 390 × 844.

## Experimentar

- **Agenda.** A demonstração abre em 2 de dezembro de 2026. Veja *Virada no Mirante* no dia comercial 02/12 e o aviso de sobreposição com *Palco Amanhecer* em 03/12. Abra o resumo e a ficha comercial. Edite o horário para 05:30 mantendo **Madrugada seguinte**, salve e compare o aviso. Para simular um desfecho negociado, registre o adiamento e consulte o histórico. *Contagem da Virada* demonstra D+1 em 1º de janeiro.
- **Nova negociação.** Escolha um nome de evento e um artista. Reutilize um cliente da carteira e um local compartilhado. Salve com horário a definir. Na ficha, escolha **Confirmar Show** e informe um sinal sintético de R$ 500,00 ocorrido em 02/12/2026. Em outro Show com data, abra **Anexar contrato assinado** e selecione o arquivo de exemplo. **Gerar rascunho de teste** baixa uma amostra sem assinatura.
- **Divergência.** Na ficha de *Virada no Mirante*, escolha **Simular sinal não localizado** e confira o estado do sinal, a confirmação comercial e o histórico.
- **Pacote e expiração.** Busque *Circuito Brisa* no Comercial. O sinal de R$ 3.000,00 abrange a abertura. O preço global de R$ 21.000,00 ainda não foi atribuído às apresentações. Recupere a segunda noite expirada ou altere o encerramento e confira os irmãos. Para criar um pacote, use **Adicionar outra apresentação**. O filtro **Sem data** encontra *Proposta Sala Aberta*.
- **Perfis.** No menu superior, troque o perfil de teste para Bruno (colega vendedor), ADMIN, Gestor ou Artista. Compare *Festival Aurora* na Agenda. Bruno vê o resumo comum e Luna vê o próprio valor autorizado. Por exemplo, ao abrir http://127.0.0.1:4173/#show/aurora com Bruno, a ficha fica restrita.
- **Reset.** No mesmo menu, escolha **Reiniciar dados sintéticos** e confirme. A base é restaurada nesse navegador. O perfil selecionado é preservado.

Use apenas exemplos sintéticos, inclusive nos campos livres e anexos. Os dados ficam no armazenamento local desse navegador. O rascunho de cadastro fica em memória até ser salvo e pode ser retomado ao voltar ao formulário na mesma sessão e no mesmo perfil.

## Rodar verificações

A partir de `prototype/`:

```sh
npm test
npm ci
npx playwright install chromium
npm run test:browser
npm run evidence
```

As verificações de navegador e a captura iniciam um servidor de teste próprio na interface local. Se o sistema já tiver Chromium compatível, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:browser` e a mesma variável para `npm run evidence`. A captura grava as imagens em `reviews/evidence/p01/`. É possível passar um diretório alternativo com `npm run evidence -- /caminho/das/capturas`.

## Limites

Persistência, papéis, anexos e conferência são simulações. O laboratório guarda o nome do arquivo, o escopo e a declaração do usuário. Dados e projeções existem no cliente e podem ser inspecionados pelo navegador. O controle visual por papel demonstra a jornada, com autorização de produção e concorrência reservadas para avaliação futura.

O radar usa data e hora civil da apresentação, durações informadas e uma referência experimental de proximidade de até três horas. A logística usa diferença de cidade como aviso. O exemplo de indisponibilidade em 06/12 é informativo no baseline P01. A direção posterior sobre indisponibilidade tem revisão própria. A expiração usa cenários fixos e recuperação manual, com a política de corte reservada a uma decisão futura.

O desenho, a tipografia Manrope (SIL OFL) e a foto sintética de palco compõem uma identidade provisória. JavaScript nativo com armazenamento local reduz o custo de execução desta fatia. As decisões de arquitetura, servidor, banco e integrações seguem no portão E6. [Relatório e evidências](../reviews/PROTOTYPE_P01_RESULT.md)

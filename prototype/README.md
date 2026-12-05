# Nine Shows 2.0 · homologação da P03-R1

Baixe o HTML pelo botão de download do GitHub e abra-o no navegador. Comece em **Financeiro → Noite de Veredas**, com ADMIN ou Financeiro. Use apenas os dados fictícios do laboratório. As alterações ficam no navegador e o botão **Reiniciar teste** pede confirmação. Para comparar o mesmo estado em dois navegadores, comece com a amostra inicial em ambos. [HTML autônomo](offline/nine-shows-p03-r1.html) · [Estudo aprovado](../docs/design/NINE_UX_STUDY_01_A.html) · [Relatório e evidências](../reviews/PROTOTYPE_P03_R1_RESULT.md)

## 1. Do sinal ao demonstrativo

1. Clique em qualquer ponto da linha **Noite de Veredas**. A ficha abre em **Recebimentos**. Confira R$ 10.000,00 contratados, R$ 0,00 recebidos, R$ 3.300,00 já pagos e R$ 6.700,00 a pagar. Dos R$ 10.000,00, R$ 7.000,00 são cachê e R$ 3.000,00 são verba logística.
2. Use **Conferir sinal** e confirme os R$ 3.000,00 informados pelo Comercial. Na parcela final, use **Marcar recebido** para registrar os R$ 7.000,00. Agora devem existir duas entradas e saldo contratual zero. Em outro ensaio, registre um depósito de valor diferente, confira o vínculo que ele suporta e teste a divergência do sinal. Compare o estado com o Comercial.
3. Abra **Pagamentos**. Confira a ordem Fee e comissão, equipe e despesas, divisão da carreira. Os quatro custos somam R$ 5.035,50. Fee e comissão correspondem a 10% do cachê cada. Restam R$ 3.564,50 de carreira, divididos em R$ 2.138,70, R$ 891,13 e R$ 534,67. Em um ensaio separado, clique no percentual, altere-o e confira o efeito no resumo.
4. Simule os sete pagamentos ainda devidos. Após cada transferência fictícia, use **Marcar pago** na linha. Use o menu da linha para ensaiar um parcial ou outro destino/data em uma sessão separada. Custos já pagos continuam no histórico. Com condições expressas e destinatários conhecidos, a primeira baixa reconhece o acordo automaticamente.
5. Clique em **Concluir fechamento**, confirme e abra **Ver demonstrativo PDF**. Troque para **Artista · Luna Vale**, abra o próprio perfil e baixe **PDF v1**. Confira a participação própria, as demais participações agregadas e o saldo individual zero. [PDF sintético desta jornada](../reviews/evidence/p03-r1/veredas-r1.pdf)
6. Volte ao perfil Financeiro. Em **Condições, pendências e histórico**, abra uma revisão justificada e inclua um custo tardio. Confira a diferença entre valor recalculado, obrigação anterior e pagamentos. Baixe novamente a v1. Para emitir nova versão, regularize os pontos afetados conforme o acordo e os fatos ocorridos.

## 2. Corrigir a linha certa

| Ensaio | Resultado esperado |
| --- | --- |
| Inclua uma despesa de R$ 150,00. No menu dela, use **Editar lançamento** para registrar R$ 105,00. | Custo cai R$ 45,00 e a carreira é recalculada. A autoria e a versão anterior podem ser consultadas. |
| Exclua uma duplicata indevida ainda sem pagamento. | A despesa sai da apuração corrente. O registro histórico permanece. |
| Anote R$ 1.500,00 onde o comprovante sintético demonstra R$ 150,00. Abra **Histórico de pagamentos** e corrija valor, data ou destino com a referência da correção. | O saldo considera o fato corrigido. O histórico conserva a anotação original. |
| Repita com uma transferência realmente realizada de R$ 1.500,00. Tente excluir a despesa paga e retire só outra anotação que comprovadamente não ocorreu. | A transferência real permanece visível, inclusive se divergente. A correção de uma anotação independente preserva o outro fato. |
| Tente corrigir após a entrega da Produção e após o fechamento. | Confira a entrega original, o autor da correção e os limites de cada papel. Um fechamento anterior continua disponível por versão. |

## 3. Artistas, Comercial e responsabilidades

- No catálogo **Artistas**, abra **Luna Vale** pela área inteira do card. Edite foto, mínimo, rider e participações nas respectivas seções. Adicione e remova um participante, edite o Pix e confira soma, restante e vigência. Compare uma venda anterior e o PDF já fechado. Experimente PNG/JPEG para foto e PDF/TXT/PNG/JPEG para rider, até 256 KiB por arquivo. Recarregue a página e confira o conteúdo salvo.
- Em uma nova negociação, escolha o artista configurado. Compare cachê abaixo, igual e acima do mínimo, ou base ainda indefinida. Na situação abaixo do mínimo, confira o aviso, a continuidade da venda e a ciência de ADMIN. Adapte o rider do Show e compare com a referência original e o documento assinado.
- Como ADMIN ou Gestor, alterne separadamente Produção e Financeiro no padrão do artista e na exceção do Show. Experimente Nine/Nine, externa/Nine, Nine/externa, externa/externa e não aplicável. Confira identidade, confirmação na Agenda, histórico e saldos anteriores.
- Abra **Encontro das Marés**. Na operação externa pura, confira a ausência de fechamento interno. Experimente registrar uma entrada externa comprovada e um custo pontual de responsabilidade expressa da Nine. Para Fee/comissão especificamente devidos, confira na ficha base, credor, pagador e condições.
- Alterne entre ADMIN, Gestor, Vendedor, Produtor, Financeiro e Artista. Confira filtros e vínculos, edição pelo produtor responsável antes da entrega, restrições após a entrega, correção administrativa e privacidade dos destinos. Em **Festival Aurora**, confira Agenda, negociação, entrega da Produção e mesa financeira para o mesmo Show.

## 4. Pacote e correções de escopo

1. No **Circuito Cedro**, informe os preços individuais pactuados de R$ 3.500,00 e R$ 1.500,00 em **Preços por Show**. Confira a composição individual de cada apresentação. Observe a pendência se o cachê individual ainda for desconhecido.
2. Registre um único depósito de R$ 5.000,00 no acordo. Use **Atribuir depósito** com os valores sustentados pela evidência. Quite e feche a abertura. O encerramento deve continuar independente. Depois quite-o e confira os dois fechamentos, cada artista, a versão de carreira e o mesmo identificador de entrada.
3. Tente vincular esse depósito a um sinal exclusivo da abertura enquanto parte já está atribuída ao encerramento (C1). Refaça o ensaio mudando uma taxa o suficiente para alterar as unidades, mas conservar os centavos (C2). Tente retirar uma anotação específica equivocada enquanto há outra transferência divergente real (C3). Compare as mensagens, os fatos preservados e as condições de fechamento.
4. Ensaiem também resultado negativo, excedente, pagamentos parciais, mudança de Pix e duas abas editando o mesmo saldo. Registrem o que depende de decisão humana na RF-04.

## 5. Avaliação visual e em aparelho

Abra a referência e a R1 na mesma largura, no mesmo estado. Compare lista, ficha, abas, linha inteira, menus, alinhamento, perfil e editores de Fee e participação. Em 320 e 390 px, role até as abas para comparar os cartões de pagamento. Em aparelho físico, teste abertura do download local, recarga, transferência para a área de transferência, foco de retorno ao fechar o menu, teclado, toque e PDF. Registre perfil, Show, largura, ação, resultado e desvio observado. [Comparações e controles dos demais setores](../reviews/evidence/p03-r1/)

## Reproduzir as verificações

Execute em `prototype/`, com Node.js 24 LTS, npm, Chromium, ImageMagick (`convert`) e Poppler (`pdfinfo`, `pdftotext`, `pdftoppm`). Use o caminho do Chromium local ou instale o Chromium do Playwright. `npm start` abre a alternativa modular em um servidor local.

```sh
npm ci
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
npm run build:offline
npm test
R1_EXPORT_PDF=../reviews/evidence/p03-r1/veredas-r1.pdf npm run test:browser
npm run test:a11y
npm run evidence
npm run test:visual
npm run test:pdf
```

Para verificar a reprodutibilidade, copie o HTML gerado, repita o build e compare os dois arquivos com `cmp` ou SHA-256. Para repetir C1–C3 na base, extraia o commit P03 em pasta temporária, copie o reprodutor para a raiz do seu `prototype/` e execute `node repro-baseline.mjs` ali. [Reprodutor da P03](../reviews/evidence/p03-r1/repro-baseline.mjs) · [Roteiro anterior arquivado](https://github.com/raphagui/nine-shows-v2/blob/db9afa320f6fe31821c35ef7219c20798ac7613e/prototype/README.md)

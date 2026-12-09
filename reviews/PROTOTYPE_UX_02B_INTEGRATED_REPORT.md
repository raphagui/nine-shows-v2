# Relatório Consolidado — Missão Integrada PF-C06–11, PF-L02 e PF-H06 (Nine Shows 2.0)

- **Repositório:** `raphagui/nine-shows-v2`
- **Fundação documental:** `docs/preproduction-foundation` (checkpoint `eca353e2c0d6ff1168038cf578a6719f9588d04f`)
- **Base funcional exclusiva:** `0d30cef1329a1a46f552c6f3bfefa11452d4926f` (`prototype/e5-ux02b-production-finance-ordinary`)
- **Branch alvo:** `prototype/e5-ux02b-integrated-flow`
- **Artefatos offline gerados (2× determinísticos, LF / 0 CR):**
  - Técnico: `prototype/offline/nine-shows-p03-r1.html` (`SHA-256: 664F931366259CE97C44A1FF165D737F17D11EC8376D6BBD485209ADAD6DB0F4`, **0 vazamentos HO05**)
  - Demonstração HO05: `prototype/offline/nine-shows-demo-ho05.html` (`SHA-256: E189E1AD4FDD90CCB32BD69A6639E94C6893FD91BB58D447188DF86F4641BAB2`, armazenamento isolado)
- **Status de homologação:** Validação automatizada e técnica concluída; **homologação humana pendente** de avaliação do operador.

---

## 1. Matriz de Cobertura (PF-C06–11, PF-L02, PF-H06 e §§8–9)

| Item | Objetivo autorizado | Implementação realizada | Cobertura de testes |
|---|---|---|---|
| **PF-C06** | Proteção transversal contra fechamento acidental e perda de preenchimento em formulários editáveis | `prototype/src/overlays.mjs`, `app.mjs`, `styles.css`: diálogos editáveis nunca fecham por clique no backdrop ou arrasto de dentro para fora; saída deliberada (`×`, `Cancelar`, `Esc`) só exibe o aviso inline `.draft-guard` (`Continuar editando` / `Descartar alterações`) no topo do modal quando há alterações não salvas (inclusive em campos de catálogo `data-catalog-key`); cancelamento limpo, salvamento, erros de validação, submodais (`Novo cliente`/`Novo local`) e overlays de consulta (calendário/resumo) preservados. | `pf-integrated.browser.test.mjs` (`J4`), `a11y.mjs` (`novo · proteção de rascunho`), `browser.test.mjs`, `production.browser.test.mjs`, `harmonia.browser.test.mjs`, `r4.browser.test.mjs` |
| **PF-C07** | Sinal confirmado abate parcelas elegíveis sem duplicar recebimentos, preservando planos pós-sinal, parciais e excedentes reais | `prototype/src/receipts.mjs`, `production-views.mjs`, `r1-finance.mjs`: `accountReceipts` aplica créditos de depósitos confirmados sem vínculo explícito às parcelas elegíveis (sem abater em duplicidade planos que representam apenas o saldo pós-sinal); `suggestSignalInstallment` pré-sugere a parcela elegível na conferência do sinal; ao atingir recebimento integral, suprime botões ordinários de parcela mantendo `Outro depósito` acessível para excedente real explícito. | `pf-integrated.test.mjs` (`PF-C07`), `pf-integrated.browser.test.mjs` (`J1`, `J2`, `J3`) |
| **PF-C08 & §§8–9** | Venda conjunta com fechamento individual, definição única de preços, distribuição simplificada e segregação financeira Nine × Externo | `prototype/src/settlement.mjs`, `settlement-views.mjs`, `settlement-commands.mjs`, `r1-finance.mjs`, `app.mjs`: `Definir valores dos Shows` sem motivo obrigatório na primeira definição (mantendo motivo obrigatório em revisões), com prévia ao vivo (`Soma informada` / `Saldo a distribuir`); `Distribuir recebimentos` em 1 clique (`distributeDealReceipts`) respeitando escopo interno × externo; `Distribuir recebimento` com `Artista · Evento · Data · Escopo · Valor/Falta`; segregação explícita `Caixa Nine` × `Recebido fora do caixa Nine` e aviso `Valor de terceiros em trânsito no caixa Nine` quando valores de terceiros entram no caixa Nine; fechamento independente por apresentação e Show externo sem exigir fechamento Nine. | `pf-integrated.test.mjs` (`PF-C08`, `§§8–9`), `pf-integrated.browser.test.mjs` (`J2`, `J3`, `J3b`), `settlement.browser.test.mjs` |
| **PF-C09** | Inicialização econômica natural de novos Shows sem `saveTerms` oculto e sem inventar fatos financeiros | `prototype/src/economics.mjs`, `ho05-demo.mjs`, `r1-agreement.mjs`, `settlement.mjs`, `receipts.mjs`: `inheritedTerms(state, deal, show)` herda escopo, data real da venda, versão vigente de carreira, titular/pagador, vendedor e taxas configuradas no perfil vigente (HO05: `DJ Aimi`, `Jhow`, `DJ Keevin`), materializando termos apenas na primeira ação explícita; nunca presume 5%/10% fora de perfis configurados (validado no `seed()` técnico) nem atribui caixa/Fee Nine a artistas externos (`DJ Alexia`). | `pf-integrated.test.mjs` (`PF-C09`), `pf-integrated.browser.test.mjs` (`J1`, `J2`, `J3`, `J3b`) |
| **PF-C10** | Busca inteligente de profissionais reutilizada para destinatários de despesas e terceiros recebedores em Produção e Financeiro | `prototype/src/production-views.mjs`, `app.mjs`: substituição do `<select>` linear pelo seletor incremental `[data-receiver-picker]` em despesas e em `Outra pessoa recebe este pagamento` (Produção e Financeiro), reutilizando `searchPeople` (insensível a acentos, escalável para 300+ nomes, desambiguação de homônimos exibindo Pix/meio, opção explícita de destinatário avulso sem criar órfão, checkbox opcional `Salvar destinatário para reutilizar` e herança automática de Pix). | `pf-integrated.test.mjs` (`PF-C10` 300+ nomes, acentos, homônimos, avulso), `pf-integrated.browser.test.mjs` (`J1`, `J4`), `production.browser.test.mjs` |
| **PF-C11** | Simplificação de custos ordinários e tratamento de cachê integral / logística | `prototype/src/economics.mjs`, `r1-finance.mjs`: em Shows sem verba logística separada (`mode === 'fee'` ou `'client'`), despesas ordinárias entram como custo do Show (`'own'`) sem exigir classificação manual nem bloquear carreira/fechamento, mantendo categoria editável no Financeiro; em Shows com verba logística separada (`mode === 'breakdown' && logistics > 0`, ex.: Baile Horizonte), `Definir tipo` permanece ativo; UI exibe `Logística R$ 0,00` em `mode === 'fee'` preservando a invariante de domínio `budget === null`. | `pf-integrated.test.mjs` (`PF-C11`), `pf-integrated.browser.test.mjs` (`J1`), `settlement.test.mjs`, `pf-fix.browser.test.mjs` |
| **PF-L02** | Guarda obrigatória de versão do Pix divergente em `savePayment` | `prototype/src/production.mjs`: quando `!prior && payDetails.divergent`, exige `destinationVersion` presente **e** idêntico a `payDetails.version`, bloqueando gravação tanto na ausência quanto em versão obsoleta. | `pf-integrated.test.mjs` (`PF-L02`), `pf-fix.test.mjs`, `pf.test.mjs`, `production.test.mjs` |
| **PF-H06** | Microtexto da mesa de pagamentos e texto de desfazer Fee próprio | `prototype/src/r1-finance.mjs`, `settlement-views.mjs`: subtítulo da mesa alterado para `"Registre os valores já pagos ou acertados."`; texto de desfazer Fee próprio distingue explicitamente acerto interno sem estorno bancário. | `pf-integrated.test.mjs` (`PF-H06`), `pf-integrated.browser.test.mjs` (`J1`) |

---

## 2. Resultado das Três Jornadas Obrigatórias (Criadas pela UI Real)

Todas as apresentações abaixo foram criadas do zero pela interface real (`Novo Show` → confirmação comercial → `Produção` → `Financeiro`), **sem** `saveTerms`, injeção de estado ou atalhos artificiais:

### Jornada 1 — Show unitário Nine (`DJ Keevin` · `Festa da Faculdade · Keevin`)
- **Fluxo validado (`J1`):** Comercial (`Samyr`) cria Show em `Novo Show` (cachê integral `R$ 1.500,00`, parcelas `R$ 500,00` + `R$ 1.000,00`) e registra sinal `R$ 500,00` → Produção (`Fabio`) lança equipe (`R$ 150,00` + `R$ 200,00`) e despesas (`R$ 150,00` + `R$ 46,98` + `R$ 56,28` = **`R$ 603,26`**) usando busca inteligente C10 e entrega ao Financeiro → Financeiro (`Bruno`) confirma sinal (abate a 1ª parcela automaticamente com titular `Nine Shows` pré-preenchido), quita 2ª parcela (`R$ 1.000,00`) em 1 clique, ajusta Fee e Comissão para `5%` (`R$ 75,00` cada), confere **Resultado da carreira `R$ 746,74`** (`DJ Keevin R$ 373,37` + `Nine Music R$ 373,37`) sem nenhuma classificação inútil, quita os 9 itens (`R$ 1.425,00` saídas externas + `R$ 75,00` Fee próprio acertado), conclui fechamento e emite PDF válido (`%PDF-`).
- **Esforço financeiro pós-entrega:** 2 cliques para confirmar sinal (parcela e titular já sugeridos) + 1 clique na parcela final + 2 ajustes de alíquota (5%/5%) + 9 cliques diretos `Marcar pago` + 2 cliques para fechar/PDF. **Zero** redigitação de titularidade ou classificação desnecessária.

### Jornada 2 — Pacote interno+interno (`DJ Aimi` + `Jhow` · global `R$ 10.000,00`)
- **Fluxo validado (`J2`):** Comercial (`Samyr`) cria pacote global `R$ 10.000,00` (`4.000` + `6.000`) e confirma ambas via sinal `R$ 4.000,00` → Produção (`PH`) lança despesa exclusiva em `Jhow` (`R$ 300,00`) → Financeiro (`Bruno`) vê `Definir valor` na lista, abre `Definir valores dos Shows` uma única vez (`R$ 6.000,00` Aimi + `R$ 4.000,00` Jhow, sem exigir motivo obrigatório), confirma sinal e parcela final, distribui os recebimentos em **1 clique (`Distribuir recebimentos`)**, informa cachê integral de Aimi, quita e **fecha DJ Aimi + baixa PDF enquanto Jhow segue aberto com sua pendência exclusiva de `R$ 300,00`**; em seguida quita Jhow, conclui fechamento e baixa PDF de Jhow.
- **Resultado:** Zero duplicidade de depósitos; independência total entre apresentações do mesmo acordo.

### Jornada 3 — Pacote misto (`DJ Aimi` `R$ 5.000,00` Nine + `DJ Alexia` `R$ 8.000,00` Externa = `R$ 13.000,00`) + Variante Trânsito (`J3` e `J3b`)
- **Fluxo validado (`J3`):** Comercial (`Samyr`) cria pacote com valores individuais (`5.000` + `8.000` = `13.000`) e parcelas `4.000 / 4.000 / 5.000`, confirmando ambas via sinal `R$ 4.000,00` → Financeiro (`Bruno`) vê `DJ Alexia` como `Gestão externa`, registra recebimentos separados (`R$ 4.000,00` + `R$ 1.000,00` internos na Nine; `R$ 3.000,00` + `R$ 5.000,00` externos fora do caixa Nine) → Acordo comercial aparece **`Recebido integralmente` (`R$ 13.000,00`, saldo `R$ 0,00`)**, enquanto a linha de segregação exibe explicitamente **`Caixa Nine: R$ 5.000,00 · Recebido fora do caixa Nine: R$ 8.000,00`** → 1 clique em `Distribuir recebimentos` atribui `R$ 5.000,00` à Aimi e `R$ 8.000,00` à Alexia sem gerar pendência de titularidade → Aimi fecha com PDF válido **sem exigir fechamento da Alexia** (`"Este Show não exige fechamento financeiro da Nine."`).
- **Variante Trânsito (`J3b`):** Confirmação via contrato assinado; depósito de `R$ 7.000,00` no caixa Nine distribuído como `R$ 5.000,00` Aimi + `R$ 2.000,00` Alexia exibe explicitamente **`Valor de terceiros em trânsito no caixa Nine: R$ 2.000,00`** fora da receita própria e do saldo de Aimi.

---

## 3. Logs Reais dos Testes e Verificações

Todos os logs brutos foram salvos em `reviews/evidence/ux02b-pf-integrated/logs/`:

| Verificação | Resultado | Evidência / Log |
|---|---|---|
| **Determinismo 2× builds + LF + isolamento HO05** | **PASS** (SHA-256 idênticos nas 2 execuções, `0 CR`, `0` vazamentos HO05 no técnico) | [`build-determinism.log`](evidence/ux02b-pf-integrated/logs/build-determinism.log) |
| **Suíte unitária completa (`npm test`)** | **136 / 136 PASS** (`0` falhas, 15 arquivos) | [`unit.log`](evidence/ux02b-pf-integrated/logs/unit.log) |
| **Suíte de navegador completa (`npm run test:browser`)** | **115 / 115 PASS** (`0` falhas, 11 arquivos, incluindo `J1`, `J2`, `J3`, `J3b`, `J4`, Baile Horizonte e regressão integral) | [`browser.log`](evidence/ux02b-pf-integrated/logs/browser.log) |
| **Acessibilidade (`npm run test:a11y` — axe-core)** | **PASS — 0 violações** em `1440×900`, `1024×900`, `390×844` e `320×740` (incluindo `.draft-guard` C06) | [`a11y.log`](evidence/ux02b-pf-integrated/logs/a11y.log) |
| **Verificação programática de layout/overflow** | **9 / 9 PASS** (`overflow=false` em `1440×900`, `1366×680`, `1024×768`, `390×844`, `320×740`) | [`visual-layout-check.log`](evidence/ux02b-pf-integrated/logs/visual-layout-check.log) |

---

## 4. Evidências Visuais Inspecionadas

Todas as capturas foram salvas em `reviews/evidence/ux02b-pf-integrated/` e inspecionadas visualmente:

1. `01-c10-busca-destinatario-notebook.png` — Busca inteligente C10 de destinatário em Produção (`1366×680`), exibindo Pix do cadastro e opção de destinatário avulso.
2. `02-c06-protecao-rascunho-notebook.png` — Banner inline C06 (`Há alterações não salvas neste formulário`) fixo abaixo do cabeçalho do modal em `1366×680` com rodapé visível.
3. `03-j1-keevin-recebimentos-pos-sinal-notebook.png` — Jornada 1 (`DJ Keevin`): sinal `R$ 500,00` confirmado abatendo automaticamente a Parcela 1 (`Saldo R$ 0,00`) e liberando 1-clique na Parcela 2 (`R$ 1.000,00`).
4. `04-j1-keevin-pagamentos-746-notebook.png` — Jornada 1 (`DJ Keevin`): mesa de pagamentos com microtexto H06, `Logística R$ 0,00`, custos `R$ 603,26` sem classificação desnecessária, Fee/Comissão 5% (`R$ 75,00`) e Carreira `R$ 746,74` (`R$ 373,37` cada).
5. `05-j1-keevin-fechado-pdf-notebook.png` — Jornada 1 fechada em `1366×680` (`Pago registrado R$ 1.425,00` + `R$ 75,00 Fee próprio acertado`, `Ver demonstrativo PDF`).
6. `06-j1-keevin-fechado-mobile-390.png` — Jornada 1 fechada em mobile `390×844`, sem rolagem horizontal.
7. `07-j3-pacote-misto-segregacao-desktop.png` — Jornada 3 (`Festival Misto Aimi e Alexia`, `1440×900`): acordo quitado `R$ 13.000,00`, `Caixa Nine: R$ 5.000,00 · Recebido fora do caixa Nine: R$ 8.000,00` e lançamentos distribuídos.
8. `08-j2-pacote-definir-valores-notebook.png` — Jornada 2 (`Noite Dupla Global`, `1366×680`): modal `Definir valores dos Shows` com total negociado, escopo por artista, soma ao vivo e motivo opcional na 1ª definição.

---

## 5. Limitações e Pontos Preservados

- **`npm run test:pdf` (`pdfinfo`/`pdftotext`):** no ambiente Windows local não há binários `poppler-utils` (`pdfinfo`), motivo pelo qual o script CLI externo `settlement-pdf.mjs` retorna `ENOENT`; a geração real de bytes PDF (`%PDF-1.4`) e download no navegador foi verificada em `settlement.test.mjs`, `pf-fix.test.mjs` e `pf-integrated.browser.test.mjs` (`J1`, `J2`, `J3`).
- **Decisões abertas de RF-04 preservadas:** não foram criadas políticas contábeis novas, repasse automático de terceiros em trânsito, taxas presumidas para artistas externos, nem antecipação de UX-03B.
- **Homologação humana:** este relatório documenta exclusivamente validação técnica/automatizada; a aprovação operacional depende do ensaio humano abaixo.

---

## 6. Roteiro Humano Curto (Orientado a Tarefas)

Abra `prototype/offline/nine-shows-demo-ho05.html` diretamente no navegador (sem internet) e execute:

1. **Show novo do zero (DJ Keevin · R$ 1.500,00):**
   - No perfil **Samyr**, abra **Novo Show**, crie um Show para **DJ Keevin** com cachê integral `R$ 1.500,00`, parcelas de `R$ 500,00` e `R$ 1.000,00`, salve e informe o sinal de `R$ 500,00`.
   - No perfil **Fabio (Produção)**, lance equipe e despesas somando `R$ 603,26` usando a busca de destinatários (teste também tentar fechar o modal clicando fora ou em `Cancelar` no meio do preenchimento) e entregue ao Financeiro.
   - No perfil **Bruno (Financeiro)**, confirme o sinal (verifique que a 1ª parcela já fica recebida), marque a 2ª parcela como recebida em 1 clique, ajuste Fee e Comissão para `5%` (`R$ 75,00`), verifique o resultado da carreira (`R$ 746,74` / `R$ 373,37`), marque todos os itens pagos/acertados, conclua o fechamento e baixe o PDF.
2. **Pacote com dois artistas Nine (global `R$ 10.000,00`):**
   - Crie um pacote com **DJ Aimi** + **Jhow** com valor global de `R$ 10.000,00` e confirme ambos por sinal.
   - Lance uma despesa apenas no Show do **Jhow**.
   - No Financeiro, defina os valores individuais (`6.000` e `4.000`) uma única vez, confirme os recebimentos, clique em **Distribuir recebimentos**, informe o cachê da Aimi e **feche DJ Aimi com PDF** enquanto Jhow ainda tem sua despesa em aberto.
3. **Pacote misto (DJ Aimi `R$ 5.000,00` + DJ Alexia `R$ 8.000,00`):**
   - Crie o pacote de `R$ 13.000,00` com parcelas `4.000 / 4.000 / 5.000` e confirme ambas.
   - No Financeiro, registre `R$ 5.000,00` recebidos internamente na Nine e `R$ 8.000,00` recebidos fora do caixa Nine.
   - Confirme que o acordo zera o saldo (`R$ 0,00`), que o **Caixa Nine** mostra exatamente `R$ 5.000,00`, distribua em 1 clique e feche **DJ Aimi** sem precisar fechar **DJ Alexia**.

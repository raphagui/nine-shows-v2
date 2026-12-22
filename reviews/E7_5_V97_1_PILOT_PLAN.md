# V97.1 · Plano Preparatório do Piloto Pré-E8 (R08) e Pesquisa de Integrações Sem Custo (R14)

**Data:** 21/12/2026 BRT · **Branch:** `feature/e7-v96-ux-consolidation` · **Estado:** **PREPARATÓRIO — SEM ATIVAÇÃO, SEM DADOS REAIS E SEM IMPLANTAÇÃO.**

> [!IMPORTANT]
> Este documento prepara o futuro piloto controlado com participantes humanos da Nine Shows, incorporando a grafia oficial **Samir** (com `i`, corrigindo a grafia provisória "Samyr" da referência histórica `HO05`). **Nenhuma conta real foi criada, nenhum convite real foi enviado, nenhuma massa real foi importada e o laboratório habitual V93 permanece congelado na V88 até autorização expressa pós-revisão independente ChatGPT.**

---

## 1. Autoridade, Referência Nominal e Limites

- **Fontes consultadas:** `reviews/PROTOTYPE_E5_HOMOLOGACAO_OPERACIONAL.md` (HO05/HO06), `reviews/E7_5_V97_UX_CONSOLIDATION_REVIEW.md` (R08) e `reviews/E7_5_V97_1_PRE_E8_COVERAGE.md` (R09–R14).
- **Regra nominal obrigatória:** grafar sempre **Samir** (com `i`).
- **Separação estrita de ambientes:**
  - O seed padrão (`npm run db:seed`) permanece 100% sintético e determinístico (`Cecília`, `Renato`, `Elisa`, `Sol da Serra`, etc.), preservando toda a suíte de regressão automatizada.
  - A massa opcional de piloto (`scripts/seed-pilot.ts`) é **isolada, idempotente e desativada por padrão**: exige flag explícita `--confirm-synthetic-pilot`, variável de ambiente `E7_PILOT_PASSWORD` (jamais versionada em código/Git) e banco confirmado sintético (`assertSynthetic`).
- **O que permanece 100% FICTÍCIO no piloto:**
  - Clientes contratantes, telefones, e-mails, documentos fiscais (CPF/CNPJ), endereços, chaves Pix, contas bancárias, valores de shows, datas, comprovantes, contratos assinados e senhas de teste.
  - Nenhum dado bancário/Pix real, nenhum contato pessoal real, nenhuma foto, nenhum arquivo da 1.x e nenhuma integração real (Google Agenda, SMTP, R2, CEP externo).

---

## 2. Topologia Nominal Sugerida para Confirmação do Operador

### 2.1 Organizações e Equipes (fictícias/piloto)

| Organização | Equipe | Papel no piloto | Identidade emissora (LA07) |
|---|---|---|---|
| **Nine Shows** | **Equipe Nine** | Escritório principal · gestão, comercial, produção e financeiro Nine | Configurável em `/equipes` com CNPJ/endereço fictícios para testes de minuta/PDF |
| **Equipe Alexia (Parceira Externa)** | **Alexia Produções (Externa)** | Equipe externa autônoma para validar livros independentes (`S37`/`S76`), taxa Nine e repasses | Configurável independentemente, sem vínculo automático de caixa com a Nine |

### 2.2 Artistas e Parâmetros de Ensaio (a confirmar com operador antes da ativação)

| Artista | Gestão / Equipe | Cachê mínimo de referência (aviso não bloqueante) | Divisão de carreira de ensaio (sobre líquido · D04) | Riders padrão (Técnico + Camarim independentes) |
|---|---|---:|---|---|
| **DJ Aimi** | Equipe Nine | R$ 2.500,00 | DJ Aimi 60% · Bruno Cardoso 20% · Nine Music 20% | Técnico (som/palco/efeitos) e Camarim (bebidas/comidas) independentes conforme HO05 |
| **DJ Alexia** | Alexia Produções (Externa) | R$ 8.000,00 | **Fictícia para ensaio:** DJ Alexia 50% · GP da ZL 30% · Bruno Cardoso 20% | Técnico detalhado + Camarim artista/equipe conforme HO05 |
| **Jhow** | Equipe Nine | R$ 1.200,00 | Jhow 40% · Nine Music 50% · GP da ZL 10% | Técnico + Camarim conforme HO05 |
| **DJ Keevin** | Equipe Nine | R$ 1.000,00 | DJ Keevin 50% · Nine Music 50% | Técnico + Camarim conforme HO05 |

> [!NOTE]
> `Nine Music` e `GP da ZL` atuam apenas como beneficiários econômicos na regra de carreira — **não recebem conta nem login automático**. Taxas de Fee/Comissão são configuradas por show ou padrão do artista e permanecem editáveis (incluindo 0% ou isenção externa).

### 2.3 Pessoas, Contas de Teste e Vínculos (sem pressupor produtor fixo por artista)

> [!WARNING]
> Conforme diretriz R08 / V81, **não pressupor vínculo fixo ou exclusivo entre produtor e artista**: o produtor pode atuar sob demanda em qualquer show autorizado do escopo, e o sistema permite assunção/atribuição explícita por apresentação. A tabela abaixo propõe um ponto de partida para **confirmação expressa do operador** antes de qualquer carga.

| Nome de exibição | E-mail sintético sugerido (`.example`) | Conta de teste individual? | Papéis / escopos iniciais a confirmar |
|---|---|---|---|
| **Guilherme Duarte** | `guilherme.piloto@nine.example` | Sim (ADMIN Nine) | `ADMIN Nine` · visão global e gestão de equipes/contas/modelos |
| **Bruno Cardoso** | `bruno.piloto@nine.example` | Sim (ADMIN Nine) | `ADMIN Nine` · gestão comercial e financeira da Nine |
| **Samir** *(grafia oficial com `i`)* | `samir.piloto@nine.example` | Sim | `SELLER` (Equipe Nine · DJ Aimi, Jhow, DJ Keevin, DJ Alexia para venda Nine) |
| **Peterson** | `peterson.piloto@nine.example` | Sim | `SELLER` (Equipe Nine · DJ Aimi, Jhow, DJ Keevin) |
| **Matheus Alves** | `matheus.piloto@nine.example` | Sim | `MANAGER` + `PRODUCER` + `FINANCE` (Alexia Produções · DJ Alexia) |
| **PH** | `ph.piloto@nine.example` | Sim | `PRODUCER` (Equipe Nine · escopo sugerido Jhow + sob demanda conforme confirmação) |
| **Fabio** | `fabio.piloto@nine.example` | Sim | `PRODUCER` (Equipe Nine · escopo sugerido DJ Keevin + sob demanda conforme confirmação) |
| **Pizza** | `pizza.piloto@nine.example` | Sim | `PRODUCER` (Equipe Nine · escopo sugerido DJ Aimi + sob demanda conforme confirmação) |
| **Lourenço** | `lourenco.piloto@nine.example` | Sim (opcional) | `PRODUCER` eventual (DJ Aimi e DJ Keevin) — atuação em mídia não concede acesso financeiro |
| **Gertrudes** *(perfil fictício)* | `gertrudes.piloto@nine.example` | Sim (opcional) | `FINANCE` (Equipe Nine · delegação financeira sem papel de ADMIN) |
| **DJ Aimi / DJ Alexia / Jhow / DJ Keevin** | `*.artista.piloto@nine.example` | Sim (contas de ensaio) | `ARTIST` no respectivo artista (agenda própria, indisponibilidade, demonstrativo fechado) |

---

## 3. Cenários Fictícios Preparados no Conjunto Opcional do Piloto

1. **Show unitário comum (DJ Aimi · Equipe Nine):** valor fictício R$ 6.000,00 (cachê R$ 4.500 + logística R$ 1.500), sinal informado, prestação de contas com equipe/despesas, conferência financeira, Fee 10%, Comissão Samir 10%, divisão de carreira 60/20/20 e fechamento com PDF do Artista.
2. **Pacote multiartista na madrugada D+1 (Jhow + DJ Aimi · inspiração HO05):** venda única global fictícia R$ 13.000,00, data comercial 18/07/2027, DJ Aimi às 02:00 (D+1 em 19/07) e Jhow às 03:00 (D+1 em 19/07), cliente e local fictícios, atribuição econômica individual sem duplicar total ou recebimento.
3. **Show externo com dois livros independentes (`S37`/`S76` · DJ Alexia):** negociação com equipe externa Alexia Produções (Matheus Alves), valor fictício R$ 12.000,00, custódia e repasse entre livros, taxa Nine Shows declarada e conferida separadamente sem contaminar receitas Nine.
4. **Fluxo de duplicidade cega (`S66`/`S68`):** cliente fictício cadastrado por Samir com CNPJ fictício; Peterson tenta cadastrar mesmo documento -> bloqueio cego `409` -> solicita acesso ao ADMIN -> Bruno/Guilherme aprova em `/clientes`.
5. **Revisão financeira v1 → v2 e ajuste pós-entrega (`R03`):** show confirmado de DJ Keevin entregue por Fabio, com inclusão e remoção posterior de custo e reabertura/fechamento v2 auditado.
6. **Indisponibilidade e fila simulada Google Agenda (`LA09`):** bloqueio de data comercial pela conta de ensaio do artista + verificação na fila offline (`/relatos?tab=agenda`).

---

## 4. Checklist de Confirmação Obrigatória com o Operador (Antes de Qualquer Ativação)

Antes de executar `scripts/seed-pilot.ts` ou atualizar o laboratório habitual `V93`:

- [ ] Revisão independente ChatGPT favorável à entrega V97 + V97.1.
- [ ] Confirmação nominal final de participantes reais do piloto (Guilherme, Bruno, **Samir**, Peterson, produtores, etc.) e quais contas individuais devem ser provisionadas via link descartável (`/definir-senha`) versus senha fictícia de laboratório.
- [ ] Confirmação de escopos de artistas por produtor (evitando rigidez indevida) e por vendedor (incluindo venda Nine de DJ Alexia).
- [ ] Confirmação de quais parâmetros fictícios (valores, taxas de Fee/comissão, clientes fictícios) devem constar na rodada humana `HO06`.
- [ ] Backup validado do laboratório habitual `V93` + verificação de aplicação aditiva da migration `0014` preservando registros existentes.
- [ ] Decisão expressa de manter Google Agenda, SMTP e CEP em modo offline/simulado durante o piloto humano inicial.

---

## 5. Pesquisa de Integrações Reais Sem Custo Novo (R14 · Para Decisão Humana Futura)

> [!NOTE]
> **Nenhuma integração abaixo foi conectada, contratada ou chamada a partir do código V97.1.** O levantamento abaixo apoia exclusivamente a futura deliberação humana pré-E8.

| Capacidade | Estado atual V97.1 | Alternativas de custo zero / baixo custo avaliadas | Limites, privacidade e riscos | Recomendação para decisão humana |
|---|---|---|---|---|
| **CEP nacional + Municípios/UF (`R06`)** | Catálogo offline curado de 27 UFs + municípios + CEPs sintéticos de demonstração (fallback manual e exterior sempre livres) | **1) BrasilAPI (`/api/cep/v2`) + IBGE Localidades (JSON estático versionado no repo):** gratuitos, open-source, sem chave de API, fallback automático entre provedores.<br>**2) ViaCEP:** gratuito, sem chave, amplamente usado, porém sujeito a indisponibilidade eventual e sem SLA contratual.<br>**3) Base estática IBGE de 5.570 municípios embarcada (~450 KB gzip)** para autocomplete 100% offline sem latência nem risco de rede. | Serviços públicos de CEP podem rate-limitar ou ficar fora do ar; enviar CEP do cliente para terceiro exige revisão de privacidade (dado não-PII isolado, mas requer menção em política). Nunca bloquear formulário se API falhar. | **Aprovar na próxima janela:** embutir catálogo oficial IBGE dos 5.570 municípios (100% offline, custo R$ 0) + proxy server-side opcional para BrasilAPI/ViaCEP com timeout curto (2s) e fallback manual imediato. |
| **Google Agenda (`LA09`/`S11`)** | Fila local persistida (`CalendarSyncItem`), deduplicação por `dedupKey`, retry e revogação verificados em modo **`Não conectada · simulação local`** | **Google Calendar API v3 (OAuth 2.0 / Service Account no Google Cloud):** cota gratuita padrão de até **1.000.000 requisições/dia** (muito acima do volume Nine Shows). | Exige projeto Google Cloud da Nine, tela de consentimento OAuth (verificação Google se modo produção público, ou modo *Internal* se Google Workspace Nine), guarda criptografada de `refresh_token` em segredo de ambiente, política de revogação por artista/equipe e aceite de escopo mínimo (`calendar.events`). | **Deliberar antes da entrada em produção:** definir se o calendário será por artista sob Google Workspace da Nine (mais simples, sem verificação pública) ou OAuth individual por usuário. Contrato de adaptador e fila resiliente já estão prontos. |
| **E-mail transacional / Convites / Alertas (`R05`/`LA08`)** | `EMAIL_MOCK` restrito ao ADMIN Nine em laboratório + link descartável local (`/definir-senha?token=...`) sem envio real | **1) SMTP próprio do domínio Nine (Hostinger / Google Workspace):** incluso na hospedagem/plano atual (custo R$ 0 adicional), volume adequado para operação interna (~dezenas/dia).<br>**2) Resend / Brevo / Postmark (tiers gratuitos 100–300 e-mails/dia):** melhor entregabilidade e DKIM/SPF pronto. | Requer SPF/DKIM/DMARC configurados no domínio `ninemusic.com.br`, política de conteúdo mínimo (nunca enviar valores/Pix/senhas por e-mail — já respeitado em `safeEmailSummary`), e decisão de preferências/frequência de envio. | **Para o piloto:** continuar sem SMTP real (link descartável entregue diretamente pelo ADMIN). **Para E8:** conectar SMTP institucional da Nine ou Resend gratuito com domínio autenticado. |
| **Armazenamento privado de documentos (`LA05`)** | Storage privado local fora da pasta pública (`.private-storage` / volume persistente Hostinger), SHA-256 + ACL canônica | **1) Disco privado persistente no próprio servidor Hostinger + backup verificado** (custo R$ 0 adicional, já validado em `backup-restore-check.mjs`).<br>**2) Cloudflare R2 (tier gratuito permanente: 10 GB storage + zero egress fee)** via API S3-compatível. | Disco local exige rotina automática de backup offsite em produção; Cloudflare R2 exige cadastro de cartão para ativar a conta (mesmo dentro do free tier de 10 GB) e gestão de chaves S3. | **Para o piloto:** manter storage privado local na Hostinger com backup validado. **Para E8:** deliberar Cloudflare R2 (com zero egress) se volume de PDFs/comprovantes ultrapassar cota local ou exigir redundância multi-região. |

# Cenários e provas de consistência

**Candidatos conceituais 2.0, não executados na 2.0.** Evidência parcial de comportamento 1.x não valida o cenário integral. Origem: [caderno v0.1](https://github.com/raphagui/nine-music-shows/blob/7adb7796a6542d6b953ae1e59a073c4249676df7/docs/NINE_SHOWS_2_0_CADERNO_MESTRE.md). Para cada cenário, evoluir com entrada, papel, ação, efeito esperado, correção, acesso, relatório, evidência e status (conceitual / verificado em protótipo / verificado tecnicamente / homologado). Não tratar exemplo hipotético como política econômica. Manter IDs estáveis; não apagar cenários superados, marcar substituição.

## 6. Provas de consistência (hipóteses sintéticas, não política aprovada)
S01 pacote Nine 12.000, recebimento único 12.000 na Nine, valores explicitamente atribuídos Joe 7.000, Kevin 5.000. Custos diretos 1.000/500, compartilhado 1.000 registrado uma vez e alocado 600/400, Fee 700/500, comissão 350/250. Bases 4.350/3.350. Total: custos 2.500 + Fee 1.200 + comissão 600 + carreira 7.700 = 12.000. Cada carreira distribui 100% da própria base, incluindo Nine Music se devida. Nenhuma destinação comprova pagamento. Não impedir o fechamento de Kevin por uma pendência exclusiva de Joe, salvo dependência comum.
S02 misto: venda 12.000 = Joe 7.000 + parceiro 5.000, 7.000 recebidos Nine, 5.000 recebidos parceiro. Fee de 500 devido pelo parceiro à Nine, ainda não pago. Volume intermediado 12.000, caixa recebido Nine 7.000, externo 5.000, recebível Fee 500 separado (não aumenta venda nem caixa). Se transferir 500 depois, caixa Nine aumenta e obrigação reduz, não duplicar bruto. Definir responsabilidade por pagar comissão/custo antes de distribuir; pagamento externo não vira receita Nine.
S03 logística: 10.000 bruto, 3.000 cachê original, 7.000 logística prevista, 6.000 real. Fee e comissão 10% cada sobre bruto → base restante 2.000; ambos sobre cachê original → 3.400; ambos sobre cachê ajustado 4.000, se sobra validamente destinada ao cachê → 3.200. Exemplos assumem toda receita disponível ao acordo e nenhum outro destino; não aplicar se sobra pertence a contratante/terceiro. Definir destinação antes de cálculo.
S04 erro de baixa 1.500 registrado, banco mostra 150: invalidar/corrigir registro e realocar 150 auditavelmente, sem movimento bancário fictício; se 1.500 realmente pago, registrar diferença/devolução/compensação quando real e autorizada. UX Ctrl+Z para erro de registro/rascunho, não para apagar pagamento real.
S05 sinal declarado, não encontrado: preservar evidência/estado comercial, alertar e encaminhar conferência; política de confirmação, suspensão ou cancelamento a definir.
S06 mudança de data de evento em pacote após sinal e contrato: manter IDs, revisar agenda de cada artista, documento e custos afetados; preservar recebimento. Se apenas horário muda e não afeta obrigação, não invalidar financeiro.
S07 cancelamento parcial após pagamento: alocação de multa/reembolso depende de termos, pagar/devolver é fato separado.
S08 custo compartilhado descoberto após carreira paga: apurar diferença, responsabilidade e regularização sem apagar pagamento.
S09 dois editores simultâneos: detectar conflito, preservar rascunho, mostrar diferença; idempotência impede duplicar custo/baixa.
S10 acesso parceiro: vendedor em duas organizações não acessa caixa/carreira alheios por simples mudança de filtro; testar API, busca, exportações, anexos e relatórios.
S11 falha Agenda/e-mail após salvar: venda preservada, estado de sincronização e retry sem duplicação.
S12 pacote sem valor individual acordado: total comercial conhecido, alocação por artista pendente; permitir operação não dependente e impedir apenas distribuição/indicador que exigem alocação; registrar regra acordada.
S13 arredondamento: rateios somam exatamente centavos do custo e carreira; método determinístico e transparente a validar.

## Relação com evidências 1.x e lacunas (01/12/2026)
Os IDs abaixo são os mesmos do caderno original; não confundir cenários A–L do legado nem rótulos trocados no ZIP. Fonte E-IDs: [DISCOVERY_REVIEW](../discovery/DISCOVERY_REVIEW.md). Todos ainda conceituais na 2.0.
| ID | Evidência relacionada / limite | Prova futura mínima |
|---|---|---|
| S01 | E-027/check5 relato de fechamento conjunto, 2 closures/8 payables, sem net pré-alocação; não prova independência | 7.000/5.000, custos 1.600/900, Fee 700/500, comissão 350/250, carreira 4.350/3.350; irmão apto fecha sem pendência exclusiva alheia; consolidado 12.000 sem duplicar |
| S02 | E-021/022 e histórico F; #872 caminho individual misto condicionado, não prova cenário integral | Acordo 12.000, caixa Nine 7.000, externo 5.000, Fee 500 devido e depois pago; atribuir devedor e não duplicar bruto |
| S03 | E-028/check6 confirma base bruta relatada; alternativas não executadas | Custos reais 6.000, bruto 10.000, bases 10.000/3.000/4.000 quando destinação válida; carreira 2.000/3.400/3.200 sob premissas canônicas; bases independentes e déficit/destino |
| S04 | E-015/016/029 relacionados; reserva Fee/recibo não equivalem a pagamento comum | Erro 1.500 vs 150 e 1.500 de fato pago; auditoria/relatório antes/depois, não criar movimento fictício |
| S05 | E-018/019 preparação sinal; não prova política de não localizado | Declaração preservada, sem caixa; agenda/gastos e prazo conforme D01, regularização legítima |
| S06 | E-006/020/024 relacionados, não teste de mudança após sinal/contrato | Mudar data e depois só horário; preservar IDs/recibos, revisar efeitos, agenda atualizada |
| S07 | E-022/024 relacionados a cancelado, sem prova de reembolso parcial | Cancelar um após pagamento; apurar multa/reembolso e dependências comuns, histórico e saldo, irmão apto |
| S08 | Nenhuma nova prova integral | Custo tardio compartilhado após carreira paga, apurar responsabilidade e diferença, manter snapshot e pagamento |
| S09 | Histórico H/D concorrência e idempotência parcial; não regularização Fee | Dois editores em mesma revisão e retry, preservar rascunho e não duplicar pagamento/custo |
| S10 | E-012/024/025; mapa 1.x e guardas não equivalem a isolamento multiempresa | Mesmo vendedor duas empresas; negar caixa alheio por API/busca/export/anexo/relatório |
| S11 | E-026/031 relacionados; limpeza Google não é falha após salvar venda | Venda persiste, Agenda/e-mail falha, retry sem evento/envio duplicado |
| S12 | E-021/027 relacionados | Acordo 12.000 sem valores individuais; receber/operar permitido conforme autorização; distribuição/indicador por artista pendente; não inventar alocação |
| S13 | Sem prova nova de arredondamento; E-027 não substitui | Exemplo 100 centavos por três partes iguais: 34/33/33 conforme critério determinístico a decidir, soma exata e reproduzível; repetir para carreira e custo |

## Novos casos candidatos (IDs novos; não substituir os anteriores)
S14 custo manual/obrigação de R$ 200 lançada por engano, zero pago; Financeiro autorizado corrige/cancela com motivo, preserva histórico, alocação e saldo ajustados; se já houver pagamento parcial, não anula saída, apura regularização. D05; E-017.
S15 migração de Acordo com duas apresentações, uma Produção compartilhada, um custo de R$ 100 rateado 60/40, recebimento 1.000, obrigação aberta e reserva Fee anulada. Prévia rejeita migrar irmão isolado; grupo completo preserva IDs/alocações/reversões e autoridade de escrita única, saldo por obrigação/empresa e documentos/hash. Repetir import sem duplicar. D08.
S16 falha durante transição: antes de liberar escrita, restauração/staging sem alteração de fatos; após 2.0 receber pagamento real de 150, impedir rollback cego e dupla escrita; recuperar/regularizar preservando movimento. Google/e-mail/job pendente sem replay duplicado. D08/S11.
S17 evento que política determina exigir contrato formal, sem sinal ou com sinal declarado; registrar venda e evidência financeira real independente, confirmar compromisso firme apenas pela base legítima definida, documento revisável e assinatura não simulada; comparar evento sem obrigação formal. D01.
S18 obrigação válida de 500, pagamento parcial 200 antes de fechamento, segundo 300 posteriormente; alocar exatamente 500, distinguir adiantamento sem obrigação confirmada, permitir continuidade das demais ações, demonstrativo econômico e quitação separados conforme D05. Nenhum pagamento inferido de simples destinação. D04/D05.

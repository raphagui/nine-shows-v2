# Nine Shows 2.0 · E5 / P03

Em 04/12/2026, o laboratório experimental P03 concluiu a verificação técnica dos eixos A–E. A homologação humana integrada R2/R3/P03 e a avaliação especializada da RF-04 seguem pendentes.

## Versões e autoridade

- Branch de entrega `prototype/e5-p03-financial-settlement`, criada da P02-R3 `544f226ec4e7ff35f387783fe267972e6ff79050`. Código, roteiro e testes finais em `a1b3ded206e524029c68530f6a775932f3007309`. O HEAD da branch acrescenta este checkpoint, o relatório e as evidências. [Branch](https://github.com/raphagui/nine-shows-v2/tree/prototype/e5-p03-financial-settlement)
- A fundação `docs/preproduction-foundation` registra a autorização experimental e a missão no commit `c8ead85a57bb560a25963818f0fd1300d00aa1e6`. A PR #1 pertence à fundação. E4 e o portão E6 permanecem abertos. [Missão A–E](https://github.com/raphagui/nine-shows-v2/blob/c8ead85a57bb560a25963818f0fd1300d00aa1e6/reviews/PROTOTYPE_P03_MISSION.md) · [PR #1](https://github.com/raphagui/nine-shows-v2/pull/1)

## Entrega verificável

- Em **Financeiro → Artistas → Carregar exemplos P03**, Noite de Veredas permite conferir cachê, logística, custos, Fee, comissão e carreira. O Show de R$ 10.000 fechou com R$ 5.300 de carreira. O PDF da Luna apresenta R$ 3.180 de participação própria. Circuito Cedro demonstra depósito único de R$ 5.000, atribuições de R$ 3.500 e R$ 1.500 e quitação individual. [HTML](../prototype/offline/nine-shows-p03.html) · [PDF](../reviews/evidence/p03/demonstrativo-artista.pdf)
- A R3 foi reexecutada com 48 testes de domínio, 60 de navegador e 104 avaliações axe. A P03 passou em 63 de domínio e 64 de navegador. As 196 avaliações axe em quatro larguras não reportaram violações e registraram itens inconclusivos. Os quatro controles visuais de Agenda/Comercial foram idênticos pixel a pixel. [Relatório técnico](../reviews/PROTOTYPE_P03_RESULT.md) · [Evidências](../reviews/evidence/p03/)
- Node.js 24.22.3 LTS. HTML autônomo de 474.000 bytes reproduzido byte a byte. PDF próprio e amostra longa de cinco páginas verificados. O Chromium Cloud bloqueou a abertura direta por `file://`. O ensaio com rede desativada carregou os mesmos bytes em memória, persistiu a sessão e baixou o PDF. [Build e hashes](../reviews/evidence/p03/build.log)
- As simulações de titularidade, percentuais, pagamentos externos e constituição de direitos servem à homologação. RF-04 continua aberta para déficit, excedentes, mudanças de destino, regularização e titularidade real. A decisão D06.5 preserva a independência de custos e fechamentos por Show.

## Próxima ação

Revisar independentemente o diff R3→P03. Operador, Produção e Financeiro devem executar o roteiro consolidado em equipamento próprio, verificar abertura local, toque e clipboard, comparar esforço com o Excel e registrar o aceite ou as correções. O Financeiro deve validar as políticas ainda abertas antes de congelar o fluxo. [Roteiro de homologação](../prototype/README.md)

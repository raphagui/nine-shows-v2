# E6.5 | Provas Hostinger — V38
17/12/2026 BRT. Execução experimental autorizada pelo operador ("pode prosseguir" após V37), apenas dois bancos sintéticos e cópia CLI privada. Não é homologação E5, aprovação E6/E7 ou produção.

## Baseline e execução
- Fundação antes do trabalho: 5e3a59ffa614f64f5cdd448b4f85fe439c740ed0; main 9b99f04eb30b12ae07ab43750d5ba652643a6a49; PR #1 aberta. Candidato V37: lab/e6-hostinger-local-socket @ 74a8c4466021dfa72452ac36288a3da2c541803b, base V25 f7c12aff798b9b56474cf3a386eab69024e55b36. HEAD final da branch: dc3a96a352e6b749bd5b2821e28a9b8bf4fe68be, 7 à frente/0 atrás de V25, cinco arquivos (README, config, database, migrations, recovery).
- Host: Cloud Enterprise, app temporária já existente, Node 24.24.0, Prisma 7.10.1 fixado, MariaDB 12.3.4-MariaDB-log; socket Unix comprovado V37, identidade/grants e constraints verificadas por operação. 8 sites habilitados, 9 bancos (dois do laboratório), env web vazio, SSH desligado antes e depois; janelas temporárias com finally. Cópias cli-v37, cli-v38 e cli-v38r privadas 0700, dependências V25 reaproveitadas por link interno; arquivos de env 0600. Não houve reinstalação, alteração de senha, contratação, redeploy, acesso a bancos legados, cron permanente ou integração externa.
- Conferidos hashes Git das fontes/migrations e lockfile; execução serial com limites de tempo, sem carga. Primeira pré-checagem adicional exit 1 antes de iniciar; checagem seguinte baseada nos hashes recuperados do GitHub passou, sem divergência encontrada. Não atribuir causa não demonstrada.
- Dois ajustes focais durante execução, sem mudar schema, lockfile ou guardas: ce566deba161a0570e8a3dbd808b9ce7c6c4e78b (importação CommonJS de @prisma/get-platform: exportação nomeada ESM não disponível); dc3a96a352e6b749bd5b2821e28a9b8bf4fe68be (mariadb-dump exit 7, diagnóstico unknown variable connect-timeout=3; retirada da opção do arquivo compartilhado de clientes, timeout do subprocesso de 60s mantido). Primeiro backup incompleto, arquivo vazio preservado, sem importar. Cópias novas mantêm versões anteriores. 297/297 testes de provisionamento passaram em cli-v38 e cli-v38r; correções conferidas por Git blob SHA e node --check.
 
## Matriz host (recorte V17-B)
| Prova | Resultado | Limitação |
|---|---|---|
| V01 | Favorável básico anterior: build Node24/Next e resposta web V22/V23; CLI Node24 e lockfile V33/V38 | Comando exato web npm ci vs npm install e restart autenticado não reconciliados |
| V02 | Aprovada a prova nativa focal: engine oficial verificado, generate, deploy inicial e aditivo, repetição, status, diff, histórico/checksums e DDL | Sem schema definitivo ou capacidade de produção |
| V03 | Favorável mecanismo focal: rollback, FK/CHECK, idempotência, 3 esperas de lock, fechamento/edição nas duas ordens, centavos | Não prova políticas completas D01–D09, papéis ou pacote multi-escopo |
| V04 | Parcial: negação padrão web V23, CLI por socket e identidade/grants exclusivos | Autenticação HTTP/headers, autorização de produto e isolamento entre processos do mesmo UID não comprovados no host |
| V05 | Favorável consumidor mock: 4 eventos, 3 recibos, retry/erro/resposta incerta e replay 0 | Execução manual UTC; agendador hPanel e integrações reais não executados |
| V06 | Favorável geração técnica: 3 PDFs privados, v1 preservada, hashes conferidos após restore | Inspeção visual/texto não realizada (pdfinfo/pdftotext indisponíveis); não é contrato real/editor/validade jurídica |
| V07 | Favorável backup lógico + objetos e restore exclusivo com contagem/centavos/hash/DDL/objetos idênticos; repetição recusada | Não prova importação real 1.x, recuperação sob escrita concorrente ou SLA |
| V08 | Parcial: métricas iniciais V33 e tempos focais de operações | Sem métricas atuais granulares, teste de carga não realizado, sem p95/pool medido ou garantia de capacidade |
| V09 | Favorável compatibilidade de cliente original após expansão e escrita posterior, fonte/snapshot independentes | Não executado restart/rollback da Web App no hPanel; não é recuperação de produção |

## Evidências observadas
- Engine oficial em https://binaries.prisma.sh/all_commits/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/debian-openssl-1.1.x/ ; HTTP 200 nos 3 downloads; SHA256 comprimido/descomprimido OK, versão coincide, ENGINE_EXIT=0 às 16:53 UTC. Não houve bypass de checksum; 403 histórico não se reproduziu.
- PDF: 29 ms, contrato v1 2582 bytes SHA256 cb6a27ff0de8bfa85e8aa90d2e473d8a21d77c2c8f8919a01ac37f60211a1098; v2 2612 bytes SHA256 7e05daa90dc6c813cd382b6cff74179fdfc5146bef15aa7998ce37b7222232f1; demonstrativo 2608 bytes SHA256 90fa7f5266870ad6740c2333338ce4752986e6732d4f511618e36a3566875aef. Mesmos hashes na restauração. Sem inspeção visual.
- Initial e expand: generate exit 0; cada etapa migrate deploy duas vezes, status e diff exit 0; migration inicial 202612160001_initial checksum cb89a53226a508f6c51315b058fcdaa1df222d643233b9b49d69a61bf544435a; expansão 202612160002_expand checksum bfe6b34eb2678a76f0c112b604184840688e744c695ca6a1ca47ef7b71cbf7fd. Seis tabelas incluindo histórico Prisma; DDL final verificado (LabShow 2dced47cb8718c0cd56a624c2a394a52029cc8faf2f3202af714568c2b3ff16b; LabPayment e5bbdf3e1add61b56356c70c5cd88989c757c370e9abd783f0b3c81f32097616; LabOutbox fe0b8333b1faf73211c6624c807a0098503f93779f23f007170c270e65a733a6). Código confere histórico anterior, fatos e repetição sem alteração. V02 lacuna de migration nativa anterior resolvida neste recorte.
- Transactions exit 0: rollback true, pagamentos 2, 100003 centavos, lockWaits 3; assert de replay da mesma intenção, divergência de valor, FK/CHECK e revisão obsoleta, duas conexões distintas e visibilidade antes do commit.
- Cron-seed e cron-proof exit 0 em UTC 16:56:48, 4 eventos (3 enviados, 1 falha definitiva), 3 recibos e replay 0; receptor fictício no mesmo schema com commit separado, não serviços reais.
- Backup capture-v38-r1 exit 0, 63 ms, restore exit 0, 77 ms (amostra mínima, não RTO). Manifesto SHA256 89872e6047adc3bfe348f1cfa8f0ff1dc19cf262ef6ab1d7b373e3a8bd3f942f, capturado 2026-12-17T16:58:43.569Z. Contagens LabIdentity=1, LabOutbox=4, LabPayment=2, LabReceipt=3, LabShow=3, _prisma_migrations=2; centavos 100003; hash de linhas 445c6489589ee33935e721ef6372958cb32333eae8165745d2d504a2c3c048ff; 3 objetos restaurados com hashes iguais. Hash do manifesto veio do log de captura, não apenas da leitura do destino. Segunda tentativa de restore recusada antes de escrita: banco_deve_estar_vazio.
- Rollback-write/check exit 0, cliente gerado antes da expansão (hash client.ts igual entre cópias), lê fato posterior de 1 centavo, replay sem duplicar. Conferência final fonte: 3 pagamentos, 100004 centavos, 1 fato posterior, 0 jobs pendentes; restore: 2 pagamentos, 100003 centavos, 0 fatos posteriores, 0 jobs pendentes. Históricos e DDL final conferidos nos dois. Diferença de 1 centavo é o fato proposital após a captura, não perda dentro do snapshot.
 
## Inventário de evidência privada
Logs reais no nine-lab-private, não publicados com segredos ou dados. SHA256 observados no host:
| Log | SHA256 |
|---|---|
| engine-v38.log | ea977e7c10c8e1e269de3db29a159215fab821ca13014b6a7c2456b969b36d4f |
| proof-v38.log | 0c516bb0ff5e617ea8b7f2fcc938efdf8c8cfdb98d0409a9e4cd0077763f7de2 |
| proof-v38b.log | df0dc34ee45a10f21052470325c5e549ac07546346a940bdd6ab236474ab62c2 |
| proof-v38c.log | 6a1bcba252ffcd5551667947840287a53b9a65721928de453e9529e9d1cbd02a |
| proof-v38r.log | ab299ddd90b72dbb7a564594300288a387cadd7aa4797b87bdfafc3512ddccfa |
Relatório reproduz evidência sanitizada observada; logs brutos permanecem no host. Não limpar fontes, logs, snapshot, cópias ou bancos sem autorização.
 
## Parecer
Favorável manter Node24 + Next/React/TypeScript + Prisma/MariaDB em monólito modular como candidatos preferenciais, usar socket Unix no laboratório observado (não generalizar UID/caminho), PDFKit como candidato inicial. Não contratar outros recursos com base nesta amostra. Próximo ciclo: consolidar E6.1–5 e matriz, verificar lacunas proporcionais de HTTP, scheduler, PDF visual e recursos/restart sem transformar em bloqueios automáticos; cruzar E5/HO06, decisões e roadmap, separar requisitos de implantação futura, propor portão E6 e E7 por jornadas verticais. Nenhum aceite definitivo ou alteração na versão 1.x. Autorização V17-B cobre as provas sintéticas restantes dentro dos limites; não autoriza alteração produtiva, carga sem métricas atuais, dados reais, integração externa, merge ou E7.

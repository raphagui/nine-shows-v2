# Laboratório local E6.5

Provas descartáveis do [plano E6.5][plan]. Os comandos usam exclusivamente as fixtures deste diretório. A API local aceita identidades de teste pelo cabeçalho `X-Lab-Actor`. Execute-a em loopback e com as duas instâncias MariaDB descartáveis do roteiro.

## Reproduzir as provas

Use Linux, Node.js **24.24.0**, Docker local, Bash, `curl`, `rg`, Chromium, fonte Liberation Sans e Poppler (`pdfinfo`, `pdftotext` e `pdffonts`). O arquivo [.node-version](.node-version) fixa a versão ensaiada. A imagem MariaDB em [database.sh](database.sh) é fixada por versão e digest. Os contêineres `nine-e65-source` e `nine-e65-restore` devem estar livres para este ensaio. As portas locais são 33300 para a API e 33306/33308 para o banco e a restauração.

```bash
cd lab/e6
./exercise.sh
```

Informe `LAB_DOCKER_SOCKET=/run/codex-docker/docker.sock` se esse for o socket do Docker local. Informe `LAB_CHROMIUM_PATH` se o executável Chromium estiver fora de `/usr/lib/chromium/chromium`. O Playwright usa esse executável com sandbox ativo. Informe `LAB_PDF_FONT` se a fonte Liberation Sans estiver em outro caminho. O ensaio inicia e encerra os contêineres que cria. Bancos ficam em armazenamento volátil dos contêineres e os objetos e arquivos temporários do laboratório ficam em `.run/`.

O roteiro executa `npm ci --ignore-scripts`, geração do cliente Prisma com os componentes empacotados, builds de produção r1/r2, `tsc --noEmit`, `node --test`, jobs UTC, exportação/importação, restauração e promoção com rollback. As duas migrações SQL são aplicadas por `database.sh migrate` em instâncias locais do MariaDB. O comando separado `npm run migrate` invoca Prisma Migrate e depende do motor nativo oficial. A geração somente do cliente usa `PRISMA_SCHEMA_ENGINE_BINARY=/usr/bin/false` para falhar imediatamente caso o processo tente usar esse motor.

Os jobs isolados usam `TZ=UTC npm run job -- <modo>` com os modos `ok`, `uncertain`, `fail-once` e `always-fail`. As execuções da suíte passam os modos diretamente ao processo Node e registram os resultados dos simuladores locais.

O [relatório consolidado](../../discovery/E6_LOCAL_VALIDATION_REPORT.md) indica os critérios exercitados e os limites de cada prova. Os [logs brutos e artefatos](../../discovery/evidence/e6-local/) incluem amostras de PDFs, conteúdo extraído e hashes.

[plan]: https://github.com/raphagui/nine-shows-v2/blob/2342c4573e53cf4f9d08762eb76c1d8c87fa7549/discovery/E6_VALIDATION_PLAN.md

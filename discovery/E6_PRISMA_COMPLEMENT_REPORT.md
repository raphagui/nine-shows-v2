# Nine Shows 2.0 | V14 — migração nativa Prisma e MariaDB

**Resultado: bloqueado no acesso ao checksum do motor oficial.** Em 16/12/2026, a única tentativa de V14 obteve HTTP 403 na conexão HTTPS via proxy para `binaries.prisma.sh`. O `curl` registrou `http_connect=403`, `http_code=000` e saída `22`. O 403 foi observado na conexão com o proxy, antes de uma resposta HTTP do servidor do Prisma. A prova foi encerrada nesse ponto, conforme a autorização. [Log V14](evidence/e6-prisma-complement/prisma-engine.log) · [Plano autorizado](https://github.com/raphagui/nine-shows-v2/blob/6b81fe2594da63cd678bc65045977b8471621433/discovery/E6_VALIDATION_PLAN.md#v14--missão-complementar-local-e-preparação-da-hospedagem-16122026-brt).

## Escopo e ambiente

- Branch exclusiva `lab/e6-prisma-migrate`, filha direta de `9a2744cda60f592571490439cbff4f63b17d36cd`, o HEAD de `lab/e6-feasibility` na abertura. Fundação consultada em `6b81fe2594da63cd678bc65045977b8471621433`. A PR #1, da fundação para `main`, estava aberta. [Refs na abertura](evidence/e6-prisma-complement/refs-before.tsv) · [AGENTS](https://github.com/raphagui/nine-shows-v2/blob/6b81fe2594da63cd678bc65045977b8471621433/AGENTS.md) · [CURRENT_STATE](https://github.com/raphagui/nine-shows-v2/blob/6b81fe2594da63cd678bc65045977b8471621433/docs/CURRENT_STATE.md) · [INDEX](https://github.com/raphagui/nine-shows-v2/blob/6b81fe2594da63cd678bc65045977b8471621433/docs/INDEX.md).
- Checkout descartável no ambiente local do executor, Debian 13 Linux x86_64, Node.js 24.22.3, npm 11.19.1, OpenSSL 3.5.7. O lockfile fixa Prisma 7.10.1 e o commit de engine `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`. O alvo `debian-openssl-3.0.x` e a URL do checksum comprimido coincidem com os da tentativa anterior. Versões Prisma e MariaDB 12.3.4 são referências da base. Nesta rodada, a execução do Prisma e a inicialização do MariaDB ficaram pendentes. [Lockfile](../lab/e6/package-lock.json) · [Log anterior da migração nativa](evidence/e6-local/prisma-migrate-native.log).
- A política HTTP restrita estava aplicada, com observações atuais, e `binaries.prisma.sh` estava ausente da lista efetiva de destinos permitidos. A checagem usou o proxy e a verificação TLS do ambiente. Após a primeira resposta, o procedimento parou antes do download do binário. A rodada se limitou à verificação local do pré-requisito e ao registro das evidências.

## Resultados

| Item | Estado na V14 |
|---|---|
| Motor oficial e SHA-256 | **Bloqueado.** O endereço publicado para `schema-engine.gz.sha256` foi consultado uma vez. Obtenção do motor e comparação dos hashes pendentes. |
| Geração convencional do Prisma Client | **Pendente nesta rodada.** O cliente foi exercitado na rodada anterior, com a geração descrita naquele relatório. |
| DDL inicial e aditivo via `prisma migrate deploy` | **Pendente.** Nenhum banco foi aberto e nenhum DDL foi aplicado nesta rodada. As migrations da base seguem versionadas. |
| `_prisma_migrations`, checksums, status e repetição | **Pendente.** A prova requer uma aplicação real da primeira migração e da expansão pelo CLI nativo. |
| Consistência estrutural, constraints, leitura pela versão anterior e preservação dos fatos | **Pendente para o fluxo nativo.** A evidência local de V02 e V09 por aplicação de SQL segue registrada no relatório original. |

A revisão estática da base confirmou que a expansão acrescenta `Show.labNote VARCHAR(40) NULL` e que esse campo fica fora do modelo `Show` da versão anterior. Essa diferença é esperada na comparação após a expansão. Os `CHECK` e as chaves estrangeiras da migração inicial também precisam ser conferidos no MariaDB. `migrate deploy` aplica migrações pendentes. A detecção de divergências exige uma comparação separada. O bloqueio mantém V02 parcial e a validação de hospedagem fora desta rodada. [Migração inicial](../lab/e6/prisma/migrations/202612160001_initial/migration.sql) · [Expansão](../lab/e6/prisma/migrations/202612160002_expand/migration.sql) · [Schema da base](../lab/e6/prisma/schema.prisma) · [Relatório anterior](E6_LOCAL_VALIDATION_REPORT.md) · [Referência do Prisma](https://www.prisma.io/docs/cli/v7/migrate/deploy).

## Reprodução e continuidade

Na raiz de um checkout descartável da branch V14, com Bash, Node/npm, `curl` e `openssl`, execute o roteiro abaixo. Ele deriva a versão do lockfile, consulta o checksum oficial e termina em caso de falha. Se o acesso regular estiver disponível, também baixa o motor e compara SHA-256 das versões comprimida e descomprimida. Esses passos posteriores ficaram pendentes na execução registrada. O script usa um diretório temporário local e o remove na saída. [Script](../lab/e6/v14/check-engine.sh) · [SHA-256 dos arquivos da entrega](evidence/e6-prisma-complement/SHA256SUMS).

```bash
bash -n lab/e6/v14/check-engine.sh
set -o pipefail
lab/e6/v14/check-engine.sh 2>&1 | tee prisma-engine-repro.log
```

A retomada depende de uma máquina local descartável com acesso regular ao domínio oficial e checksum verificável. Após esse pré-requisito, o recorte é rodar `npm ci` e `prisma generate` convencionais com o lockfile da base, apontar o CLI para MariaDB 12.3.4 descartável e confirmar banco vazio. Em uma cópia temporária das migrações, disponibilizar somente `202612160001_initial` e o lock de migrações, aplicar com `prisma migrate deploy` e gravar fatos sintéticos com o cliente gerado. Depois copiar `202612160002_expand` para o mesmo diretório, aplicar a expansão via `prisma migrate deploy`, repetir o comando e conferir `prisma migrate status` e as duas linhas de `_prisma_migrations` com datas de conclusão, ausência de rollback e checksums dos arquivos. Comparar a leitura dos fatos pela versão anterior antes e depois, usar `migrate diff` para a comparação suportada pelo Prisma e inspecionar o DDL efetivo, incluindo coluna aditiva, índices e constraints, com `SHOW CREATE TABLE` e `information_schema`. O script de verificação publicado cobre a etapa observada do download.

A evidência de V14 está em `discovery/evidence/e6-prisma-complement/`. A publicação é exclusiva da branch `lab/e6-prisma-migrate`. O HEAD pode ser conferido com `git ls-remote origin refs/heads/lab/e6-prisma-migrate`. [Diff desde a base](https://github.com/raphagui/nine-shows-v2/compare/9a2744cda60f592571490439cbff4f63b17d36cd...lab%2Fe6-prisma-migrate).

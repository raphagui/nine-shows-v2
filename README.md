# Nine Shows 2.0

Fundação E7.0 para ensaio local com dados fictícios. Consulte a [missão](reviews/E7_0_FOUNDATION_MISSION.md) e o [checkpoint](docs/CURRENT_STATE.md).

## Execução local

Com Node 24 LTS (veja `.nvmrc`), npm e Docker disponíveis:

```sh
npm ci
npm run db:local
npm run db:migrate
npm run build
npm start
```

Abra http://127.0.0.1:3000. A instalação local cria credenciais aleatórias em `.env.local` e publica o MariaDB apenas em loopback. O wrapper valida banco, usuário, versão, hostname e sinalização do ensaio antes de executar DDL. O boot da aplicação não executa migrations. `npm run db:stop` pausa o contêiner local.

Quando o download oficial do schema engine ou checksum estiver indisponível, `npm run db:verify-ddl` ensaia as mesmas duas migrations SQL em um banco descartável vazio. O ensaio registra seus próprios checksums e histórico. Para retomar Prisma Migrate, use um alvo novo, separado da instância do ensaio. A geração do Prisma Client TypeScript usa o gerador oficial fixado no lockfile, independente do schema engine nativo.

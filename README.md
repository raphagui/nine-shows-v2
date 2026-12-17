# Nine Shows 2.0

Fundação E7.0 para uso local com dados fictícios. Consulte a [missão](reviews/E7_0_FOUNDATION_MISSION.md), o [checkpoint](docs/CURRENT_STATE.md) e o [relatório](reviews/E7_0_FOUNDATION_REPORT.md).

## Execução local

Use Node 24 LTS (veja `.nvmrc`), npm e Docker. Os comandos abaixo criam um banco descartável em loopback e executam a aplicação em http://127.0.0.1:3000.

```sh
npm ci
npm run db:local
npm run db:migrate
npm run db:seed
npm run build
npm start
```

As contas fictícias são `admin@nine.example`, `vendedor@nine.example` e `ext-vendas@nine.example`. Use a senha `E7_FIXTURE_PASSWORD` gerada em `.env.local`. O banco e as contas de ensaio têm senhas aleatórias por instalação. Um novo seed preserva alterações e revogações existentes.

Os scripts de banco verificam sinalização do ensaio, nome, servidor, usuário e versão antes de executar DDL ou gravar o seed. O boot da aplicação não executa migrations. `npm run db:stop` pausa o contêiner local. Se precisar mudar a porta web, ajuste `E7_ORIGIN` no arquivo local e passe a porta a `npm start -- --port`.

Se o checksum oficial do schema engine estiver inacessível, `npm run db:verify-ddl` ensaia as duas migrations SQL em uma instalação descartável vazia. É possível continuar com seed, build e testes nesse alvo. O ensaio usa histórico e checksums próprios. Execute Prisma Migrate nativo em uma instância vazia separada quando o acesso ao engine for restabelecido. O gerador oficial do Prisma Client TypeScript é fixado no lockfile e funciona independentemente do schema engine.

## Verificação local

```sh
npm run lint
npm run typecheck
npm run test:unit
npx playwright install chromium
npm run test:web
```

`test:web` requer o build, as contas fictícias e o MariaDB local. Ele inicia e reinicia o servidor de teste, valida HTTP e navegador, e grava cadastros novos de ensaio. Para um Chromium já instalado, use `E7_CHROMIUM` com o caminho do executável. Para registrar capturas, indique uma pasta com `E7_SCREENSHOTS`. Confira o [roteiro de avaliação](reviews/evidence/e7-0/ROTEIRO.md) para os percursos por papel.

## Candidato de homologação V43 (não implantado)

Branch isolada derivada de 4854ec3. R01 adiciona revisões de vínculos e carteiras; R02 distingue conta ativa de vínculo ativo. A migration aditiva 202612170003_access_revision não altera as duas anteriores. Os testes novos e alterados ainda precisam ser executados, inclusive o Prisma Migrate nativo. O modo local permanece padrão. O modo experimental Hostinger exige explicitamente E7_SYNTHETIC=yes e E7_HOSTINGER_HOMOLOGATION=yes, banco e usuário dedicados E7_DB_NAME/E7_DB_USER, senha forte privada E7_DB_PASSWORD e origem HTTPS E7_ORIGIN do app efetivo. O alvo é restrito ao banco reservado nine_e7_hom, com usuário ninee7hom, prefixo da conta e socket local observado na V38; o código valida o caminho, identidade, constraints e grants. Não reutilizar V38, 1.x ou dados reais. Não inserir credenciais no Git ou arquivo de distribuição. Não publicar antes do teste privado de build, migration nativa, seed, acesso/HTTPS, R01/R02 e proteção da prévia; não desativar checksum. Esta nota não constitui evidência de testes.

V45: senha do banco de homologação aceita entre 32 e 128 caracteres alfanuméricos, preservando a exigência de diversidade, maiúsculas, minúsculas e números. O teste HTTP privado usa um destino loopback explícito separado da origem HTTPS efetiva (cookies Secure e validação de Origin continuam ativos). Nenhum fallback de rede ou teste browser por HTTP público.

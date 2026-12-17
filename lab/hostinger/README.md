# V37 · alternativa local Hostinger (experimental)

Esta branch preserva V25 e adapta somente o transporte do CLI para o socket Unix observado `/var/lib/mysql/mysql.sock`. A identidade do servidor, versão, banco/usuário, grants, constraints e estado vazio/pronto continuam exigidos. O caminho e proprietários dos diretórios/socket são fixados ao laboratório comprovado; não há fallback TCP nem resolução DNS. O campo histórico `V17_DB_ACCESS=loopback-approved` nos envs V34 é preservado como autorização de acesso exclusivamente local, sem reutilização de TCP nesta branch. Prisma Migrate usa `socket` na URL; os clientes nativos usam `protocol=SOCKET`. O TLS estrito V36 fica preservado em branch alternativa para TCP; `tls=false` em socket Unix não significa conexão de rede sem criptografia. Não generalizar UID/caminho para produção. 

A cópia privada `cli-v37` foi criada no host sem sobrescrever V25, reutilizando suas dependências instaladas por link interno e sem novo npm ci; quatro fontes conferidas por Git blob SHA, sintaxe e 297 testes passaram, ambos preflights reais passaram. Os procedimentos de engine, geração, migrations, backup/restore e demais ensaios continuam condicionados à autorização V17-B e validação efetiva. O ZIP/manifesto V25 abaixo são históricos, não correspondem a esta branch; não os republicar como V37, não redeploy web. As referências de transporte TCP/TLS e comandos históricos abaixo não substituem a política de socket desta branch. Consultar V37 na fundação para o checkpoint vivo.

---

# Nine Shows 2.0 | V25 · compatibilidade do CLI privado

**Não implantar novamente a Web App.** Esta revisão deriva do V17-A publicado em `5e9cc40b12aadf8a1a34e603ca8903d17af6c02e`. O ZIP original e os logs V17-A continuam históricos; o código web implantado em V22 permanece intocado. O contrato abaixo vale para a cópia CLI privada corrigida.

Pacote experimental para revisão antes do upload. Base `4a28de10898d7b9fabb72451ef1f2c799fcb476c`, branch `lab/e6-hostinger-ready`, plano em `16641cebbf9ccdf49f65c54d5f3a98f281828e99`. Node 24, Next 16.5.2, React 19.3.1, TypeScript 7.0.2, Prisma e adapter MariaDB 7.10.1, conector 3.5.4 e PDFKit 0.21.0. O lockfile deriva de E6.5 e conserva as versões e o override Effect 3.22.6. Playwright e dependências de tipagem do renderizador anterior saíram do recorte. O adaptador e o CLI usam o mesmo conector MariaDB.

## Antes de qualquer instalação na hospedagem

A V17-A prepara a entrega. A V17-B requer autorização própria para provisionamento e provas. Na primeira conta Cloud Enterprise, confirme slot, custo zero incremental, endereço temporário exclusivo, diretório e processo isolados, HTTPS obrigatório antes de ativar acesso, proteção contra tentativas na borda, Node 24 efetivo e caminho de execução privada para CLI e cron. Verifique em leitura o isolamento efetivo dos sites existentes e a possibilidade de guardar arquivos sob diretórios privados fora da árvore web. Pare se um desses pré-requisitos faltar ou se a configuração tiver de afetar outros sites. Considere banco, CLI, carga e cron somente após autorização para cada etapa prevista. O endereço temporário por si só é público.

### Instalação do ZIP e prova HTTP (referência histórica V17-A; não repetir na revisão V25)

1. No ensaio histórico V17-A, confira o SHA-256 do ZIP com `sha256sum -c nine-shows-v17a-hostinger.zip.sha256` ao lado do arquivo. Descompacte em um diretório descartável para conferir `MANIFEST.json` e executar `sha256sum -c SHA256SUMS` a partir da raiz extraída. O ZIP contém `package.json` na raiz.
2. Na prova autorizada, use a opção de aplicativo Next.js por upload ZIP do hPanel no site temporário novo. Selecione Node 24, raiz do ZIP, instalação `npm ci --ignore-scripts --include=dev`, build `npm run build` e início `npm start`. O `.npmrc` também indica ignorar scripts de instalação. Confirme nos logs o comando aplicado, o lockfile, o Node e a porta atribuída pelo provedor. Configure o lançamento pelo mecanismo Next.js do provedor com a porta que ele injeta em `PORT`. Se o painel exigir outra forma de startup ou não respeitar os requisitos de instalação e isolamento, interrompa e registre a divergência antes de habilitar acesso.
3. Faça o primeiro build **sem env de banco nem HTTP**. Ele usa apenas o Next e arquivos do pacote. Nenhum motor Prisma ou cliente gerado é necessário nesta etapa. Em ambiente isolado autorizado, confirme `GET /` em 200 com texto público mínimo, `GET /prova` em 503 sem configuração e ausência das rotas de laboratório antigas e administrativas.
4. Em env privado de runtime configure `V17_HTTP_USER` com 4–40 letras ASCII, números, traço ou sublinhado e `V17_HTTP_SECRET` com 64 hexadecimais minúsculos de alta entropia (`openssl rand -hex 32` em terminal privado). Reinicie somente o site experimental. Pelo HTTPS do endereço experimental use a caixa de credenciais do navegador ou um cliente que leia o segredo de armazenamento privado. Confira `/prova` em 401 sem credencial, com credencial inválida ou com o cabeçalho antigo, 200 apenas com credencial válida, `Cache-Control: private, no-store`, `Vary: Authorization` e 405 para POST. Após acesso autorizado, teste novamente sem credencial. Confirme redirecionamento/recusa de HTTP, encaminhamento de Authorization e ausência desse cabeçalho nos logs do provedor. Rode o smoke em loopback com `npm run smoke` na estação de execução após cada build.
5. O servidor só tem a página pública e a prova protegida. Os PDFs e os procedimentos de banco ficam em terminal privado. O runtime web recebe unicamente as credenciais web e a seleção de versão pertinentes. Use outro diretório de trabalho para o CLI. Banco e cron funcionam sem app web em execução. O ensaio usa um par descartável de Basic Auth de alta entropia sob TLS, com rotação no encerramento e sem cadastro público. Cada versão mostra seu identificador somente após autorização.

### Ambientes e segredos

| Contexto | Configuração |
|---|---|
| Build | Node 24.x, npm, `NEXT_TELEMETRY_DISABLED=1` opcional. O padrão `V17_BUILD_RELEASE=r1` compila para `.next`. Com `r2`, use `.next-r2`. |
| Runtime HTTP | `PORT` do provedor, `V17_BUILD_RELEASE` igual ao build inicializado, `V17_HTTP_USER` e `V17_HTTP_SECRET` apenas em configuração privada de runtime. |
| CLI de arquivos e motor | Node 24, pacote instalado por lockfile, `V17_PRIVATE_DIR` absoluto, exclusivo e fora do diretório da app e de qualquer docroot; dono efetivo e permissões 0700. Motor requer Bash, curl, gzip, OpenSSL compatível e ferramentas GNU de coreutils. Instale e rode em terminal com acesso regular ao domínio oficial do Prisma. |
| CLI de banco | Além do diretório privado, em arquivo de ambiente independente modo 0600 ou cofre de env, use as variáveis abaixo. Restauração e fonte usam arquivos e diretórios diferentes. |
| Cron | As configurações privadas da fonte, `TZ=UTC`, caminho absoluto para Node 24 e para a cópia CLI. O hPanel pode executar cron com PATH e env distintos. |

| Variável de banco | Valor exigido |
|---|---|
| `V17_SCOPE` | `nine-shows-v17a-synthetic` |
| `V17_DB_ROLE` | `source` ou `restore` conforme o arquivo privado |
| `V17_INSTALLATION_ID` | 32 hexadecimais minúsculos gerados para este ensaio (`openssl rand -hex 16`). O mesmo identificador liga a captura fonte ao destino. |
| `V17_DB_NAME` | `nine_v2_lab` para fonte, `nine_v2_rest` para recuperação. Os dois aceitam prefixo do hPanel no formato `u<dígitos>_`. |
| `V17_DB_USER` | `ninev2lab` ou `ninev2rest`, respectivamente, com o mesmo prefixo do nome do banco. Usuários distintos e dedicados. |
| `V17_DB_SECRET` | Uma senha distinta por alvo, exatamente 48 caracteres ASCII alfanuméricos, maiúsculas/minúsculas/números e diversidade mínima de 16 caracteres. Gerar em gerenciador de senhas confiável ou com `generateDbSecret()` no módulo privado `cli/provisioning.mjs`, baseado em `crypto.randomInt`. Nunca imprimir em logs, enviar ao chat ou Git, ou passar em linha de comando. |
| `V17_DB_ACCESS` | `loopback-approved` após confirmar o caminho privado. Implementado para TCP `127.0.0.1` exclusivamente. |
| `V17_DB_PORT` | Porta TCP local confirmada, 3306 por padrão. Deve coincidir com a porta reportada pelo MariaDB. |
| `V17_DB_SERVER`, `V17_DB_VERSION` | Valores confirmados de `@@hostname` e `VERSION()`, inclusive o sufixo MariaDB. A referência da base é 12.3.4. Registre e revise qualquer divergência de versão antes de continuar. |

Em consulta somente leitura autorizada, obtenha `DATABASE()`, `CURRENT_USER()`, `VERSION()`, `@@hostname`, `@@port` e confira `SHOW GRANTS` no banco próprio, os dois bancos vazios e os grants estritamente limitados a cada schema. O guardião exige sublinhados escapados no grant do schema para limitar o escopo ao nome literal. O único grant global aceito é USAGE sem opção de conceder privilégios. Não relaxe a validação por incompatibilidade de nomes, grants, acesso ou terminal do hPanel. Se a conta exigir outro caminho de banco, TLS obrigatório ou túnel, reavalie o pacote antes de rodar. Registre TLS observado em loopback e preserve o resultado. Guarde os segredos fora do conteúdo publicado, do shell history e da linha de comando. Os logs do CLI imprimem resultados resumidos e códigos de erro. Trate SQL, manifestos de recuperação e PDFs como objetos privados mesmo com dados sintéticos.

## Provas privadas futuras

Nos exemplos, execute na cópia CLI do pacote e carregue exclusivamente o env privado do papel indicado. Use um shell separado por papel e URLs de teste dedicadas. Rode cada etapa uma vez, veja seu resultado e inspecione a causa antes de repetir uma prova interrompida. O CLI usa um lock operacional por banco, valida identidade, versão, grants e tabelas antes do comando e usa dois slots no pool Prisma mais uma conexão de verificação. Os comandos de concorrência usam duas transações em conexões distintas. Mantenha somente uma operação CLI por alvo. Em falha parcial de DDL/importação, preserve o resultado e reserve um banco novo autorizado após revisão. A ferramenta jamais tenta apagar ou recriar o banco.

### V02 e V03 · Prisma nativo, transações e concorrência

1. Após `npm ci --ignore-scripts --include=dev`, execute `bash scripts/engine.sh` somente onde o acesso regular a `binaries.prisma.sh` já estiver disponível. O roteiro deriva commit e plataforma dos componentes Prisma fixados, consulta o checksum comprimido primeiro, faz uma única tentativa por arquivo e verifica SHA-256 comprimido e descomprimido e a versão efetiva do binário. Em 403, origem indisponível ou checksum divergente, encerre a prova nativa e preserve a evidência higienizada. A V14 registrou CONNECT 403 no ambiente anterior.
2. Execute `npm run lab -- generate` na cópia CLI e `npm run lab -- preflight-source` com o env fonte. Use uma cópia de trabalho privada e preserve o cliente gerado pela versão inicial para a leitura após expansão.
3. `npm run lab -- initial` disponibiliza somente a migration inicial em diretório temporário privado, usa `prisma migrate deploy` nativo, insere o identificador da instalação, repete o deploy, verifica status, checksums e histórico nativo, compara schema por `migrate diff` e confere DDL do MariaDB. `verify-initial` exige o mesmo histórico antes de repetir a checagem. Qualquer divergência devolve erro. Não aplique SQL manual nesse banco.
4. `npm run lab -- transactions` exercita falha antes do commit com rollback de fato e outbox, FK e CHECK, duas intenções simultâneas com a mesma chave, conflito de valor, centavos inteiros precisos (30.001 + 70.002 = 100.003), e as duas ordens de disputa entre fechamento e edição. Execute uma vez sobre a origem já migrada e ainda sem fixtures.
5. `npm run lab -- expand` só prossegue com migration inicial íntegra e fato gravado. Aplica a coluna anulável por deploy nativo, compara fatos e histórico antes/depois, reaplica sem pendências, confronta o schema expandido e o DDL efetivo. `verify-expanded` revalida uma expansão já aplicada. Compare a leitura dos fatos pelo cliente gerado antes da expansão. Checksums das migrations e hashes de DDL saem no log. O diff do Prisma é complementado com checks de FK, índices e CHECK em `SHOW CREATE TABLE`.

### V05 e V06 · Cron e PDFs

- Execute `npm run lab -- cron-seed` uma vez na fonte. Para o ensaio manual de concorrência, `TZ=UTC npm run lab -- cron-proof` inicia dois consumidores com `SKIP LOCKED` e comprova retry de erro e resposta incerta, limite de três tentativas, três recibos fictícios únicos e repetição sem efeito. O receptor é apenas uma tabela privada, com commit separado. Para também verificar o agendador, programe um job temporário no hPanel antes de esgotar a fila manualmente. Se necessário, use uma nova origem de ensaio autorizada com suas fixtures preparadas. Desabilite o job ao final da janela autorizada.
- Exemplo de entrada cron para o operador adaptar na etapa autorizada. Crie um script de execução modo 0700 fora da árvore web. Use os caminhos efetivos confirmados para o terminal da conta, env privado confiável e logs protegidos. Verifique UTC, a saída observável e a execução terminável. O job trata no máximo oito itens por disparo. Sobreposição de processos é recusada pelo lock de operação, e os dois consumidores da prova manual são internos a um único processo.
  ```bash
  #!/usr/bin/env bash
  set -euo pipefail
  umask 077
  set -a
  . /caminho/privado/fonte.env
  set +a
  export TZ=UTC
  cd /caminho/privado/copia-cli
  exec timeout 40s /caminho/confirmado/node cli/lab.mjs cron
  ```
- `npm run lab -- pdf` em diretório privado novo gera contrato fictício v1/v2 e demonstrativo fictício, duas páginas cada. Usa fontes padrão PDF Helvetica e dados fictícios, com acentos em português e sem binário de navegador. Verifique visualmente no leitor da estação, incluindo cabeçalho, paginação, condições técnicas e espaçamento, e extraia texto com ferramenta da estação se disponível. Compare hash do contrato v1 preservado após gerar v2. Não publique os objetos ou tente abrir a pasta mediante URL. Um diretório de objetos já existente é preservado. A emissão trabalha em arquivos temporários e publica cada objeto sem sobrescrita.
- Escopo da prova de acesso V04 é a credencial web do experimento e a privacidade dos objetos. Papéis, revogação e acesso por objeto do laboratório local permanecem na evidência E6.5, fora da superfície web da V17-A.

### V07 e V09 · Recuperação lógica, reinício e retorno de versão

1. Suspenda o cron e mantenha a fonte em repouso. Depois da migração aditiva e dos arquivos, rode `npm run lab -- backup captura1`. O cliente oficial `mariadb-dump` captura somente o schema próprio, em SQL lógico, e o script copia PDFs privados. Ele registra ponto UTC, inventário, hashes, contagens e soma de pagamentos em centavos. A pasta `capture-captura1` fica no diretório privado. Arquive o SHA-256 impresso do manifesto em registro separado da cópia. A fonte continua sendo a única origem de gravação.
2. Em shell com o env **restore** e diretório privado distinto, confirme `npm run lab -- preflight-restore`. Com `mariadb` da linha compatível disponível e acesso privado a uma cópia confiável da captura, rode `npm run lab -- restore /caminho/privado/capture-captura1 SHA256_DO_MANIFESTO`. O alvo deve estar vazio. O script importa SQL com opção de arquivo local desabilitada, verifica migrações, DDL, contagens, centavos e hashes de linhas e objetos. A recuperação não agenda cron, acessa integrações ou altera a fonte. Repita o comando somente como prova negativa de recusa de destino ocupado. Meça duração, instante capturado e fatos posteriores ao snapshot explicitamente.
3. Preserve r1 e sua configuração. Compile r2 com `V17_BUILD_RELEASE=r2 npm run build` e suba a versão correspondente exclusivamente no app experimental, na janela futura aprovada e após a expansão. Confirme a resposta autenticada r2. Na fonte execute `npm run lab -- rollback-write`, que registra um novo fato de 1 centavo e usa a coluna aditiva. O destino restaurado anterior permanece no ponto capturado.
4. Pare r2 e reinicie a versão r1 preservada, no mesmo app experimental, com `V17_BUILD_RELEASE=r1`. Sem migração reversa, confirme a resposta autenticada r1. Na cópia CLI que preserva o cliente gerado contra o schema inicial, execute `npm run lab -- rollback-check`. Ela verifica o histórico expandido, três fatos totalizando 100.004 centavos, leitura do novo fato e replay idempotente pela versão anterior do cliente. Registre o intervalo de interrupção, o fato ausente no snapshot mais antigo e o estado final da fonte. Retorno de artefato da app e restauração lógica isolada são provas independentes.

### V08 · Recursos e interrupção

Uma instância web e pool de até três conexões do CLI. Operações administrativas seriais e fora de HTTP. Monitore app e sites existentes na conta antes de começar. Só execute smoke moderado se tiver visibilidade de métricas e CPU inicial até 60% e RAM até 70%. Máximo de 20 leituras, até duas simultâneas, sem carga durante build, restore ou jobs. Interrompa ao primeiro erro, impacto em site existente, CPU acima de 70%, RAM acima de 75%, violação de isolamento ou custo imprevisto. Com métricas indisponíveis, restrinja-se à prova funcional serial. Registre versões de build, app, CLI e MariaDB, métricas e latências efetivas e condições de interrupção. Preserve evidências e suspenda apenas app e cron experimentais. Limpeza depende de inventário e autorização específica.

## Reproduzir o ZIP privado V25 (não enviar ao fluxo Web App)

Antes de qualquer uso, execute `node scripts/test-provisioning.mjs`; não precisa de dependências nem banco. O pacote completo conserva fontes web por compatibilidade de estrutura/lockfile, mas deve ser extraído exclusivamente em uma cópia CLI fora de todos os docroots. Não use o ZIP V25 para redeploy. A comprovação independente do caminho privado e da proteção dos segredos permanece condição de provisionamento.

A partir de `lab/hostinger`, com Python 3, crie em pasta externa existente. A lista permitida no script inclui somente fontes, scripts, migrations, configuração estática e documentação. O ZIP inclui inventário com SHA-256 de cada fonte e `SHA256SUMS` interno. O checksum externo cobre o ZIP integral. As datas das entradas são fixas para reproduzir bytes idênticos.

```bash
python3 scripts/package.py /caminho/para/nine-shows-v25-private-cli.zip
python3 scripts/package.py --verify /caminho/para/nine-shows-v25-private-cli.zip
```

Referências do plano: [V17](https://github.com/raphagui/nine-shows-v2/blob/16641cebbf9ccdf49f65c54d5f3a98f281828e99/discovery/E6_VALIDATION_PLAN.md#v17--preparação-de-pacote-hospedável-e-ensaio-controlado-16122026-brt), [E6.5 local](https://github.com/raphagui/nine-shows-v2/blob/9a2744cda60f592571490439cbff4f63b17d36cd/discovery/E6_LOCAL_VALIDATION_REPORT.md), [V14](https://github.com/raphagui/nine-shows-v2/blob/4a28de10898d7b9fabb72451ef1f2c799fcb476c/discovery/E6_PRISMA_COMPLEMENT_REPORT.md).

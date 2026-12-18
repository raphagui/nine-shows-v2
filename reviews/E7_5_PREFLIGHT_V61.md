# Preflight técnico V48 e rollback local — âncora V61 (E7.5)

> [!IMPORTANT]
> Documento preparatório exclusivamente local. **Nenhuma operação** foi executada em Hostinger, SSH, DNS, Cloudflare R2, SMTP, Google Agenda, cron ou dados reais. Publicação experimental (`V61+` / `E8`) exige decisão humana específica após revisão do candidato.

## 1. Matriz de compatibilidade e limites observados
| Componente | Versão testada localmente | Limite / nota para ambiente V48 |
|---|---|---|
| Node.js | `24.22.3` (`>=24.22.3 <25`) | Confirmar disponibilidade exata Node 24 LTS no painel Hostinger antes do upload. |
| Next.js | `16.5.3` (App Router / Turbopack) | Rotas dinâmicas (`force-dynamic`); requer `npm run generate && npm run build` no alvo ou artifact compatível. |
| Prisma ORM / Adapter | `7.10.1` (`@prisma/adapter-mariadb`) | Driver TS sem engine binário nativo; reduz risco de incompatibilidade glibc/OpenSSL. |
| MariaDB | `12.3.4` (descartável local) | Validar versão exata, `utf8mb4`, `CHECK` constraints (`errno 4025`) e `FOREIGN KEY` no banco futuro isolado. |
| Playwright / Axe | Somente `devDependencies` | Não instalar em produção; `npm audit --omit=dev` avalia apenas runtime. |

## 2. Variáveis de ambiente obrigatórias (fora do Git / `.env`)
- `DATABASE_URL` ou parâmetros `E7_DB_HOST`, `E7_DB_PORT`, `E7_DB_USER`, `E7_DB_PASSWORD`, `E7_DB_NAME` (apontando para banco **exclusivo e isolado** do 2.0, jamais ao banco 1.x).
- `E7_ORIGIN` (HTTPS canônico do ambiente de homologação, sem barra final; define `Secure` cookie e validação CSRF `Origin`).
- `E7_STORAGE_DIR` (diretório privado persistente fora da pasta pública, ou adapter R2 futuro em E8).
- `E7_FIXTURE_PASSWORD` (somente laboratório sintético — **não usar em produção**).
- Nenhum segredo, senha, token, chave Pix ou dump SQL deve ser incluído no repositório ou no ZIP candidato.

## 3. Sequência de preflight (somente após autorização V61+/E8)
1. Confirmar checksum `archiveSha256` e `contentTreeSha256` do `candidate-manifest.json`.
2. Provisionar banco MariaDB isolado (nunca compartilhar escrita com 1.x) e backup lógico inicial vazio.
3. Configurar variáveis no painel seguro (sem `.env` no ZIP) e volume privado de storage com permissão restrita (`0700`/`0600`).
4. Executar `npm ci --omit=dev` (ou build com devDeps e prune posterior), `npm run generate`, `npm run build`.
5. Executar migrations aditivas `0001..0009` em banco vazio (`prisma migrate deploy` / `db:migrate`) e conferir `db:status`.
6. Validar sub-rotas protegidas (`GET /api/foundation/me` → `401`, cabeçalhos `no-store`, `Cookie Secure/HttpOnly/SameSite=Strict`, upload/download privado e ausência de SMTP real).
7. Nunca habilitar dados reais, Google Agenda, R2 real, SMTP real ou cron antes da aprovação específica de E8.

## 4. Procedimento de reversão / rollback (ancorado V61)
- **Antes de novas escritas reais na 2.0**: interromper processo Node da 2.0, preservar logs e storage para diagnóstico, restaurar dump anterior/descartar staging e manter operação integralmente na 1.x (sem impacto no domínio `shows.ninemusic.com.br`).
- **Após eventuais escritas reais na 2.0**: **não restaurar backup cegamente** (evita perda silenciosa de fatos). Colocar aplicação em modo leitura/manutenção, executar dump lógico + manifesto SHA-256 do storage atual (`scripts/backup-restore-check.mjs`), reconciliar fatos novos e decidir avanço corretivo ou transposição auditada.
- **Falha de arquivo privado (missing/truncated)**: nunca sobrescrever a origem; restaurar do backup secundário para diretório temporário, validar `byteSize` + `sha256` de 100% dos registros `PrivateDocument` e só então promover atomicamente.

## 5. Bloqueios reais pendentes para E8
- Decisão de infraestrutura real/hospedagem isolada (`V48`/`V61`) e acesso HTTPS dedicado.
- Homologação humana agrupada (`R2.1`, `HO06`, revisão jurídica de contratos e validação por setor).
- Política de e-mail real (fornecedor SMTP/SPF/DKIM, frequência, preferências de canal) — atualmente **apenas `EMAIL_MOCK` local**.
- Política D08 com gestão (corte gradual vs único, Shows 2027, compatibilidade de senha, exportador read-only 1.x).
- Avaliação formal de segurança, privacidade/LGPD e capacidade de carga em ambiente equivalente ao real (testes locais **não certificam** produção).

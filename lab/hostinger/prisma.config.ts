import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: process.env.V17_MIGRATIONS_PATH ?? 'prisma/migrations' },
  ...(process.env.V17_PRISMA_URL ? { datasource: { url: process.env.V17_PRISMA_URL } } : {}),
});

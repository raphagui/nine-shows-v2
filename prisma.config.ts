import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(process.env.E7_PRISMA_URL ? { datasource: { url: process.env.E7_PRISMA_URL } } : {}),
});

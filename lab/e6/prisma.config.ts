import { defineConfig } from 'prisma/config';
import { databaseUrl } from './lib/database-env.ts';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: databaseUrl() },
});

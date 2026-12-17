import internals from '@prisma/internals';
import { createRequire } from 'node:module';
const { PrismaClientTsGenerator } = createRequire(import.meta.url)('@prisma/client-generator-ts');

const implementation = new PrismaClientTsGenerator();
const generator = await internals.getGenerator({
  schemaPath: 'prisma/schema.prisma',
  registry: { 'prisma-client': { type: 'in-process', generator: implementation } },
  cliCommand: 'generate',
});
try {
  await generator.generate();
  console.log('Prisma Client gerado na versão 7.10.1 (compilador TypeScript do Prisma, sem engine nativo).');
} finally {
  generator.stop();
}

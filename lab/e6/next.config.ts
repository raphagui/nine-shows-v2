import type { NextConfig } from 'next';

const release = process.env.LAB_BUILD === 'r2' ? 'r2' : 'r1';

export default {
  distDir: release === 'r2' ? '.next-r2' : '.next',
  env: { NEXT_PUBLIC_LAB_RELEASE: release },
  poweredByHeader: false,
  outputFileTracingExcludes: { '/*': ['./.run/**/*'] },
  serverExternalPackages: ['@prisma/adapter-mariadb', 'pdfkit'],
  experimental: { cpus: 2 },
} satisfies NextConfig;

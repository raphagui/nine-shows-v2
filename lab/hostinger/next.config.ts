import type { NextConfig } from 'next';

const release = process.env.V17_BUILD_RELEASE ?? 'r1';
if (release !== 'r1' && release !== 'r2') throw new Error('V17_BUILD_RELEASE inválido');

export default {
  distDir: release === 'r2' ? '.next-r2' : '.next',
  env: { V17_COMPILED_RELEASE: release },
  poweredByHeader: false,
  experimental: { cpus: 2 },
} satisfies NextConfig;

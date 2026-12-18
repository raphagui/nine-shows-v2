/**
 * Empacotamento reprodutível do candidato local E7.5 (sem .env, segredos, storage, build ou evidências pesadas).
 * NÃO faz upload, SSH, deploy ou acesso à Hostinger.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const repoRoot = resolve(process.cwd());
const outDir = resolve(process.env.E7_CANDIDATE_OUT?.trim() || join(repoRoot, '.candidate-out'));
const stageDir = join(outDir, 'stage');
const zipPath = join(outDir, 'nine-shows-v2-e7-5-candidate.zip');
const manifestPath = join(outDir, 'candidate-manifest.json');

const EXCLUDE_PREFIXES = [
  '.env',
  '.git/',
  'node_modules/',
  '.next/',
  '.private-storage/',
  '.candidate-out/',
  '.backup-check-tmp/',
  '.d08-prep-output/',
  'reviews/evidence/',
  'tests/',
  'src/generated/',
];

const EXCLUDE_EXTENSIONS = ['.log', '.png', '.jpg', '.jpeg', '.webp', '.zip', '.sql.gz'];

const rawFiles = execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8' })
  .split(/\r?\n/)
  .map(s => s.trim())
  .filter(Boolean)
  .sort();

const included = rawFiles.filter(f => {
  const lower = f.toLowerCase();
  if (lower.startsWith('.env') || lower.includes('/.env')) return false;
  if (EXCLUDE_PREFIXES.some(p => f.startsWith(p))) return false;
  if (EXCLUDE_EXTENSIONS.some(ext => lower.endsWith(ext))) return false;
  if (f.includes('secret') || f.includes('credential') || lower.endsWith('.pem') || lower.endsWith('.key')) return false;
  return true;
});

rmSync(outDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

const fileChecksums = [];
for (const rel of included) {
  const src = join(repoRoot, rel);
  const dst = join(stageDir, rel);
  mkdirSync(dirname(dst), { recursive: true });
  cpSync(src, dst);
  const bytes = readFileSync(src);
  fileChecksums.push({
    path: rel,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${zipPath}' -Force`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-rq', zipPath, '.'], { cwd: stageDir, stdio: 'inherit' });
}

const zipBytes = readFileSync(zipPath);
const zipSha256 = createHash('sha256').update(zipBytes).digest('hex');
const gitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));

const manifest = {
  candidate: 'nine-shows-v2-e7-5',
  gitCommit: gitSha,
  nodeEngine: pkg.engines?.node ?? null,
  dependencies: pkg.dependencies,
  includedFileCount: included.length,
  excludedPrefixes: EXCLUDE_PREFIXES,
  archiveFile: 'nine-shows-v2-e7-5-candidate.zip',
  archiveBytes: statSync(zipPath).size,
  archiveSha256: zipSha256,
  contentTreeSha256: createHash('sha256').update(JSON.stringify(fileChecksums)).digest('hex'),
  limits: [
    'Candidato exclusivamente local e sintético — NÃO implantado na Hostinger.',
    'Exige build (npm run generate && npm run build), migrations 0001..0009 e variáveis seguras fora do repositório.',
    'Não inclui .env, segredos, storage privado, node_modules, .next, evidências pesadas ou dados reais.',
  ],
};

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
rmSync(stageDir, { recursive: true, force: true });

console.log('CANDIDATO LOCAL REPRODUZÍVEL GERADO');
console.log(JSON.stringify({
  gitCommit: manifest.gitCommit,
  includedFileCount: manifest.includedFileCount,
  archiveBytes: manifest.archiveBytes,
  archiveSha256: manifest.archiveSha256,
  contentTreeSha256: manifest.contentTreeSha256,
  zipPath,
  manifestPath,
}, null, 2));

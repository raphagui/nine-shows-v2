import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';

const name = 'nine-e7-synthetic';
const image = 'mariadb@sha256:b34e1f2b9d369e43e98f3345357ad009bbbe05ccba97c83f1ee616b6f614d021';
const envPath = '.env.local';

function docker(args, env = process.env, capture = false) {
  const result = spawnSync('docker', args, { env, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' });
  if (result.error) throw result.error;
  if (!capture && result.status !== 0) process.exit(result.status ?? 1);
  return result.stdout?.trim();
}

const label = docker(['inspect', '-f', '{{index .Config.Labels "nine.e7.synthetic"}}', name], process.env, true);
if (label && label !== 'true') throw new Error('Nome do contêiner já utilizado por outro ambiente.');
if (process.argv[2] === 'stop') {
  if (label === 'true') docker(['stop', name]);
} else {
  if (!existsSync(envPath)) {
    if (label) throw new Error('Recupere o .env.local associado ao contêiner antes de continuar.');
    writeFileSync(envPath, [
      'E7_SYNTHETIC=yes',
      'E7_DB_PORT=33307',
      'E7_ORIGIN=http://127.0.0.1:3000',
      'E7_DB_PASSWORD=' + randomBytes(24).toString('hex'),
      'E7_FIXTURE_PASSWORD=' + randomBytes(20).toString('hex'),
      '',
    ].join('\n'), { mode: 0o600, flag: 'wx' });
  }
  const config = parseEnv(readFileSync(envPath, 'utf8'));
  const port = Number(config.E7_DB_PORT);
  if (config.E7_SYNTHETIC !== 'yes' || !Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/^[a-f0-9]{48}$/.test(config.E7_DB_PASSWORD ?? '')) {
    throw new Error('Configuração local inválida.');
  }
  if (!label) {
    docker(['run', '--detach', '--name', name, '--hostname', name, '--label', 'nine.e7.synthetic=true',
      '--publish', `127.0.0.1:${port}:3306`, '--env', 'MARIADB_DATABASE=nine_e7_synthetic',
      '--env', 'MARIADB_USER=nine_e7', '--env', 'MARIADB_PASSWORD',
      '--env', 'MARIADB_ROOT_PASSWORD', image], {
      ...process.env, MARIADB_PASSWORD: config.E7_DB_PASSWORD, MARIADB_ROOT_PASSWORD: randomBytes(32).toString('hex'),
    });
  } else {
    docker(['start', name]);
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const ready = spawnSync('docker', ['exec', name, 'healthcheck.sh', '--connect', '--innodb_initialized'], { stdio: 'ignore' });
    if (ready.status === 0) {
      console.log('MariaDB descartável pronto em loopback.');
      process.exit(0);
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('MariaDB ainda não está pronto.');
}

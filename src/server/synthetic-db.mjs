export function dbConfig() {
  const port = Number(process.env.E7_DB_PORT);
  const password = process.env.E7_DB_PASSWORD;
  if (process.env.E7_SYNTHETIC !== 'yes' || !Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/^[a-f0-9]{48}$/.test(password ?? '')) {
    throw new Error('Configure o MariaDB descartável da E7.0.');
  }
  return {
    host: '127.0.0.1', port, user: 'nine_e7', database: 'nine_e7_synthetic', password,
  };
}

export async function assertSynthetic(connection) {
  const [target] = await connection.query(
    'SELECT DATABASE() AS db, @@hostname AS host, VERSION() AS version, CURRENT_USER() AS account',
  );
  if (target.db !== 'nine_e7_synthetic' || target.host !== 'nine-e7-synthetic' ||
      !/^12\.3\.\d+-MariaDB/.test(target.version) || target.account !== 'nine_e7@%') {
    throw new Error('O servidor conectado não é o MariaDB descartável da E7.0.');
  }
  return target.version;
}

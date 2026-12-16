// The two fixed endpoints belong to the disposable local source and restore.
export function databaseOptions(port = Number(process.env.LAB_DB_PORT ?? 33306)) {
  if (port !== 33306 && port !== 33308) throw new Error('Porta fora do laboratório');
  return {
    host: '127.0.0.1', port, database: 'e65_lab',
    user: 'e65_synthetic', password: 'e65-local-fixture',
    connectionLimit: 3, acquireTimeout: 5000, connectTimeout: 3000,
  };
}

export function databaseUrl() {
  const db = databaseOptions();
  return `mysql://${db.user}:${db.password}@${db.host}:${db.port}/${db.database}`;
}

import type { Connection, ConnectionConfig } from 'mariadb';
export function dbConfig(): ConnectionConfig & { host: string; port: number; user: string; database: string; password: string; socketPath?: string };
export function assertSynthetic(connection: Connection): Promise<string>;

import 'dotenv/config';
import fs from 'fs';
import mysql from 'mysql2/promise';
import path from 'path';
import { fileURLToPath } from 'url';
import { HAS_MYSQL_ENV, MYSQL_CONFIG } from '../server/config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  if (!HAS_MYSQL_ENV) {
    console.error(
      '[Migrate] Missing MySQL environment variables. Set MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD in .env first.'
    );
    process.exit(1);
  }

  const connection = await mysql.createConnection({
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    password: MYSQL_CONFIG.password,
    database: MYSQL_CONFIG.database,
    multipleStatements: true,
    timezone: 'Z',
    ...(MYSQL_CONFIG.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  });

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(180) NOT NULL UNIQUE,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [appliedRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT filename FROM schema_migrations'
    );
    const applied = new Set(appliedRows.map((r) => String(r.filename)));

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[Migrate] Already applied: ${file}`);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8').trim();
      if (!sql) continue;
      console.log(`[Migrate] Applying: ${file}...`);
      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      count += 1;
      console.log(`[Migrate] Applied: ${file}`);
    }

    console.log(
      count === 0
        ? '[Migrate] Database is already up to date.'
        : `[Migrate] Completed ${count} migration(s).`
    );
  } finally {
    await connection.end();
  }
}

runMigrations().catch((err) => {
  console.error('[Migrate] Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});

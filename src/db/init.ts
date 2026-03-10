import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function initDb(): Promise<void> {
  const sqlPath = path.join(__dirname, '..', '..', 'docker', 'init.sql');
  const sql = await fs.readFile(sqlPath, 'utf-8');
  await query(sql);
  console.log('DB init done');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  initDb().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

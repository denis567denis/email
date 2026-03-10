import pg from 'pg';
import { config } from '../config.js';

const pool = new pg.Pool({
  connectionString: config.database.url,
});

export async function query(text: string, params?: unknown[]): Promise<pg.QueryResult> {
  const client = await pool.connect();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

export async function getClient(): Promise<pg.PoolClient> {
  return pool.connect();
}

export default pool;

import 'dotenv/config';
import fs from 'node:fs';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const sql = fs.readFileSync('db/schema.sql', 'utf8');
try {
  await pool.query(sql);
  const { rows } = await pool.query(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1"
  );
  console.log('Done. Tables:', rows.map((r) => r.table_name).join(', '));
} catch (e) {
  console.error('Failed:', e.message);
} finally {
  await pool.end();
}
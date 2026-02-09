require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'fincontrol',
  user: process.env.DB_USER || 'fincontrol_user',
  password: process.env.DB_PASSWORD,
});

async function runMigration() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'database/migrations/004_add_credit_card_to_recurring_expenses.sql'),
      'utf-8'
    );

    await client.query(migrationSQL);
    console.log('Migration 004 completed successfully!');

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();

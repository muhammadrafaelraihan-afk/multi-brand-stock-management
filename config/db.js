const { Pool } = require('pg');
const { AsyncLocalStorage } = require('async_hooks');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('FATAL ERROR: DATABASE_URL environment variable is not defined in .env.');
  process.exit(1);
}

// Set up connection pooling
const pool = new Pool({
  connectionString: connectionString,
  // Koyeb/Render hosted PostgreSQL require SSL. Enable SSL in production mode.
  ssl: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false
});

// Fail-fast test connection on boot-up
pool.connect((err, client, release) => {
  if (err) {
    console.error('\n================================================================');
    console.error('FATAL ERROR: Failed to connect to PostgreSQL database!');
    console.error('Details:', err.message);
    console.error('Please verify that your PostgreSQL service is running and DATABASE_URL is correct.');
    console.error('================================================================\n');
    process.exit(1);
  } else {
    console.log('Connected to PostgreSQL database successfully.');
    release();
  }
});

// AsyncLocalStorage context to transparently pass transaction client
const asyncLocalStorage = new AsyncLocalStorage();

// Helper to convert SQLite "?" placeholders to PostgreSQL "$1, $2, $3" placeholders
function convertPlaceholders(sql) {
  let index = 1;
  return sql.replace(/\?/g, () => `$${index++}`);
}

// Expose pool for external use if needed
const getClient = () => {
  return asyncLocalStorage.getStore() || pool;
};

// 1. SELECT query returning multiple rows
const query = async (sql, params = []) => {
  const pgSql = convertPlaceholders(sql);
  const client = getClient();
  const result = await client.query(pgSql, params);
  return result.rows;
};

// 2. SELECT query returning a single row
const get = async (sql, params = []) => {
  const pgSql = convertPlaceholders(sql);
  const client = getClient();
  const result = await client.query(pgSql, params);
  return result.rows[0];
};

// 3. INSERT/UPDATE/DELETE query returning execution details
const run = async (sql, params = []) => {
  let pgSql = convertPlaceholders(sql);
  
  // To keep compatibility with SQLite's this.lastID logic:
  // If the query is an INSERT and does not contain RETURNING, append RETURNING *
  const isInsert = pgSql.trim().toUpperCase().startsWith('INSERT');
  if (isInsert && !pgSql.toUpperCase().includes('RETURNING')) {
    pgSql += ' RETURNING *';
  }
  
  const client = getClient();
  const result = await client.query(pgSql, params);
  
  let lastID = null;
  if (result.rows && result.rows.length > 0) {
    const row = result.rows[0];
    // Find the first column containing 'id_' or return the first column
    const idKey = Object.keys(row).find(key => key.startsWith('id_')) || Object.keys(row)[0];
    lastID = row[idKey];
  }
  
  return {
    id: lastID,
    changes: result.rowCount,
    rows: result.rows
  };
};

// 4. Transaction execution helper
const transaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Run the callback inside AsyncLocalStorage context binding this connection client
    const result = await asyncLocalStorage.run(client, () => callback());
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  pool,
  query,
  get,
  run,
  transaction
};

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function migrate() {
  console.log('Starting database schema migration...');
  
  try {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    
    // Execute the SQL schema on PostgreSQL
    await pool.query(sql);
    console.log('Database schema migrated successfully.');
    process.exit(0);
  } catch (err) {
    console.error('FATAL Migration Error:', err.message);
    process.exit(1);
  }
}

migrate();

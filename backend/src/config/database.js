const { Pool } = require('pg');
const env = require('./env');

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: env.DB_IDLE_TIMEOUT_MS,
  connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
  application_name: 'sper-erp-api'
});

pool.on('error', (error) => {
  // Do not log connection strings or credentials.
  console.error('[database] Unexpected idle client error:', error.message);
});

module.exports = pool;

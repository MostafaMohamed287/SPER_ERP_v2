const app = require('./app');
const env = require('./config/env');
const pool = require('./config/database');

let server;

async function start() {
  // Fail fast if the database is unreachable; don't start an API that cannot serve requests.
  await pool.query('SELECT 1');
  server = app.listen(env.PORT, () => {
    console.log(`[api] SPER ERP API is listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

async function shutdown(signal) {
  console.log(`[api] ${signal} received; shutting down`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

start().catch(async (error) => {
  console.error('[api] Failed to start:', error.message);
  await pool.end();
  process.exit(1);
});

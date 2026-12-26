const pool = require('../config/database');

async function writeAudit({ userId, action, module, entityId = null, details = {}, req }) {
  try {
    await pool.query(
      `INSERT INTO api_audit_logs
         (actor_id, action, module, entity_id, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
      [
        userId || null,
        action,
        module,
        entityId,
        JSON.stringify(details),
        req?.ip || null,
        req?.get('user-agent') || null
      ]
    );
  } catch (error) {
    // Audit failure is logged, but it must not turn a successful business transaction into a false failure.
    console.error('[audit] Could not write audit record:', error.message);
  }
}

module.exports = { writeAudit };

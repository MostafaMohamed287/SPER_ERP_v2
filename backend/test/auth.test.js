process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-jwt-secret-value-at-least-32-chars';
process.env.BCRYPT_ROUNDS = process.env.BCRYPT_ROUNDS || '10';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/database');
const authenticate = require('../src/middleware/authenticate');
const {
  JWT_ISSUER,
  JWT_AUDIENCE,
  signAccessToken,
  verifyAccessToken
} = require('../src/utils/jwt');
const {
  isPasswordByteLengthValid,
  verifyPasswordConstantTime
} = require('../src/utils/password');
const { resetTokenVersionCache } = require('../src/utils/authSchema');

const SAMPLE_USER_ID = '550e8400-e29b-41d4-a716-446655440000';

function runAuthenticate(authHeader) {
  return new Promise((resolve) => {
    const req = {
      get: (name) => (name.toLowerCase() === 'authorization' ? authHeader : undefined)
    };
    authenticate(req, {}, (error) => {
      resolve({ error: error || null, user: req.user || null });
    });
  });
}

test('signAccessToken and verifyAccessToken pin HS256, issuer, audience, and jti', () => {
  const token = signAccessToken(SAMPLE_USER_ID);
  const payload = verifyAccessToken(token);
  assert.equal(payload.sub, SAMPLE_USER_ID);
  assert.equal(payload.iss, JWT_ISSUER);
  assert.equal(payload.aud, JWT_AUDIENCE);
  assert.equal(typeof payload.jti, 'string');
  assert.ok(payload.jti.length > 0);
});

test('verifyAccessToken rejects wrong issuer or audience', () => {
  const badIssuer = jwt.sign({ sub: SAMPLE_USER_ID }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'wrong-issuer',
    audience: JWT_AUDIENCE
  });
  const badAudience = jwt.sign({ sub: SAMPLE_USER_ID }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: 'wrong-audience'
  });

  assert.throws(() => verifyAccessToken(badIssuer));
  assert.throws(() => verifyAccessToken(badAudience));
});

test('isPasswordByteLengthValid enforces bcrypt 72-byte UTF-8 ceiling', () => {
  assert.equal(isPasswordByteLengthValid('a'.repeat(72)), true);
  assert.equal(isPasswordByteLengthValid('a'.repeat(73)), false);
  // Each Arabic character is 2 UTF-8 bytes; 37 chars = 74 bytes.
  assert.equal(isPasswordByteLengthValid('م'.repeat(36)), true);
  assert.equal(isPasswordByteLengthValid('م'.repeat(37)), false);
});

test('verifyPasswordConstantTime verifies matches and rejects missing hashes', async () => {
  const hash = await bcrypt.hash('StrongPass123!', 10);
  assert.equal(await verifyPasswordConstantTime('StrongPass123!', hash), true);
  assert.equal(await verifyPasswordConstantTime('WrongPass123!', hash), false);
  assert.equal(await verifyPasswordConstantTime('StrongPass123!', null), false);
  assert.equal(await verifyPasswordConstantTime('StrongPass123!', undefined), false);
});

test('authenticate rejects missing, malformed, and trailing-segment auth headers', async () => {
  assert.equal((await runAuthenticate(undefined)).error?.statusCode, 401);
  assert.equal((await runAuthenticate('Basic abc')).error?.statusCode, 401);
  assert.equal((await runAuthenticate('Bearer')).error?.statusCode, 401);
  const validToken = signAccessToken(SAMPLE_USER_ID);
  assert.equal((await runAuthenticate(`Bearer ${validToken} extra`)).error?.statusCode, 401);
});

test('authenticate rejects non-UUID subject claim without querying DB', async (t) => {
  const originalQuery = pool.query;
  let queried = false;
  pool.query = async () => {
    queried = true;
    return { rows: [] };
  };
  t.after(() => {
    pool.query = originalQuery;
  });

  const token = signAccessToken('not-a-uuid');
  const result = await runAuthenticate(`Bearer ${token}`);
  assert.equal(result.error?.statusCode, 401);
  assert.equal(queried, false);
});

test('authenticate populates req.user including position and shift before token_version migration', async (t) => {
  resetTokenVersionCache();
  const originalQuery = pool.query;
  let capturedSql = '';
  pool.query = async (sql, values) => {
    if (sql.includes('information_schema.columns')) {
      return { rowCount: 0, rows: [] };
    }
    capturedSql = sql;
    assert.deepEqual(values, [SAMPLE_USER_ID]);
    return {
      rows: [
        {
          id: SAMPLE_USER_ID,
          employee_id: 'EMP-010',
          full_name: 'Test User',
          email: 'test@example.com',
          username: 'test.user',
          role: 'employee',
          department: 'Production',
          position: 'Line Supervisor',
          shift: 'night',
          status: 'active'
        }
      ]
    };
  };
  t.after(() => {
    pool.query = originalQuery;
    resetTokenVersionCache();
  });

  const token = signAccessToken(SAMPLE_USER_ID);
  const result = await runAuthenticate(`Bearer ${token}`);
  assert.equal(result.error, null);
  assert.match(capturedSql, /\bposition\b/);
  assert.match(capturedSql, /\bshift\b/);
  assert.doesNotMatch(capturedSql, /\btoken_version\b/);
  assert.equal(result.user?.position, 'Line Supervisor');
  assert.equal(result.user?.shift, 'night');
});

test('authenticate enforces token_version revocation after migration and preserves pre-migration ver-less tokens at version 0', async (t) => {
  resetTokenVersionCache();
  const originalQuery = pool.query;
  let dbVersion = 0;
  pool.query = async (sql) => {
    if (sql.includes('information_schema.columns')) {
      return { rowCount: 1, rows: [{ '?column?': 1 }] };
    }
    return {
      rows: [
        {
          id: SAMPLE_USER_ID,
          employee_id: 'EMP-010',
          full_name: 'Test User',
          email: 'test@example.com',
          username: 'test.user',
          role: 'employee',
          department: 'Production',
          position: 'Line Supervisor',
          shift: 'morning',
          status: 'active',
          token_version: dbVersion
        }
      ]
    };
  };
  t.after(() => {
    pool.query = originalQuery;
    resetTokenVersionCache();
  });

  // Legacy token without `ver` works when DB token_version is still 0.
  const preMigrationToken = signAccessToken(SAMPLE_USER_ID);
  assert.equal((await runAuthenticate(`Bearer ${preMigrationToken}`)).error, null);

  // After password change increments token_version to 1, old tokens are revoked.
  dbVersion = 1;
  const revokedLegacy = await runAuthenticate(`Bearer ${preMigrationToken}`);
  assert.equal(revokedLegacy.error?.statusCode, 401);
  assert.equal(revokedLegacy.error?.code, 'TOKEN_REVOKED');

  const revokedV0 = await runAuthenticate(`Bearer ${signAccessToken(SAMPLE_USER_ID, { ver: 0 })}`);
  assert.equal(revokedV0.error?.statusCode, 401);
  assert.equal(revokedV0.error?.code, 'TOKEN_REVOKED');

  // New token with ver=1 is accepted.
  const freshV1 = await runAuthenticate(`Bearer ${signAccessToken(SAMPLE_USER_ID, { ver: 1 })}`);
  assert.equal(freshV1.error, null);
});

test('authenticate rejects non-integer ver claim without querying DB', async (t) => {
  resetTokenVersionCache();
  const originalQuery = pool.query;
  let queried = false;
  pool.query = async () => {
    queried = true;
    return { rowCount: 0, rows: [] };
  };
  t.after(() => {
    pool.query = originalQuery;
    resetTokenVersionCache();
  });

  const token = signAccessToken(SAMPLE_USER_ID, { ver: 'invalid' });
  const result = await runAuthenticate(`Bearer ${token}`);
  assert.equal(result.error?.statusCode, 401);
  assert.equal(result.error?.code, 'INVALID_TOKEN');
  assert.equal(queried, false);
});

test('authenticate rejects inactive accounts', async (t) => {
  resetTokenVersionCache();
  const originalQuery = pool.query;
  pool.query = async (sql) => {
    if (sql.includes('information_schema.columns')) {
      return { rowCount: 0, rows: [] };
    }
    return {
      rows: [{ id: SAMPLE_USER_ID, status: 'inactive' }]
    };
  };
  t.after(() => {
    pool.query = originalQuery;
    resetTokenVersionCache();
  });

  const token = signAccessToken(SAMPLE_USER_ID);
  const result = await runAuthenticate(`Bearer ${token}`);
  assert.equal(result.error?.statusCode, 401);
  assert.equal(result.error?.code, 'ACCOUNT_UNAVAILABLE');
});

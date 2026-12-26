process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-jwt-secret-value-at-least-32-chars';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const env = require('../src/config/env');
const { createRateLimiter, userOrIpKey } = require('../src/middleware/rateLimiters');

async function withTestServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('parseTrustProxy parses booleans, numeric hop counts, and strings', () => {
  assert.equal(env.parseTrustProxy('false'), false);
  assert.equal(env.parseTrustProxy('0'), false);
  assert.equal(env.parseTrustProxy(''), false);
  assert.equal(env.parseTrustProxy('true'), true);
  assert.equal(env.parseTrustProxy('1'), 1);
  assert.equal(env.parseTrustProxy('2'), 2);
  assert.equal(env.parseTrustProxy('loopback'), 'loopback');
});

test('userOrIpKey prefers authenticated user ID over IP address', () => {
  assert.equal(userOrIpKey({ user: { id: 'abc-123' }, ip: '1.2.3.4' }), 'user:abc-123');
  assert.equal(userOrIpKey({ ip: '1.2.3.4' }), 'ip:1.2.3.4');
  assert.equal(userOrIpKey({}), 'ip:unknown');
});

test('createRateLimiter returns 429 with standard API error envelope after limit', async () => {
  const app = express();
  const limiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 2,
    code: 'TEST_RATE_LIMIT',
    message: 'Too many test requests.'
  });
  app.get('/limited', limiter, (_req, res) => res.json({ success: true }));

  await withTestServer(app, async (baseUrl) => {
    const r1 = await fetch(`${baseUrl}/limited`);
    const r2 = await fetch(`${baseUrl}/limited`);
    const r3 = await fetch(`${baseUrl}/limited`);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    const body = await r3.json();
    assert.deepEqual(body, {
      success: false,
      error: { code: 'TEST_RATE_LIMIT', message: 'Too many test requests.' }
    });
  });
});

test('createRateLimiter with skipSuccessfulRequests counts only failures', async () => {
  const app = express();
  const limiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 2,
    code: 'LOGIN_RATE_LIMIT',
    message: 'Too many login attempts.',
    skipSuccessfulRequests: true
  });
  app.post('/login-ok', limiter, (_req, res) => res.status(200).json({ success: true }));
  app.post('/login-fail', limiter, (_req, res) => res.status(401).json({ success: false }));

  await withTestServer(app, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/login-ok`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${baseUrl}/login-ok`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${baseUrl}/login-ok`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${baseUrl}/login-fail`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/login-fail`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/login-fail`, { method: 'POST' })).status, 429);
  });
});

test('health endpoint is exempt from global API rate limiter', async () => {
  const app = require('../src/app');
  await withTestServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}${env.API_PREFIX}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('ratelimit'), null);
  });
});

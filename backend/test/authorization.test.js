const test = require('node:test');
const assert = require('node:assert/strict');
const authorize = require('../src/middleware/authorize');

function runGuard(user, allowedRoles) {
  let error = null;
  let nextCalled = false;
  const middleware = authorize(...allowedRoles);
  middleware({ user }, {}, (value) => {
    error = value || null;
    nextCalled = true;
  });
  return { error, nextCalled };
}

test('HR manager is accepted by HR-protected routes', () => {
  const result = runGuard({ role: 'hr manager' }, ['hr']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.error, null);
});

test('chief accountant is accepted by finance-protected routes', () => {
  const result = runGuard({ role: 'chief accountant' }, ['finance']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.error, null);
});

test('warehouse manager is accepted by warehouse-protected routes', () => {
  const result = runGuard({ role: 'warehouse manager' }, ['warehouse']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.error, null);
});

test('ordinary employee is rejected by finance-protected routes', () => {
  const result = runGuard({ role: 'employee' }, ['finance']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.error?.statusCode, 403);
});

test('missing user is rejected with 401', () => {
  const result = runGuard(undefined, ['hr']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.error?.statusCode, 401);
});

test('role helper functions handle admin, owner, hr, finance, and managers consistently', () => {
  assert.equal(authorize.isGlobalHr({ role: 'admin' }), true);
  assert.equal(authorize.isGlobalHr({ role: 'owner' }), true);
  assert.equal(authorize.isGlobalHr({ role: 'hr manager' }), true);
  assert.equal(authorize.isGlobalHr({ role: 'manager' }), false);

  assert.equal(authorize.isOwner({ role: 'owner' }), true);
  assert.equal(authorize.isOwner({ role: 'admin' }), false);

  assert.equal(authorize.isOwnerOrAdmin({ role: 'admin' }), true);
  assert.equal(authorize.isOwnerOrAdmin({ role: 'owner' }), true);
  assert.equal(authorize.isOwnerOrAdmin({ role: 'hr' }), false);

  assert.equal(authorize.isFinancePrivileged({ role: 'cfo' }), true);
  assert.equal(authorize.isFinancePrivileged({ role: 'hr' }), false);

  assert.equal(authorize.isDepartmentManager({ role: 'warehouse manager' }), true);
  assert.equal(authorize.isDepartmentManager({ role: 'admin' }), false);
  assert.equal(authorize.isDepartmentManager({ role: 'employee' }), false);
});

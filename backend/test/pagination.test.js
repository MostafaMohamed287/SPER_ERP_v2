const test = require('node:test');
const assert = require('node:assert/strict');
const { getPagination } = require('../src/utils/pagination');

test('pagination uses sensible defaults', () => {
  assert.deepEqual(getPagination({}), { page: 1, limit: 25, offset: 0 });
});

test('pagination calculates offset and accepts a custom limit', () => {
  assert.deepEqual(getPagination({ page: '3', limit: '10' }), { page: 3, limit: 10, offset: 20 });
});

test('pagination clamps requested limit to the maximum', () => {
  assert.deepEqual(getPagination({ page: '2', limit: '999' }), { page: 2, limit: 100, offset: 100 });
});

test('pagination does not accept zero or negative values', () => {
  assert.deepEqual(getPagination({ page: '-1', limit: '0' }), { page: 1, limit: 25, offset: 0 });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api } from './helpers.js';

test('the health check reports a working database', async () => {
  const response = await api.get('/health').expect(200);
  assert.deepEqual(response.body, { status: 'ok' });
});

test('an unknown address returns 404 as JSON', async () => {
  const response = await api.get('/api/nothing-here').expect(404);
  assert.equal(response.body.error.message, 'GET /api/nothing-here does not exist');
});

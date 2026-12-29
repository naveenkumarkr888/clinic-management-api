import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, createUser } from './helpers.js';

// In its own file because the counter is shared by every request from the same address.
test('failed logins are limited, and successful ones do not count', async () => {
  const user = await createUser('PATIENT');
  const login = (password) => api.post('/api/auth/login').send({ email: user.email, password });

  for (let i = 0; i < 5; i += 1) assert.equal((await login(user.password)).status, 200);
  for (let i = 0; i < 20; i += 1) assert.equal((await login('wrong-password')).status, 401);

  const response = await login('wrong-password');
  assert.equal(response.status, 429);
  assert.match(response.body.error.message, /Too many failed logins/);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parse } from 'yaml';
import { api } from './helpers.js';

const swagger = await readFile(new URL('../swagger.yaml', import.meta.url), 'utf8');

test('the documentation is served by the API', async () => {
  await api.get('/').expect(302).expect('Location', '/api-docs');
  const page = await api.get('/api-docs/').expect(200);
  assert.match(page.text, /<title>Clinic Management API<\/title>/);
  const file = await api.get('/swagger.yaml').expect(200);
  assert.equal(file.text, swagger);
});

test('every documented operation exists', async () => {
  for (const [path, operations] of Object.entries(parse(swagger).paths)) {
    for (const method of Object.keys(operations)) {
      // Without a token or a body, a real route answers something other than 404.
      const response = await api[method](path.replaceAll(/\{\w+\}/g, '1'));
      assert.notEqual(response.status, 404, `${method.toUpperCase()} ${path}`);
    }
  }
});

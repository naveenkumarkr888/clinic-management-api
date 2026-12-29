import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

const file = fileURLToPath(new URL('../swagger.yaml', import.meta.url));
const document = parse(readFileSync(file, 'utf8'));

// "Try it out" should call whichever server is showing the page.
const page = swaggerUi.setup(
  { ...document, servers: [{ url: '/' }] },
  { customSiteTitle: document.info.title, swaggerOptions: { persistAuthorization: true } },
);

export const docsRoutes = Router();

docsRoutes.get('/', (req, res) => res.redirect('/api-docs'));
docsRoutes.get('/swagger.yaml', (req, res) => res.type('text/yaml').sendFile(file));
docsRoutes.use('/api-docs', swaggerUi.serve, page);

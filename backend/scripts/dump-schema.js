// Regera database/schema.sql a partir das migrations (fonte oficial da estrutura).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config/env.js';

const dir = path.join(ROOT, 'backend/migrations');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const body = files.map((f) => `-- ═════ ${f} ═════\n${fs.readFileSync(path.join(dir, f), 'utf8').trim()}\n`).join('\n');
const marks = files.map((f) => `('${f}')`).join(', ');
fs.writeFileSync(path.join(ROOT, 'database/schema.sql'), `-- GERADO por "npm run db:schema". Não edite: altere criando uma nova migration em backend/migrations.
-- Alternativa ao "npm run db:migrate" para criar a estrutura via psql em um banco vazio.
BEGIN;
${body}
CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migrations (name) VALUES ${marks};
COMMIT;
`);
console.log('database/schema.sql atualizado.');

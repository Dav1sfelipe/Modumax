// Preparação para hospedagens (Render e similares), executada antes de cada "npm start" pelo comando "npm run start:prod".
// Não cria .env nem banco: tudo vem das variáveis de ambiente da hospedagem.
// 1. Aplica as migrations pendentes.
// 2. Somente na primeira inicialização (banco sem configurações): grava configurações e frete iniciais
//    e, com SEED_DEMO_DATA=true, o catálogo de demonstração. Produtos apagados depois nunca voltam.
// 3. Cria o administrador de ADMIN_EMAIL se ele ainda não existir. Uma senha já trocada no painel não é alterada.
import { assertEnv } from '../src/config/env.js';
import { one, pool } from '../src/config/db.js';
import { migrate } from '../src/config/migrator.js';

try {
  assertEnv();
  await migrate(console.log);
  if (!(await one('SELECT 1 FROM store_settings LIMIT 1'))) {
    const { seed } = await import('./seed.js');
    console.log(await seed({ catalog: process.env.SEED_DEMO_DATA === 'true' }));
  }
  // Um e-mail ou senha de administrador inválido não derruba a loja: o erro fica no log para correção no painel da hospedagem.
  if (process.env.ADMIN_EMAIL || process.env.ADMIN_PASSWORD) {
    const { createAdmin } = await import('./create-admin.js');
    await createAdmin({ reset: false })
      .then((email) => console.log(`✔ administrador: ${email}`))
      .catch((err) => console.error(`✖ administrador não criado: ${(err.issues?.[0]?.message || err.message).replace(/\.$/, "")}. Confira ADMIN_EMAIL e ADMIN_PASSWORD.`));
  }
} catch (err) {
  console.error(`Falha na preparação: ${err.message || err.code}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}

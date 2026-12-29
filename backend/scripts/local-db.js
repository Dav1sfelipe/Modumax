// PostgreSQL isolado para desenvolvimento, em .localdb/, usando os binários já instalados.
// Não interfere no serviço PostgreSQL da máquina. Porta e senha vêm de DATABASE_URL.
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { env, ROOT } from '../src/config/env.js';

const DATA = path.join(ROOT, '.localdb');
const ext = process.platform === 'win32' ? '.exe' : '';
const major = (name) => parseInt(name.replace(/\D/g, '') || '0', 10);

export function findBin() {
  const dirs = [process.env.PG_BIN];
  for (const base of ['C:/Program Files/PostgreSQL', '/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt']) {
    if (fs.existsSync(base)) for (const d of fs.readdirSync(base).sort((a, b) => major(b) - major(a))) dirs.push(path.join(base, d, 'bin'));
  }
  const found = dirs.find((d) => d && fs.existsSync(path.join(d, `initdb${ext}`)));
  if (!found) throw new Error('Binários do PostgreSQL não encontrados. Instale o PostgreSQL 15+ ou defina PG_BIN com a pasta "bin".');
  return found;
}

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || r.error?.message || 'falha').trim());
  return r;
};

export function startLocalDb(url = env.databaseUrl) {
  const bin = findBin();
  const { port, username, password, hostname } = new URL(url);
  if (!['localhost', '127.0.0.1'].includes(hostname)) throw new Error('db:local só funciona com DATABASE_URL em localhost.');
  if (!fs.existsSync(path.join(DATA, 'PG_VERSION'))) {
    const pw = path.join(ROOT, '.localdb-pw.tmp');
    fs.writeFileSync(pw, decodeURIComponent(password), { mode: 0o600 });
    try {
      run(path.join(bin, `initdb${ext}`), ['-D', DATA, '-U', decodeURIComponent(username), '-E', 'UTF8', '--locale=C', '--auth=scram-sha-256', `--pwfile=${pw}`]);
    } finally {
      fs.rmSync(pw);
    }
  }
  const ctl = path.join(bin, `pg_ctl${ext}`);
  const running = spawnSync(ctl, ['-D', DATA, 'status']).status === 0;
  // detached + ignore: o servidor continua vivo depois que este script termina.
  if (!running) spawn(ctl, ['-D', DATA, '-l', path.join(DATA, 'server.log'), '-o', `-p ${port || 5432} -c listen_addresses=127.0.0.1`, 'start'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  // Depois de um desligamento brusco, a recuperação pode passar de 30 segundos.
  for (let i = 0; i < 360; i++) {
    if (spawnSync(path.join(bin, `pg_isready${ext}`), ['-h', '127.0.0.1', '-p', port || '5432']).status === 0) return running ? 'já estava em execução' : 'iniciado';
    if (i === 20) console.log('Aguardando o PostgreSQL ficar pronto...');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  throw new Error('O PostgreSQL local não respondeu. Veja .localdb/server.log');
}

if (process.argv[1]?.endsWith('local-db.js')) {
  try {
    if (process.argv[2] === 'stop') {
      run(path.join(findBin(), `pg_ctl${ext}`), ['-D', DATA, 'stop', '-m', 'fast']);
      console.log('PostgreSQL local parado.');
    } else {
      console.log(`PostgreSQL local ${startLocalDb()} na porta ${new URL(env.databaseUrl).port}.`);
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

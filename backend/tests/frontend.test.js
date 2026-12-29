// Um nome importado que não existe impede a página inteira de abrir, e "node --check" não percebe.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../../frontend/', import.meta.url));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const read = (f) => fs.readFileSync(f, 'utf8');
const names = (list) => list.split(',').map((n) => n.trim()).filter(Boolean);
function exported(file) {
  const code = read(file);
  return new Set([...[...code.matchAll(/^export (?:async )?(?:const|let|function|class) ([\w$]+)/gm)].map((m) => m[1]), ...[...code.matchAll(/^export \{([^}]+)\}/gm)].flatMap((m) => names(m[1]))]);
}
const scripts = walk(path.join(root, 'js'));

test('todo nome importado existe no módulo de origem', () => {
  for (const file of scripts) {
    for (const [, list, from] of read(file).matchAll(/^import \{([^}]+)\} from '(\.[^']+)'/gm)) {
      const target = path.resolve(path.dirname(file), from);
      assert.ok(fs.existsSync(target), `${file}: ${from} não existe`);
      const has = exported(target);
      for (const n of names(list)) assert.ok(has.has(n), `${path.basename(file)}: "${n}" não existe em ${from}`);
    }
    for (const [, alias, from] of read(file).matchAll(/^import \* as (\w+) from '(\.[^']+)'/gm)) {
      const has = exported(path.resolve(path.dirname(file), from));
      for (const [, n] of read(file).matchAll(new RegExp(`\\b${alias}\\.(\\w+)`, 'g'))) assert.ok(n === 'js' || has.has(n), `${path.basename(file)}: ${alias}.${n} não existe`);
    }
  }
});

test('todo ícone usado existe e todo script das páginas também', () => {
  const sprite = read(path.join(root, 'assets/icons/sprite.svg'));
  for (const file of scripts) for (const [, n] of read(file).matchAll(/icon\('([\w-]+)'/g)) assert.ok(sprite.includes(`id="${n}"`), `${path.basename(file)}: ícone ${n}`);
  for (const file of walk(root).filter((f) => f.endsWith('.html'))) for (const [, src] of read(file).matchAll(/<script[^>]+src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, src)), `${path.basename(file)}: ${src}`);
});

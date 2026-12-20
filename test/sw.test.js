import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const sw = read('sw.js').toString();
const files = [...sw.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('internetsiz kayıt listesi bütün uygulama dosyalarını içerir', () => {
  for (const file of files) {
    if (file !== './') assert.ok(existsSync(new URL(file, root)), `${file} yok`);
  }
  for (const name of readdirSync(new URL('js/', root))) {
    assert.ok(files.includes(`js/${name}`), `js/${name} sw.js içindeki FILES listesinde değil`);
  }
});

test('dosyalar değiştiyse sw.js VERSION da değişmiştir', () => {
  const hash = createHash('sha256');
  for (const file of files) {
    const path = file === './' ? 'index.html' : file;
    const bytes = read(path);
    // Git, Windows'ta satır sonlarını değiştirebilir; sonucu etkilemesin
    hash.update(path).update(path.endsWith('.png') ? bytes : bytes.toString().replaceAll('\r\n', '\n'));
  }
  const expected = hash.digest('hex').slice(0, 10);
  const actual = sw.match(/const VERSION = '([^']+)'/)[1];
  assert.equal(actual, expected, `sw.js içinde VERSION değerini '${expected}' yap`);
});

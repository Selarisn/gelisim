import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, toggleEntry } from '../js/counter.js';
import { createLevel } from '../js/levels.js';
import { STORAGE_KEY, emptyState, load, parseState, save } from '../js/store.js';

function fakeStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}

function sample() {
  let s = addEntry(emptyState(), { title: 'İngilizce', points: 1 });
  s = toggleEntry(s, s.entries[0].id, '2026-12-20');
  return { ...s, levels: [createLevel({ name: 'Bir', days: 7, tasks: [{ title: 'Oku' }] }, '2026-12-20')] };
}

test('kaydedilen veri aynen geri gelir', () => {
  const storage = fakeStorage();
  assert.deepEqual(load(storage), emptyState());
  save(storage, sample());
  const first = load(storage);
  save(storage, first);
  assert.deepEqual(load(storage), first);
  assert.equal(first.entries[0].title, 'İngilizce');
  assert.equal(first.levels[0].days, 7);
});

test('yedek dosyası geri yüklenir', () => {
  const s = sample();
  assert.deepEqual(parseState(JSON.stringify(s, null, 2)), s);
});

test('bozuk veya yabancı dosya reddedilir', () => {
  const s = sample();
  const bad = [
    'merhaba',
    'null',
    '{}',
    JSON.stringify({ ...s, version: 99 }),
    JSON.stringify({ ...s, entries: [{ id: 'a', title: 'x', points: 0 }] }),
    JSON.stringify({ ...s, log: { dün: {} } }),
    JSON.stringify({ ...s, levels: [{ ...s.levels[0], tasks: [] }] }),
  ];
  for (const text of bad) assert.throws(() => parseState(text), text);
});

test('can eklenmeden önceki yedek açılır', () => {
  const s = sample();
  const { runStart, missed, reviewed, best, spent, ...level } = s.levels[0];
  const old = { ...s, version: 1, levels: [{ ...level, seen: 0 }] };
  assert.deepEqual(parseState(JSON.stringify(old)), s);
});

test('okunamayan kayıt silinmez, kenara konur', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{bozuk');
  assert.deepEqual(load(storage), emptyState());
  assert.equal(storage.getItem(`${STORAGE_KEY}-bozuk`), '{bozuk');
});

test('haftalık görevli bölüm kaydedilip açılır, 7 günde 7 kabul edilmez', async () => {
  const { createLevel, toggleTask } = await import('../js/levels.js');
  let level = createLevel({ name: 'Spor', days: 14, tasks: [{ title: 'Antrenman', perWeek: 3 }] }, '2026-12-01');
  level = toggleTask(level, level.tasks[0].id, '2026-12-01');
  const state = { ...emptyState(), levels: [level] };
  assert.deepEqual(parseState(JSON.stringify(state)), state);
  const wrong = { ...state, levels: [{ ...level, tasks: [{ ...level.tasks[0], perWeek: 7 }] }] };
  assert.throws(() => parseState(JSON.stringify(wrong)));
});

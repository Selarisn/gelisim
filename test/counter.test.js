import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, columns, dayRows, removeEntry, setCount, summarize, toggleEntry, updateEntry } from '../js/counter.js';
import { emptyState } from '../js/store.js';

const TODAY = '2026-12-20'; // pazar

function setup() {
  let s = addEntry(emptyState(), { title: 'İngilizce', points: 1 });
  s = addEntry(s, { title: 'Sosyal medya', points: -2 });
  return { s, english: s.entries[0].id, social: s.entries[1].id };
}

test('olumlu yeşili, olumsuz kırmızıyı artırır', () => {
  let { s, english, social } = setup();
  s = toggleEntry(toggleEntry(s, english, TODAY), social, TODAY);
  const { positive, negative, net } = summarize(s, 'day', TODAY);
  assert.deepEqual({ positive, negative, net }, { positive: 1, negative: 2, net: -1 });
});

test('tekrar dokunmak geri alır ve boş gün kaydı bırakmaz', () => {
  let { s, english } = setup();
  const before = s;
  s = toggleEntry(toggleEntry(s, english, TODAY), english, TODAY);
  assert.deepEqual(s, before);
});

test('ertesi gün kutucuklar boştur ama hafta toplamı durur', () => {
  let { s, english } = setup();
  s = toggleEntry(s, english, '2026-12-19');
  assert.ok(dayRows(s, TODAY).every((r) => !r.checked));
  assert.equal(summarize(s, 'day', TODAY).positive, 0);
  assert.equal(summarize(s, 'week', TODAY).positive, 1);
});

test('her dönem yalnızca kendi günlerini toplar', () => {
  let { s, english } = setup();
  for (const day of ['2025-12-31', '2026-01-01', '2026-11-30', '2026-12-01', '2026-12-07', '2026-12-14', TODAY]) {
    s = toggleEntry(s, english, day);
  }
  const sum = (p) => summarize(s, p, TODAY).positive;
  assert.deepEqual(['day', 'week', 'twoWeeks', 'month', 'year'].map(sum), [1, 2, 3, 4, 6]);
  assert.deepEqual(summarize(s, 'month', TODAY).rows, [{ id: english, title: 'İngilizce', count: 4, sum: 4 }]);
});

test('puanı değiştirmek veya girdiyi silmek geçmişi bozmaz', () => {
  let { s, english } = setup();
  s = toggleEntry(s, english, TODAY);
  s = updateEntry(s, english, { title: 'İngilizce 2 saat', points: 5 });
  assert.equal(summarize(s, 'day', TODAY).positive, 1);
  assert.equal(dayRows(s, TODAY)[0].points, 1); // bugün yazılan puan
  assert.equal(dayRows(s, '2026-12-21')[0].points, 5); // yarın yeni puan

  s = removeEntry(s, english);
  assert.equal(summarize(s, 'year', TODAY).positive, 1);
  const deleted = dayRows(s, TODAY).find((r) => r.id === english);
  assert.equal(deleted.deleted, true);
  assert.equal(summarize(toggleEntry(s, english, TODAY), 'day', TODAY).positive, 0);
});

test('grafik sütunları dönemin toplamıyla tutar', () => {
  let { s, english, social } = setup();
  for (const day of ['2026-01-05', '2026-12-01', '2026-12-08', '2026-12-16', TODAY]) s = toggleEntry(s, english, day);
  s = toggleEntry(s, social, '2026-12-16');
  const count = (p) => columns(s, p, TODAY).length;
  assert.deepEqual(['week', 'twoWeeks', 'month', 'year'].map(count), [7, 14, 31, 12]);
  for (const period of ['week', 'twoWeeks', 'month', 'year']) {
    const list = columns(s, period, TODAY);
    const sum = summarize(s, period, TODAY);
    assert.equal(list.reduce((n, c) => n + c.positive, 0), sum.positive, period);
    assert.equal(list.reduce((n, c) => n + c.negative, 0), sum.negative, period);
    assert.equal(list.filter((c) => c.current).length, 1);
  }
  const wednesday = columns(s, 'week', TODAY)[2];
  assert.deepEqual(wednesday, { key: '2026-12-16', positive: 1, negative: 2, current: false });
});

test('çok kezlik girdide her dokunuş sayıyı ve puanı artırır', () => {
  let s = addEntry(emptyState(), { title: 'Su iç', points: 1, multi: true });
  s = addEntry(s, { title: 'Abur cubur', points: -2, multi: true });
  const [water, snack] = s.entries.map((e) => e.id);
  for (let i = 0; i < 3; i += 1) s = toggleEntry(s, water, TODAY);
  s = toggleEntry(toggleEntry(s, snack, TODAY), snack, TODAY);
  assert.deepEqual(dayRows(s, TODAY).map((r) => [r.count, r.checked]), [[3, true], [2, true]]);
  const sum = summarize(s, 'week', TODAY);
  assert.deepEqual([sum.positive, sum.negative, sum.rows[0].count], [3, 4, 3]);
  assert.deepEqual(columns(s, 'week', TODAY).at(-1), { key: TODAY, positive: 3, negative: 4, current: true });
  assert.equal(dayRows(s, '2026-12-21')[0].count, 0);

  s = setCount(s, water, TODAY, 1);
  assert.equal(summarize(s, 'day', TODAY).positive, 1);
  s = setCount(setCount(s, water, TODAY, 0), snack, TODAY, 0);
  assert.deepEqual(s.log, {});
  assert.equal(setCount(s, water, TODAY, 500).log[TODAY][water].count, 99);
});

test('girdi sonradan çok kezliğe çevrilince bugünkü işaret 1 sayılır', () => {
  let { s, english } = setup();
  s = toggleEntry(s, english, TODAY);
  s = updateEntry(s, english, { title: 'İngilizce', points: 1, multi: true });
  assert.equal(dayRows(s, TODAY)[0].count, 1);
  s = toggleEntry(s, english, TODAY);
  assert.equal(dayRows(s, TODAY)[0].count, 2);
  // Geri çevrilince geçmişteki sayı durur, dokunmak işareti kaldırır
  s = updateEntry(s, english, { title: 'İngilizce', points: 1 });
  assert.equal(summarize(s, 'day', TODAY).positive, 2);
  assert.equal(dayRows(toggleEntry(s, english, TODAY), TODAY)[0].checked, false);
});

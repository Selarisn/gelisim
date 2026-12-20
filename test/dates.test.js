import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, columnLabel, columnName, dayKey, dayLabel, isDayKey, isLateNight, periodLabel, periodRange } from '../js/dates.js';

test('gün yerel saate göre 04.30 olunca değişir', () => {
  const at = (...time) => dayKey(new Date(2026, 11, ...time));
  assert.equal(at(20, 23, 59, 59), '2026-12-20');
  assert.equal(at(21, 0, 0), '2026-12-20');
  assert.equal(at(21, 4, 29, 59), '2026-12-20');
  assert.equal(at(21, 4, 30), '2026-12-21');
  assert.equal(dayKey(new Date(2027, 0, 1, 2, 0)), '2026-12-31');
  // Avrupa'da saatlerin ileri ve geri alındığı geceler
  for (const [month, date] of [[2, 29], [9, 25]]) {
    assert.equal(dayKey(new Date(2026, month, date, 4, 29)).slice(-2), String(date - 1));
    assert.equal(dayKey(new Date(2026, month, date, 4, 30)).slice(-2), String(date));
  }
});

test('gece notu yalnızca 00.00 ile 04.30 arasında', () => {
  const late = (...time) => isLateNight(new Date(2026, 11, 21, ...time));
  assert.deepEqual([late(0, 0), late(4, 29), late(4, 30), late(23, 59)], [true, true, false, false]);
});

test('grafik etiketleri', () => {
  assert.deepEqual([0, 6, 7].map((i) => columnLabel('twoWeeks', i)), ['Pt', 'Pz', 'Pt']);
  assert.deepEqual([0, 1, 28].map((i) => columnLabel('month', i)), ['1', '', '29']);
  assert.equal(columnLabel('year', 11), 'A');
  assert.equal(columnName('week', '2026-12-16'), '16 Aralık Çarşamba');
  assert.equal(columnName('year', '2026-11'), 'Kasım');
});

test('gün ekleme ay, yıl, artık yıl ve yaz saati sınırlarında doğru', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  // Avrupa'da saatlerin değiştiği günler
  assert.equal(addDays('2026-03-28', 1), '2026-03-29');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(addDays('2026-10-25', 1), '2026-10-26');
});

test('hafta pazartesi başlar, pazar günü hâlâ aynı haftadır', () => {
  // 2026-12-20 pazar
  assert.deepEqual(periodRange('week', '2026-12-20'), { start: '2026-12-14', end: '2026-12-20' });
  assert.deepEqual(periodRange('week', '2026-12-21'), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(periodRange('week', '2027-01-01'), { start: '2026-12-28', end: '2027-01-03' });
});

test('2 hafta, geçen hafta ile bu haftadır', () => {
  assert.deepEqual(periodRange('twoWeeks', '2026-12-20'), { start: '2026-12-07', end: '2026-12-20' });
});

test('gün, ay ve yıl aralıkları', () => {
  assert.deepEqual(periodRange('day', '2026-12-20'), { start: '2026-12-20', end: '2026-12-20' });
  assert.deepEqual(periodRange('month', '2026-12-20'), { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(periodRange('month', '2028-02-10'), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(periodRange('year', '2026-12-20'), { start: '2026-01-01', end: '2026-12-31' });
});

test('dönem adları Türkçe', () => {
  assert.equal(periodLabel('day', '2026-12-20'), '20 Aralık Pazar');
  assert.equal(periodLabel('week', '2026-12-20'), '14 – 20 Aralık');
  assert.equal(periodLabel('week', '2027-01-01'), '28 Aralık – 3 Ocak');
  assert.equal(periodLabel('month', '2026-12-20'), 'Aralık 2026');
  assert.equal(periodLabel('year', '2026-12-20'), '2026');
  assert.equal(dayLabel('2026-12-05'), '5 Aralık 2026');
});

test('gerçek olmayan günler reddedilir', () => {
  assert.equal(isDayKey('2026-12-20'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '20-12-2026', '', null, 5]) {
    assert.equal(isDayKey(bad), false);
  }
});

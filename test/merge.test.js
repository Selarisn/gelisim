import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, removeEntry, setCount, summarize, toggleEntry, updateEntry } from '../js/counter.js';
import { addDays } from '../js/dates.js';
import { checkedIds, createLevel, editLevel, lives, progress, refreshLevel, toggleTask } from '../js/levels.js';
import { merge, same } from '../js/merge.js';
import { emptyState } from '../js/store.js';

const START = '2026-12-01';
const day = (n) => addDays(START, n - 1);
const TODAY = day(20);

const add = (s, title, points = 1, multi = false) => addEntry(s, { title, points, multi });
const idOf = (s, title) => s.entries.find((e) => e.title === title).id;
const titles = (s) => s.entries.map((e) => e.title);

test('iki cihazda ayrı işaretlenenler birleşir', () => {
  const base = add(add(emptyState(), 'Kitap'), 'Spor', 2);
  const phone = toggleEntry(base, idOf(base, 'Kitap'), TODAY);
  const computer = add(toggleEntry(base, idOf(base, 'Spor'), TODAY), 'Su');
  const both = merge(base, phone, computer, TODAY);
  assert.deepEqual(titles(both), ['Kitap', 'Spor', 'Su']);
  assert.equal(summarize(both, 'day', TODAY).positive, 3);
  // Yön değişince sonuç değişmez
  assert.ok(same(merge(base, computer, phone, TODAY).log, both.log));
});

test('aynı kutucuk iki yerde de işaretlenirse bir kez sayılır, geri alma da geçer', () => {
  const base = add(emptyState(), 'Kitap');
  const on = toggleEntry(base, idOf(base, 'Kitap'), TODAY);
  assert.equal(summarize(merge(base, on, on, TODAY), 'day', TODAY).positive, 1);
  assert.deepEqual(merge(on, base, on, TODAY).log, {});
  assert.deepEqual(merge(on, on, base, TODAY).log, {});
});

test('çok kezlik girdide iki cihazın eklediği toplanır', () => {
  const start = add(emptyState(), 'Su', 1, true);
  const id = idOf(start, 'Su');
  const count = (s) => s.log[TODAY]?.[id]?.count ?? 0;
  const base = setCount(start, id, TODAY, 3);
  assert.equal(count(merge(base, setCount(base, id, TODAY, 5), setCount(base, id, TODAY, 4), TODAY)), 6);
  assert.equal(count(merge(base, setCount(base, id, TODAY, 2), setCount(base, id, TODAY, 4), TODAY)), 3);
  assert.equal(count(merge(base, setCount(base, id, TODAY, 0), setCount(base, id, TODAY, 0), TODAY)), 0);
  // Ortak geçmiş yoksa aynı kayıt iki kez sayılmaz
  assert.equal(count(merge(null, base, setCount(base, id, TODAY, 2), TODAY)), 3);
});

test('silinen ve değiştirilen girdiler diğer cihaza geçer', () => {
  const base = add(add(emptyState(), 'Kitap'), 'Spor');
  const removed = removeEntry(base, idOf(base, 'Kitap'));
  const edited = updateEntry(base, idOf(base, 'Spor'), { title: 'Koşu', points: 3, multi: true });
  for (const both of [merge(base, removed, edited, TODAY), merge(base, edited, removed, TODAY)]) {
    assert.deepEqual(both.entries, [{ id: idOf(base, 'Spor'), title: 'Koşu', points: 3, multi: true }]);
  }
  const once = updateEntry(edited, idOf(base, 'Spor'), { title: 'Koşu', points: 3 });
  assert.equal('multi' in merge(edited, once, edited, TODAY).entries[1], false);
});

test('ilk birleşmede aynı adlı girdi listede iki kez görünmez', () => {
  let phone = add(add(emptyState(), 'Su iç'), 'Kitap');
  phone = toggleEntry(phone, idOf(phone, 'Su iç'), TODAY);
  let computer = add(add(emptyState(), 'su iç '), 'Spor');
  computer = toggleEntry(computer, idOf(computer, 'su iç '), day(19));
  const both = merge(null, computer, phone, TODAY);
  assert.deepEqual(titles(both), ['Su iç', 'Kitap', 'Spor']);
  assert.equal(summarize(both, 'month', TODAY).rows.find((r) => r.id === idOf(phone, 'Su iç')).count, 2);
});

// ---- Bölümler -------------------------------------------------
const state = (...levels) => ({ ...emptyState(), levels });
const last = (s) => s.levels.at(-1);
const make = (days = 21) => createLevel({ name: 'Bir', days, tasks: [{ title: 'Kalk' }, { title: 'Yürü' }] }, START);

function finish(level, from, to = from) {
  for (let n = from; n <= to; n += 1) {
    level = refreshLevel(level, day(n));
    for (const t of level.tasks) if (!checkedIds(level, day(n)).includes(t.id)) level = toggleTask(level, t.id, day(n));
  }
  return level;
}

test('telefonda biten gün, habersiz bilgisayarda can götürmez', () => {
  const base = finish(make(), 1, 4);
  const phone = finish(base, 5);
  const computer = refreshLevel(base, day(6)); // 5. günü kaçırıldı sandı
  assert.equal(lives(computer).left, 2);
  for (const both of [
    merge(state(base), state(phone), state(computer), day(6)),
    merge(state(base), state(computer), state(phone), day(6)),
  ]) {
    assert.deepEqual([lives(last(both)).left, progress(last(both)), last(both).spent], [3, 5, 0]);
  }
});

test('hesaba çoktan işlenmiş gün sonradan gelse de can geri verilir', () => {
  const start = finish(make(), 1, 4);
  const phone = finish(start, 5);
  const shared = refreshLevel(start, day(6)); // ortak kayıtta 5. gün kaçırılmış
  const computer = finish(shared, 6);
  const both = merge(state(shared), state(computer), state({ ...shared, doneDays: phone.doneDays }), day(7));
  assert.deepEqual([lives(last(both)).left, progress(last(both))], [3, 6]);
});

test('görevlerin yarısı bir cihazda yarısı diğerinde yapılırsa gün biter', () => {
  const base = finish(make(), 1, 3);
  const [a, b] = base.tasks;
  const phone = toggleTask(refreshLevel(base, day(4)), a.id, day(4));
  const computer = toggleTask(refreshLevel(base, day(4)), b.id, day(4));
  assert.equal(progress(last(merge(state(base), state(phone), state(computer), day(4)))), 4);
  // İşareti geri almak da geçer
  const done = finish(base, 4);
  const undone = toggleTask(done, a.id, day(4));
  assert.equal(progress(last(merge(state(done), state(undone), state({ ...done, name: 'Yeni' }), day(4)))), 3);
});

test('bölüm bir cihazda bitince diğerinde de biter ve sıradaki başlar', () => {
  const base = finish(make(7), 1, 6);
  const done = finish(base, 7);
  const next = createLevel({ name: 'İki', days: 7, tasks: [{ title: 'Oku' }] }, day(8));
  const stale = refreshLevel(base, day(9));
  const both = merge(state(base), state(stale), state(done, next), day(9));
  assert.deepEqual(both.levels.map((l) => [l.name, l.completedOn]), [['Bir', day(7)], ['İki', null]]);

  // Arkasından bölüm başladıysa bitişi geri alınmış sayılmaz
  const undone = toggleTask(done, done.tasks[0].id, day(7));
  const kept = merge(state(done), state(undone), state(done, next), day(8));
  assert.deepEqual(kept.levels.map((l) => l.completedOn), [day(7), null]);
});

test('iki cihazın günleri birlikte bölümü tamamlayabilir', () => {
  const base = finish(make(7), 1, 5);
  const phone = finish(base, 6);
  const computer = finish(refreshLevel(base, day(7)), 7); // 6. gün sanki kaçtı
  const both = last(merge(state(base), state(computer), state(phone), day(7)));
  assert.equal(both.completedOn, day(7));
  assert.equal(both.missed.length, 0);
});

test('ad, süre ve görev değişiklikleri birleşir', () => {
  const base = finish(make(), 1, 3);
  const phone = editLevel(base, { name: 'Sabah', days: 21, tasks: base.tasks }, day(3));
  const computer = editLevel(base, { name: 'Bir', days: 30, tasks: [...base.tasks, { title: 'Su' }] }, day(3));
  const both = last(merge(state(base), state(phone), state(computer), day(4)));
  assert.deepEqual([both.name, both.days, both.tasks.map((t) => t.title)], ['Sabah', 30, ['Kalk', 'Yürü', 'Su']]);
  assert.equal(lives(both).total, 4);
});

test('iki cihazda ayrı bölüm kurulduysa ilerisi kalır', () => {
  const ahead = finish(make(), 1, 3);
  const fresh = createLevel({ name: 'Deneme', days: 7, tasks: [{ title: 'x' }] }, day(3));
  for (const both of [merge(null, state(fresh), state(ahead), day(3)), merge(null, state(ahead), state(fresh), day(3))]) {
    assert.deepEqual(both.levels.map((l) => l.name), ['Bir']);
  }
});

test('haftalık görevin iki cihazda yapıldığı günler birlikte sayılır', () => {
  const level = createLevel({ name: 'Spor', days: 14, tasks: [{ title: 'Antrenman', perWeek: 3 }] }, START);
  const id = level.tasks[0].id;
  const base = { ...emptyState(), levels: [level] };
  const on = (s, n) => ({ ...s, levels: [toggleTask(refreshLevel(s.levels[0], day(n)), id, day(n))] });
  const phone = on(on(base, 1), 2);
  const computer = on(base, 3);
  const both = merge(base, phone, computer, day(5));
  assert.deepEqual(both.levels[0].marks[id], [day(1), day(2), day(3)]);
  // Üç gün yapılmış, 5. gün hiçbir şey şart değil ve can gitmez
  const later = refreshLevel(both.levels[0], day(8));
  assert.equal(lives(later).used, 0);
  assert.equal(progress(later), 8); // bugün (8. gün) dahil
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../js/dates.js';
import {
  checkedIds, createLevel, editLevel, isPending, isTodayDone, lives, nextStartDay, progress, refreshLevel, toggleTask, upgradeLevel,
  weekStatus,
} from '../js/levels.js';

const START = '2026-12-01';
const day = (n) => addDays(START, n - 1); // n. gün

const make = (days = 3) =>
  createLevel({ name: 'Sabah düzeni', days, tasks: [{ title: 'Erken kalk' }, { title: 'Yürü' }] }, START);

function finishDay(level, today) {
  level = refreshLevel(level, today);
  for (const t of level.tasks) level = toggleTask(level, t.id, today);
  return level;
}

test('gün ancak bütün görevler bitince sayılır', () => {
  let l = make();
  l = toggleTask(l, l.tasks[0].id, day(1));
  assert.equal(isTodayDone(l, day(1)), false);
  assert.equal(progress(l, day(1)), 0);
  l = toggleTask(l, l.tasks[1].id, day(1));
  assert.equal(isTodayDone(l, day(1)), true);
  assert.equal(progress(l, day(1)), 1);
});

test('işareti geri almak günü de geri alır, başa dönme mesajı çıkarmaz', () => {
  let l = finishDay(make(), day(1));
  l = refreshLevel(toggleTask(l, l.tasks[0].id, day(1)), day(1));
  assert.equal(progress(l, day(1)), 0);
  assert.equal(l.lost, 0);
});

test('bugün bitmemişken seri korunur, görevler boş başlar', () => {
  const l = refreshLevel(finishDay(finishDay(make(5), day(1)), day(2)), day(3));
  assert.equal(progress(l, day(3)), 2);
  assert.deepEqual(checkedIds(l, day(3)), []);
  assert.equal(l.lost, 0);
});

test('canı olmayan bölümde bir gün kaçırınca başa dönülür', () => {
  let l = finishDay(finishDay(make(5), day(1)), day(2));
  l = refreshLevel(l, day(4)); // 3. gün yapılmadı
  assert.equal(progress(l, day(4)), 0);
  assert.equal(l.lost, 2);
  assert.equal(l.best, 2);
  // Yeniden başlayınca mesaj kalkar ve sayım 1'den gider
  l = finishDay(l, day(4));
  assert.equal(l.lost, 0);
  assert.equal(progress(l, day(4)), 1);
  assert.equal(l.best, 2);
});

test('yarım kalan gün de kaçırılmış sayılır', () => {
  let l = finishDay(make(5), day(1));
  l = toggleTask(refreshLevel(l, day(2)), l.tasks[0].id, day(2));
  l = refreshLevel(l, day(3));
  assert.equal(progress(l, day(3)), 0);
  assert.equal(l.lost, 1);
});

test('son gün bölümü bitirir, geç geçilse de sıfırlanmaz', () => {
  let l = make(3);
  for (const n of [1, 2, 3]) l = finishDay(l, day(n));
  assert.equal(l.completedOn, day(3));
  l = refreshLevel(l, day(10));
  assert.equal(l.completedOn, day(3));
  assert.equal(progress(l, day(10)), 3);
  assert.equal(toggleTask(l, l.tasks[0].id, day(10)), l);
});

test('bölümü bitiren işaret aynı gün geri alınabilir', () => {
  let l = make(3);
  for (const n of [1, 2, 3]) l = finishDay(l, day(n));
  l = toggleTask(l, l.tasks[0].id, day(3));
  assert.equal(l.completedOn, null);
  assert.equal(progress(l, day(3)), 2);
});

test('yeni bölüm en erken ertesi gün başlar', () => {
  let l = make(1);
  l = finishDay(l, day(1));
  assert.equal(nextStartDay(null, day(1)), day(1));
  assert.equal(nextStartDay(l, day(1)), day(2));
  assert.equal(nextStartDay(l, day(8)), day(8));
  const next = createLevel({ name: 'İki', days: 3, tasks: [{ title: 'Oku' }] }, day(2));
  assert.equal(toggleTask(next, next.tasks[0].id, day(1)), next); // henüz başlamadı
});

test('görev eklemek eski günleri bozmaz, bugünü yeniden açar', () => {
  let l = finishDay(finishDay(make(5), day(1)), day(2));
  l = editLevel(l, { name: l.name, days: 5, tasks: [...l.tasks, { title: 'Kitap' }] }, day(2));
  assert.equal(isTodayDone(l, day(2)), false);
  assert.equal(progress(l, day(2)), 1);
  l = toggleTask(l, l.tasks[2].id, day(2));
  assert.equal(progress(l, day(2)), 2);
});

test('süreyi ulaşılan seriye kısaltmak bölümü bitirir', () => {
  let l = finishDay(finishDay(make(5), day(1)), day(2));
  l = editLevel(refreshLevel(l, day(3)), { name: l.name, days: 2, tasks: l.tasks }, day(3));
  assert.equal(l.completedOn, day(2));
});

// ---- Canlar ---------------------------------------------------
const finishDays = (level, from, to) => {
  for (let n = from; n <= to; n += 1) level = finishDay(level, day(n));
  return level;
};
const resize = (level, days, today) => editLevel(level, { name: level.name, days, tasks: level.tasks }, today);

test('her 7 güne 1 can', () => {
  const total = (days) => lives(make(days)).total;
  assert.deepEqual([6, 7, 13, 14, 20, 21, 30].map(total), [0, 1, 1, 2, 2, 3, 4]);
});

test('kaçırılan gün bir can götürür, ilerleme olduğu yerde kalır', () => {
  let l = finishDays(make(21), 1, 5);
  l = refreshLevel(l, day(7)); // 6. gün yapılmadı
  assert.deepEqual(lives(l), { total: 3, used: 1, left: 2 });
  assert.equal(progress(l), 5);
  assert.deepEqual([l.spent, l.lost], [1, 0]);
  assert.equal(refreshLevel(l, day(7)), l); // aynı gün tekrar açınca can gitmez
  l = finishDay(l, day(7));
  assert.equal(progress(l), 6);
  assert.equal(l.spent, 0);
});

test('can bitince kaçırmak başa döndürür ve canları yeniler', () => {
  let l = refreshLevel(finishDays(make(21), 1, 5), day(9)); // 6, 7, 8 yapılmadı
  assert.deepEqual([lives(l).left, progress(l), l.spent], [0, 5, 3]);
  l = refreshLevel(l, day(10)); // 9 da yapılmadı
  assert.deepEqual([lives(l).left, progress(l), l.spent, l.lost, l.best], [3, 0, 0, 5, 5]);
  l = refreshLevel(l, day(20)); // yeni deneme başlamadan beklemek can götürmez
  assert.deepEqual([lives(l).left, progress(l)], [3, 0]);
  l = finishDay(l, day(20));
  assert.deepEqual([progress(l), l.best], [1, 5]);
});

test('uzun ara tek seferde de gün gün de aynı sonucu verir', () => {
  const start = finishDays(make(14), 1, 4);
  let step = start;
  for (let n = 5; n <= 12; n += 1) step = refreshLevel(step, day(n));
  assert.deepEqual(refreshLevel(start, day(12)), step);
});

test('can kullanılsa da bölüm, gereken gün sayısı tamamlanınca biter', () => {
  let l = finishDays(make(7), 1, 3);
  l = finishDays(l, 5, 7);
  assert.equal(l.completedOn, null); // 7 takvim günü geçti ama 6 gün tamam
  l = finishDay(l, day(8));
  assert.equal(l.completedOn, day(8));
  assert.deepEqual(lives(l), { total: 1, used: 1, left: 0 });
});

test('süre değişince canlar kullanılanlar düşülerek güncellenir', () => {
  let l = make(21);
  assert.equal(lives(l).left, 3);
  assert.equal(lives(resize(l, 20, day(1))).left, 2);

  l = refreshLevel(finishDays(l, 1, 5), day(7)); // 1 can kullanıldı
  assert.deepEqual(lives(resize(l, 20, day(7))), { total: 2, used: 1, left: 1 });
  assert.deepEqual(lives(resize(l, 28, day(7))), { total: 4, used: 1, left: 3 });

  // Kullanılandan az cana düşmek geçmişi cezalandırmaz, sadece can kalmaz
  l = refreshLevel(l, day(9)); // toplam 3 can kullanıldı
  const short = resize(l, 10, day(9));
  assert.deepEqual([lives(short).left, progress(refreshLevel(short, day(9)))], [0, 5]);
  assert.equal(progress(refreshLevel(short, day(10))), 0);
  // Yeniden uzatınca kullanılanlar unutulmaz
  assert.equal(lives(resize(short, 28, day(9))).left, 1);
});

test('can eklenmeden önceki bölümler ilerlemesini korur', () => {
  const old = (extra) => {
    const { runStart, missed, reviewed, best, spent, ...rest } = make(21);
    return { ...rest, seen: 0, ...extra };
  };
  const days = (...ns) => ns.map(day);
  const running = upgradeLevel(old({ doneDays: days(1, 2, 5, 6, 7), seen: 3 }));
  assert.deepEqual([progress(running), running.best, lives(running).left], [3, 2, 3]);
  assert.equal('seen' in running, false);
  assert.equal(lives(refreshLevel(running, day(9))).left, 2); // 8. gün kaçtı

  const restarted = upgradeLevel(old({ doneDays: days(1, 2), seen: 0, lost: 2 }));
  assert.deepEqual([progress(restarted), restarted.best], [0, 2]);
  assert.equal(progress(refreshLevel(restarted, day(9))), 0);

  const finished = upgradeLevel(old({ days: 3, doneDays: days(1, 2, 3), seen: 3, completedOn: day(3) }));
  assert.equal(progress(finished), 3);
  assert.equal(progress(upgradeLevel(old())), 0);
});

test('sekmedeki nokta yalnızca bugün görev kaldıysa görünür', () => {
  assert.equal(isPending(undefined, day(1)), false);
  let l = make(3);
  assert.equal(isPending(l, day(0)), false); // bölüm yarın başlıyor
  assert.equal(isPending(l, day(1)), true);
  l = toggleTask(l, l.tasks[0].id, day(1));
  assert.equal(isPending(l, day(1)), true);
  l = toggleTask(l, l.tasks[1].id, day(1));
  assert.equal(isPending(l, day(1)), false);
  assert.equal(isPending(refreshLevel(l, day(2)), day(2)), true);
  l = finishDays(l, 2, 3);
  assert.equal(isPending(l, day(4)), false); // bölüm bitti
});

// ---- Haftalık görevler ----------------------------------------
const weekly = (days = 14, perWeek = 3, daily = false) =>
  createLevel(
    {
      name: 'Spor',
      days,
      tasks: [...(daily ? [{ title: 'Kitap' }] : []), { title: 'Antrenman', perWeek }],
    },
    START,
  );
const gym = (l) => l.tasks.find((t) => t.perWeek);

// Haftalık görevi verilen günlerde yapar, diğer günleri yalnızca geçirir
function live(level, until, doneOn) {
  for (let n = 1; n <= until; n += 1) {
    level = refreshLevel(level, day(n));
    if (doneOn.includes(n)) level = toggleTask(level, gym(level).id, day(n));
  }
  return level;
}

test('7 günde 3 gün yapılan haftalık görev can götürmez', () => {
  // 8. gün de şart bir şey olmadığı için kendiliğinden tamam
  const l = refreshLevel(live(weekly(), 7, [1, 3, 6]), day(8));
  assert.equal(progress(l), 8);
  assert.equal(lives(l).used, 0);
});

test('haftalık görev, yetişmeyecek hâle geldiği gün şart olur', () => {
  let l = live(weekly(), 4, []);
  // 4 gün geçti, hiç yapılmadı: kalan 3 günün hepsi şart değil mi?
  assert.equal(progress(l), 4);
  l = refreshLevel(l, day(5));
  assert.equal(weekStatus(l, gym(l), day(5)).required, true);
  assert.equal(isPending(l, day(5)), true);
  // 5. gün yapılmadı: bir can gider. 6 ve 7'de yapınca başka can gitmez.
  l = live(l, 7, [6, 7]);
  l = refreshLevel(l, day(8));
  assert.deepEqual(l.missed, [day(5)]);
  assert.equal(progress(l), 7); // 1-4, 6, 7 ve bugün (8)
});

test('her yeni hafta sayım sıfırdan başlar', () => {
  let l = live(weekly(), 7, [1, 2, 3]);
  l = refreshLevel(l, day(8));
  const week = weekStatus(l, gym(l), day(8));
  assert.equal(week.before, 0);
  assert.equal(week.left, 7);
  // İkinci haftada da 3 gün yapılınca bölüm biter
  l = refreshLevel(live(l, 14, [8, 9, 10]), day(15));
  assert.equal(l.completedOn, day(14));
  assert.equal(lives(l).used, 0);
});

test('karışık bölümde gün, günlük görev ve o gün şart olan haftalık görevle biter', () => {
  let l = weekly(14, 3, true);
  const [book, sport] = l.tasks;
  for (let n = 1; n <= 4; n += 1) {
    l = toggleTask(refreshLevel(l, day(n)), book.id, day(n));
    assert.equal(isTodayDone(l, day(n)), true);
  }
  l = toggleTask(refreshLevel(l, day(5)), book.id, day(5));
  assert.equal(isTodayDone(l, day(5)), false, 'spor bugün şart');
  l = toggleTask(l, sport.id, day(5));
  assert.equal(isTodayDone(l, day(5)), true);
});

test('her günden haftalığa çevrilen görev bugünü sayar', () => {
  let l = make(7);
  const [first, second] = l.tasks;
  l = toggleTask(l, first.id, day(1));
  l = editLevel(l, { name: l.name, days: 7, tasks: [{ ...first, perWeek: 2 }, second] }, day(1));
  assert.deepEqual(l.marks, { [first.id]: [day(1)] });
  l = editLevel(l, { name: l.name, days: 7, tasks: [{ id: first.id, title: first.title }, second] }, day(1));
  assert.equal('marks' in l, false);
});

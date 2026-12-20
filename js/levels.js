// =============================================================
// levels.js
// Bölüm sayfasının kuralları. Ekrana dokunmaz, sadece hesap yapar.
//
// Can kuralı: her 7 güne 1 can. Kaçırılan gün bir can götürür ve
// ilerleme olduğu yerde kalır. Can yokken gün kaçırılırsa bölüm
// baştan başlar ve canlar yenilenir.
//
// Bir bölüm:
//   name, days (kaç gün sürecek), tasks [{ id, title }]
//   startDay     bölümün ilk görev günü
//   doneDays     bütün görevlerin bittiği günler (hiç silinmez)
//   checks       { day, ids }  bugün işaretlenen görevler
//   runStart     şu anki denemenin ilk günü (başa dönünce ilerler)
//   missed       bu denemede can götüren günler
//   reviewed     buraya kadar olan günler değerlendirildi
//   best         önceki denemelerde ulaşılan en uzun ilerleme
//   lost, spent  ekrandaki mesaj için: kaybedilen ilerleme, giden can
//   completedOn  bölümün bittiği gün, bitmediyse null
// =============================================================

import { addDays } from './dates.js';
import { newId } from './counter.js';

export const DAYS_PER_LIFE = 7;

const toTasks = (tasks) => tasks.map((t) => ({ id: t.id ?? newId(), title: t.title }));

export function createLevel({ name, days, tasks }, startDay) {
  return {
    id: newId(),
    name,
    days,
    tasks: toTasks(tasks),
    startDay,
    doneDays: [],
    checks: { day: startDay, ids: [] },
    runStart: startDay,
    missed: [],
    reviewed: addDays(startDay, -1),
    best: 0,
    lost: 0,
    spent: 0,
    completedOn: null,
  };
}

// ---- Canlar ---------------------------------------------------
// 21 gün → 3 can, 20 gün → 2 can, 7 günden kısa → can yok
export const livesFor = (days) => Math.floor(days / DAYS_PER_LIFE);

// Süre değişince toplam da değişir, kullanılan canlar düşülmüş kalır
export function lives(level) {
  const total = livesFor(level.days);
  const used = Math.min(level.missed.length, total);
  return { total, used, left: total - used };
}

// ---- İlerleme -------------------------------------------------
// Bu denemede biten günler
const runDays = (level) => level.doneDays.filter((d) => d >= level.runStart).sort();

// Biten bölüm hep dolu kalır
export const progress = (level) =>
  level.completedOn ? level.days : Math.min(runDays(level).length, level.days);

export const isTodayDone = (level, today) => level.doneDays.includes(today);

// Bugün yapılacak görev kaldı mı? (Bölüm sekmesindeki nokta için)
export const isPending = (level, today) =>
  Boolean(level) && !level.completedOn && today >= level.startDay && !isTodayDone(level, today);

export const checkedIds = (level, today) =>
  level.checks.day === today ? level.checks.ids : [];

// Uygulama açılınca ve gün değişince çağrılır: geçen günleri tek tek
// değerlendirir. Bugün henüz bitmediği için hesaba katılmaz.
export function refreshLevel(level, today) {
  if (level.completedOn || addDays(level.reviewed, 1) >= today) return level;
  const done = new Set(level.doneDays);
  const next = { ...level, missed: [...level.missed] };

  for (let day = addDays(level.reviewed, 1); day < today; day = addDays(day, 1)) {
    next.reviewed = day;
    if (done.has(day)) {
      // Kaçırılandan sonra gün bitirilmiş, mesajı kalkar
      next.lost = 0;
      next.spent = 0;
      const days = runDays(next).filter((d) => d <= day);
      if (days.length >= next.days) return { ...next, completedOn: day };
      continue;
    }
    const reached = runDays(next).filter((d) => d < day).length;
    if (reached === 0) {
      // Henüz başlanmamış: kaybedecek bir şey yok, can da gitmez
      next.runStart = addDays(day, 1);
    } else if (lives(next).left > 0) {
      next.missed.push(day);
      next.spent += 1;
    } else {
      next.best = Math.max(next.best, reached);
      next.lost = reached;
      next.spent = 0;
      next.missed = [];
      next.runStart = addDays(day, 1);
    }
  }
  return next;
}

// Başka cihazdan gelen günler eklenince: can ve ilerlemeyi yeniden hesaplar.
//   source    hesabı bu günlerle çelişmeyen kayıt, yoksa baştan sayılır
//   finishes  cihazların bildirdiği bitiş günleri, artık geçerli olmayabilir
export function replayLevel(level, source, finishes, today) {
  const { runStart, missed, reviewed, best, lost, spent } = source ?? createLevel(level, level.startDay);
  const next = { ...level, runStart, missed, reviewed, best, lost, spent, completedOn: null };
  const doneBy = (l, day) => runDays(l).filter((d) => d <= day).length;

  const finish = finishes.filter((d) => d && next.doneDays.includes(d) && doneBy(next, d) >= next.days).sort()[0];
  if (finish) return { ...next, completedOn: finish };
  if (doneBy(next, reviewed) >= next.days) return { ...next, completedOn: runDays(next)[next.days - 1] };

  const result = refreshLevel(next, today);
  if (result.completedOn) return result;
  const days = runDays(result);
  if (days.length >= result.days) return { ...result, completedOn: days[result.days - 1] };
  // O günden bir işaret varsa kaçırma mesajı zaten görülmüştür
  const touched = result.checks.day > result.reviewed && result.checks.ids.length > 0;
  return touched ? { ...result, lost: 0, spent: 0 } : result;
}

// Bugünün işaretlerine bakıp günü (ve belki bölümü) bitmiş ya da bitmemiş sayar
function settle(level, ids, today) {
  const allDone = level.tasks.length > 0 && level.tasks.every((t) => ids.includes(t.id));
  const others = level.doneDays.filter((d) => d !== today);
  const next = {
    ...level,
    checks: { day: today, ids },
    doneDays: allDone ? [...others, today] : others,
    completedOn: null,
  };
  const days = runDays(next);
  if (days.length >= next.days) next.completedOn = days.at(-1);
  return next;
}

export function toggleTask(level, taskId, today) {
  if (today < level.startDay) return level; // bölüm yarın başlıyor
  // Biten bölüm ancak bittiği gün geri alınabilir (yanlış dokunma için)
  if (level.completedOn && level.completedOn !== today) return level;
  if (!level.tasks.some((t) => t.id === taskId)) return level;
  const ids = checkedIds(level, today);
  const nextIds = ids.includes(taskId) ? ids.filter((id) => id !== taskId) : [...ids, taskId];
  return { ...settle(level, nextIds, today), lost: 0, spent: 0 };
}

// Ad, süre veya görevler değişince. Eski günlere dokunulmaz.
export function editLevel(level, { name, days, tasks }, today) {
  const next = { ...level, name, days, tasks: toTasks(tasks) };
  if (level.completedOn) return { ...next, days: level.days };
  const ids = checkedIds(level, today).filter((id) => next.tasks.some((t) => t.id === id));
  return settle(next, ids, today);
}

// Yeni bölüm, önceki bölümün bittiği günün ertesinden önce başlayamaz
export function nextStartDay(previous, today) {
  if (!previous) return today;
  const dayAfter = addDays(previous.completedOn, 1);
  return dayAfter > today ? dayAfter : today;
}

// ---- Eski kayıtlar --------------------------------------------
// Can eklenmeden önce kaydedilen bölümü yeni biçime çevirir
export function upgradeLevel({ seen, ...old }) {
  const done = [...old.doneDays].sort();
  const last = done.at(-1);
  const level = { ...old, runStart: old.startDay, missed: [], reviewed: addDays(old.startDay, -1), best: 0, spent: 0 };
  if (!last) return level;
  // Son kesintisiz gün dizisi, devam eden denemedir
  let start = last;
  while (done.includes(addDays(start, -1))) start = addDays(start, -1);
  level.reviewed = last;
  level.runStart = old.completedOn || seen > 0 ? start : addDays(last, 1);
  // Önceki dizilerin en uzunu
  let run = 0;
  for (const day of done.filter((d) => d < level.runStart)) {
    run = done.includes(addDays(day, -1)) ? run + 1 : 1;
    level.best = Math.max(level.best, run);
  }
  return level;
}

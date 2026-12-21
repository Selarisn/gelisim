// =============================================================
// levels.js
// Bölüm sayfasının kuralları. Ekrana dokunmaz, sadece hesap yapar.
//
// Can kuralı: her 7 güne 1 can. Kaçırılan gün bir can götürür ve
// ilerleme olduğu yerde kalır. Can yokken gün kaçırılırsa bölüm
// baştan başlar ve canlar yenilenir.
//
// Haftalık görev (perWeek: 7 günde kaç gün): denemenin ilk gününden
// 7'şer gün sayılan her haftada istenen günlerde yapılır. Yetişmeyecek
// hâle geldiği gün şart olur, o gün yapılmazsa gün kaçırılmış sayılır.
// Bir gün, o gün şart olan görevlerin hepsi yapılınca biter.
//
// Bir bölüm:
//   name, days (kaç gün sürecek), tasks [{ id, title, perWeek? }]
//   marks        haftalık görevlerin yapıldığı günler { görev id: [gün] }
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

import { addDays, daysBetween } from './dates.js';
import { newId } from './counter.js';

export const DAYS_PER_LIFE = 7;
export const WEEK = 7;
export const MAX_PER_WEEK = WEEK - 1; // 7 günde 7 = her gün

const toTasks = (tasks) =>
  tasks.map((t) => {
    const task = { id: t.id ?? newId(), title: t.title };
    return t.perWeek ? { ...task, perWeek: t.perWeek } : task;
  });

const isDaily = (task) => !task.perWeek;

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

// ---- Haftalık görevler ----------------------------------------
const marksOf = (level, id) => level.marks?.[id] ?? [];

// O günün içinde bulunduğu hafta. Haftalar denemenin ilk gününden sayılır.
export function weekOf(level, day) {
  const start = addDays(level.runStart, Math.floor(daysBetween(level.runStart, day) / WEEK) * WEEK);
  return { start, end: addDays(start, WEEK - 1) };
}

// Haftalık görev o güne kadar bu hafta kaç kez yapıldı (o gün hariç),
// o gün dahil kaç gün kaldı ve o gün yapılması şart mı
export function weekStatus(level, task, day) {
  const { start, end } = weekOf(level, day);
  const before = marksOf(level, task.id).filter((d) => d >= start && d < day).length;
  const left = daysBetween(day, end) + 1;
  const need = task.perWeek - before;
  return { before, left, required: need > 0 && need >= left };
}

const requiredOn = (level, task, day) => isDaily(task) || weekStatus(level, task, day).required;

// O gün şart olan görevlerin hepsi yapıldı mı? ids: o gün işaretlenenler
export const dayDone = (level, day, ids) =>
  level.tasks.length > 0 && level.tasks.every((t) => ids.includes(t.id) || !requiredOn(level, t, day));

// Yalnızca haftalık görevi olan bölümde geçmiş gün, işaretlerden bilinir
const autoDone = (level, day) =>
  !level.tasks.some(isDaily) &&
  dayDone(level, day, level.tasks.filter((t) => marksOf(level, t.id).includes(day)).map((t) => t.id));

function withMark(marks, id, day, on) {
  const days = (marks?.[id] ?? []).filter((d) => d !== day);
  return { ...marks, [id]: on ? [...days, day].sort() : days };
}

// Uygulama açılınca ve gün değişince çağrılır: geçen günleri tek tek
// değerlendirir. Bugün henüz bitmediği için hesaba katılmaz.
export function refreshLevel(level, today) {
  if (level.completedOn) return level;
  return settleToday(reviewDays(level, today), today);
}

function reviewDays(level, today) {
  if (addDays(level.reviewed, 1) >= today) return level;
  const done = new Set(level.doneDays);
  const next = { ...level, missed: [...level.missed], doneDays: [...level.doneDays] };

  for (let day = addDays(level.reviewed, 1); day < today; day = addDays(day, 1)) {
    next.reviewed = day;
    if (!done.has(day) && autoDone(next, day)) {
      done.add(day);
      next.doneDays.push(day);
    }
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

// Yalnızca haftalık görevi olan bölümde bugün şart olan bir şey yoksa
// gün kendiliğinden biter
function settleToday(level, today) {
  if (level.completedOn || today < level.startDay || level.tasks.some(isDaily)) return level;
  const ids = checkedIds(level, today);
  if (dayDone(level, today, ids) === level.doneDays.includes(today)) return level;
  return settle(level, ids, today);
}

// Bugünün işaretlerine bakıp günü (ve belki bölümü) bitmiş ya da bitmemiş sayar
function settle(level, ids, today) {
  const allDone = dayDone(level, today, ids);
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
  const task = level.tasks.find((t) => t.id === taskId);
  if (!task) return level;
  const ids = checkedIds(level, today);
  const on = !ids.includes(taskId);
  const nextIds = on ? [...ids, taskId] : ids.filter((id) => id !== taskId);
  const marked = isDaily(task) ? level : { ...level, marks: withMark(level.marks, taskId, today, on) };
  return { ...settle(marked, nextIds, today), lost: 0, spent: 0 };
}

// Ad, süre veya görevler değişince. Eski günlere dokunulmaz.
export function editLevel(level, { name, days, tasks }, today) {
  const { marks: _, ...rest } = level;
  const next = { ...rest, name, days, tasks: toTasks(tasks) };
  const ids = checkedIds(level, today).filter((id) => next.tasks.some((t) => t.id === id));
  // Yalnızca haftalık görevlerin günleri tutulur. Her günden haftalığa
  // çevrilen görev bugün yapıldıysa bugünü de sayar.
  const weekly = next.tasks.filter((t) => !isDaily(t));
  if (weekly.length > 0) {
    next.marks = {};
    for (const t of weekly) {
      next.marks[t.id] = withMark(level.marks, t.id, today, ids.includes(t.id))[t.id];
    }
  }
  if (level.completedOn) return { ...next, days: level.days };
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

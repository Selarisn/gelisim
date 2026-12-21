// =============================================================
// merge.js
// İki cihazda ayrı ayrı değişen veriyi birleştirir. Ekrana ve
// internete dokunmaz, sadece hesap yapar.
//
// Üç hâl karşılaştırılır:
//   base    iki tarafın en son aynı olduğu hâl (ilk seferde null)
//   local   bu cihazdaki hâl
//   remote  ortak kayıttaki hâl
// Bu cihazda base'e göre ne değiştiyse remote'un üstüne eklenir.
// Aynı şey iki tarafta da değiştiyse bu cihazdaki geçerli olur.
// =============================================================

import { MAX_COUNT } from './counter.js';
import { dayDone, progress, replayLevel } from './levels.js';

const isObject = (v) => typeof v === 'object' && v !== null;

// İçerikleri aynı mı? Alanların sırası önemli değildir.
export function same(a, b) {
  if (!isObject(a) || !isObject(b)) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return Array.isArray(a) === Array.isArray(b) && [...keys].every((k) => same(a[k], b[k]));
}

// Bu cihazda değiştiyse buradaki, değişmediyse ortak kayıttaki
const pick = (base, local, remote) => (same(base, local) ? remote : local);

const byId = (list) => new Map((list ?? []).map((item) => [item.id, item]));

function mergeSet(base, local, remote) {
  const kept = remote.filter((v) => local.includes(v) || !base.includes(v));
  return [...kept, ...local.filter((v) => !remote.includes(v) && !base.includes(v))];
}

// { id, ... } listeleri: eklenenler eklenir, silinenler silinir
function mergeList(base, local, remote) {
  const before = byId(base);
  const here = byId(local);
  const there = byId(remote);
  const result = [];
  for (const item of remote) {
    const mine = here.get(item.id);
    const old = before.get(item.id);
    if (!mine) {
      if (!old) result.push(item); // diğer cihazda eklenmiş
      continue;
    }
    const merged = {};
    for (const key of new Set([...Object.keys(item), ...Object.keys(mine)])) {
      const value = pick(old?.[key], mine[key], item[key]);
      if (value !== undefined) merged[key] = value;
    }
    result.push(merged);
  }
  return [...result, ...local.filter((item) => !there.has(item.id) && !before.has(item.id))];
}

// ---- Sayaç ----------------------------------------------------
const times = (item) => (item ? item.count ?? 1 : 0);

function mergeMark(base, local, remote, first) {
  const counted = local?.count !== undefined || remote?.count !== undefined;
  let count;
  if (!counted) count = pick(times(base), times(local), times(remote));
  // İlk birleşmede hangisinin eklendiği bilinmez, iki kez saymamak için büyüğü
  else if (first) count = Math.max(times(local), times(remote));
  // Telefonda 2, bilgisayarda 1 eklendiyse toplam 3 artar
  else count = Math.min(times(remote) + times(local) - times(base), MAX_COUNT);
  if (count <= 0) return null;
  const { title, points } = pick(base, local, remote) ?? local ?? remote;
  return counted ? { title, points, count } : { title, points };
}

function mergeLog(base, local, remote, first) {
  const log = {};
  for (const day of [...new Set([...Object.keys(remote), ...Object.keys(local)])].sort()) {
    const items = {};
    for (const id of new Set([...Object.keys(remote[day] ?? {}), ...Object.keys(local[day] ?? {})])) {
      const mark = mergeMark(base[day]?.[id], local[day]?.[id], remote[day]?.[id], first);
      if (mark) items[id] = mark;
    }
    if (Object.keys(items).length > 0) log[day] = items;
  }
  return log;
}

// İlk birleşmede iki cihazda ayrı ayrı yazılmış aynı girdi ("Su iç, +1")
// listede iki kez görünmesin diye buradakine ortak kayıttaki kimliği ve
// yazılışı verir
function alignEntries(local, remote) {
  const nameOf = (e) => `${e.title.trim().toLocaleLowerCase('tr')} ${e.points}`;
  const here = byId(local.entries);
  const free = remote.entries.filter((e) => !here.has(e.id));
  const ids = new Map();
  for (const entry of local.entries) {
    if (remote.entries.some((e) => e.id === entry.id)) continue;
    const at = free.findIndex((e) => nameOf(e) === nameOf(entry));
    if (at >= 0) ids.set(entry.id, free.splice(at, 1)[0]);
  }
  if (ids.size === 0) return local;
  const rename = (id) => ids.get(id)?.id ?? id;
  return {
    ...local,
    entries: local.entries.map((e) => ({ ...e, id: rename(e.id), title: ids.get(e.id)?.title ?? e.title })),
    log: Object.fromEntries(
      Object.entries(local.log).map(([day, items]) => [
        day,
        Object.fromEntries(Object.entries(items).map(([id, item]) => [rename(id), item])),
      ]),
    ),
  };
}

// ---- Bölüm ----------------------------------------------------
// Önce olanlar (biten günler, işaretler) birleşir, sonra canlar ve ilerleme
// bu günlere göre yeniden hesaplanır. Böylece dün telefonda biten gün,
// bilgisayar ondan habersizken "kaçırıldı" saymış olsa da can götürmez.
function mergeLevel(base, local, remote, today) {
  if (same(local, remote) || same(base, local)) return remote;
  if (same(base, remote)) return local;

  const mergedTasks = mergeList(base?.tasks, local.tasks, remote.tasks);
  const tasks = mergedTasks.length > 0 ? mergedTasks : remote.tasks;
  // Bir taraf bölümü bitirdiyse, bittiği süre geçerlidir
  const finisher = [local, remote].find((l) => l.completedOn && !base?.completedOn);

  const [a, r] = [local.checks, remote.checks];
  let checks = a.day > r.day ? a : r;
  if (a.day === r.day) {
    checks = { day: a.day, ids: mergeSet(base?.checks.day === a.day ? base.checks.ids : [], a.ids, r.ids) };
  }

  // Haftalık görevlerin yapıldığı günler
  const weekly = tasks.filter((t) => t.perWeek);
  const marks = Object.fromEntries(
    weekly.map((t) => {
      const of = (l) => l?.marks?.[t.id] ?? [];
      return [t.id, mergeSet(of(base), of(local), of(remote)).sort()];
    }),
  );
  const facts = weekly.length > 0 ? { ...remote, tasks, marks } : { ...remote, tasks };
  if (weekly.length === 0) delete facts.marks;

  const days = new Set(mergeSet(base?.doneDays ?? [], local.doneDays, remote.doneDays));
  // Görevlerin yarısı telefonda, yarısı bilgisayarda işaretlendiyse gün biter
  if (dayDone(facts, checks.day, checks.ids)) days.add(checks.day);
  else if (checks.day >= today) days.delete(checks.day);
  const doneDays = [...days].sort();

  // Biten günlerle çelişmeyen en güncel hesap. Yoksa bölümün başından sayılır.
  const upTo = (list, day) => list.filter((d) => d <= day).sort();
  const source = [remote, local, base]
    .filter((l) => l && same(upTo(l.doneDays, l.reviewed), upTo(doneDays, l.reviewed)) && !l.missed.some((d) => days.has(d)))
    .sort((x, y) => y.reviewed.localeCompare(x.reviewed))[0];

  return replayLevel(
    {
      ...facts,
      name: pick(base?.name, local.name, remote.name),
      days: finisher?.days ?? pick(base?.days, local.days, remote.days),
      checks,
      doneDays,
    },
    source,
    [local.completedOn, remote.completedOn],
    today,
  );
}

export const runningLevel = (state) => state.levels.find((l) => !l.completedOn);

function mergeLevels(base, local, remote, today) {
  const before = byId(base);
  const here = byId(local);
  const there = byId(remote);
  const all = [];
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const [mine, theirs] = [here.get(id), there.get(id)];
    if (!mine || !theirs) {
      if (!before.has(id)) all.push(mine ?? theirs); // yalnızca bir yerde kurulmuş
      continue;
    }
    // Arkasından yeni bölüm başlamışsa bitmiş hâli geçerlidir
    const finished = [theirs, mine].find((l) => l.completedOn);
    const followed = finished && [...local, ...remote].some((l) => l.id !== id && l.startDay > finished.completedOn);
    all.push(followed ? finished : mergeLevel(before.get(id), mine, theirs, today));
  }
  const order = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const completed = all
    .filter((l) => l.completedOn)
    .sort((x, y) => order(x.completedOn, y.completedOn) || order(x.startDay, y.startDay));
  // Aynı anda tek bölüm sürer. İki cihazda ayrı bölüm kurulduysa ilerisi kalır.
  const running = all
    .filter((l) => !l.completedOn)
    .sort((x, y) => progress(y) - progress(x) || order(x.startDay, y.startDay) || order(x.id, y.id));
  return [...completed, ...running.slice(0, 1)];
}

// ---- Hepsi ----------------------------------------------------
export function merge(base, localState, remote, today) {
  const first = base === null;
  const local = first ? alignEntries(localState, remote) : localState;
  return {
    version: remote.version,
    entries: mergeList(base?.entries, local.entries, remote.entries),
    log: mergeLog(base?.log ?? {}, local.log, remote.log, first),
    levels: mergeLevels(base?.levels, local.levels, remote.levels, today),
  };
}

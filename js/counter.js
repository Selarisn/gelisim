// =============================================================
// counter.js
// Sayaç sayfasının kuralları. Buradaki fonksiyonlar ekrana dokunmaz:
// eski durumu alır, yeni durumu döndürür. Böylece kolayca test edilir.
//
// entries: kullanıcının tanımladığı girdiler  { id, title, points, multi }
//          points artıysa olumlu (yeşil), eksiyse olumsuz (kırmızı)
//          multi: true ise günde birden fazla kez işaretlenir
// log:     hangi gün ne işaretlendi  { gün: { girdiId: { title, points, count } } }
//          count yalnızca çok kez işaretlenen girdilerde yazılır
// =============================================================

import { addDays, periodRange } from './dates.js';

export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const MAX_COUNT = 99;

// Kayıttaki bir işaretin kaç kez yapıldığı
const times = (item) => (item ? item.count ?? 1 : 0);

const makeEntry = (id, { title, points, multi }) => (multi ? { id, title, points, multi: true } : { id, title, points });

export function addEntry(state, data) {
  return { ...state, entries: [...state.entries, makeEntry(newId(), data)] };
}

export function updateEntry(state, id, data) {
  return { ...state, entries: state.entries.map((e) => (e.id === id ? makeEntry(id, data) : e)) };
}

// Sadece listeden siler. Geçmiş kayıtlar log içinde durmaya devam eder.
export function removeEntry(state, id) {
  return { ...state, entries: state.entries.filter((e) => e.id !== id) };
}

// Bir girdinin o gün kaç kez yapıldığını yazar, 0 işareti kaldırır
export function setCount(state, id, day, count) {
  const dayLog = { ...state.log[day] };
  const entry = state.entries.find((e) => e.id === id);
  const source = dayLog[id] ?? entry;
  if (!source) return state;
  if (count <= 0) {
    delete dayLog[id];
  } else {
    // Puanı o anki haliyle yazıyoruz, girdi sonradan değişse de geçmiş bozulmaz
    dayLog[id] = { title: source.title, points: source.points };
    if (entry?.multi) dayLog[id].count = Math.min(count, MAX_COUNT);
  }
  const log = { ...state.log, [day]: dayLog };
  if (Object.keys(dayLog).length === 0) delete log[day];
  return { ...state, log };
}

// Satıra dokununca: çok kezlik girdide sayı artar, diğerlerinde işaret
// konur ya da geri alınır
export function toggleEntry(state, id, day) {
  const count = times(state.log[day]?.[id]);
  const multi = state.entries.find((e) => e.id === id)?.multi;
  return setCount(state, id, day, multi ? count + 1 : 1 - Math.min(count, 1));
}

// Gün görünümündeki kutucuklar
export function dayRows(state, day) {
  const dayLog = state.log[day] ?? {};
  const rows = state.entries.map((e) => ({
    id: e.id,
    title: e.title,
    // İşaretliyse kayda yazılan puan gösterilir ki liste ile toplam tutsun
    points: dayLog[e.id]?.points ?? e.points,
    checked: Boolean(dayLog[e.id]),
    multi: Boolean(e.multi),
    count: times(dayLog[e.id]),
  }));
  // Bugün işaretlenip sonra silinen girdiler de toplamda var, listede de görünsün
  const known = new Set(state.entries.map((e) => e.id));
  for (const [id, item] of Object.entries(dayLog)) {
    if (!known.has(id)) rows.push({ id, ...item, count: times(item), checked: true, multi: false, deleted: true });
  }
  return rows;
}

// Bir dönemin yeşil/kırmızı toplamı ve girdi girdi özeti
export function summarize(state, period, today) {
  const { start, end } = periodRange(period, today);
  const titles = new Map(state.entries.map((e) => [e.id, e.title]));
  const rows = new Map();
  let positive = 0;
  let negative = 0;

  for (const day of Object.keys(state.log).sort()) {
    if (day < start || day > end) continue;
    for (const [id, item] of Object.entries(state.log[day])) {
      const sum = item.points * times(item);
      if (sum > 0) positive += sum;
      else negative -= sum; // kırmızı sayaç da yukarı doğru sayar
      const row = rows.get(id) ?? { id, count: 0, sum: 0 };
      row.title = titles.get(id) ?? item.title;
      row.count += times(item);
      row.sum += sum;
      rows.set(id, row);
    }
  }

  return {
    positive,
    negative,
    net: positive - negative,
    rows: [...rows.values()].sort((a, b) => b.sum - a.sum),
  };
}

// Grafiğin sütunları: yılda ay ay, diğer dönemlerde gün gün
export function columns(state, period, today) {
  const { start, end } = periodRange(period, today);
  const result = [];
  if (period === 'year') {
    for (let m = 1; m <= 12; m += 1) result.push(`${start.slice(0, 4)}-${String(m).padStart(2, '0')}`);
  } else {
    for (let day = start; day <= end; day = addDays(day, 1)) result.push(day);
  }
  const size = result[0].length; // "2026-12" ya da "2026-12-20"
  const sums = new Map(result.map((key) => [key, { key, positive: 0, negative: 0, current: key === today.slice(0, size) }]));
  for (const [day, items] of Object.entries(state.log)) {
    const column = sums.get(day.slice(0, size));
    if (!column) continue;
    for (const item of Object.values(items)) {
      const sum = item.points * times(item);
      if (sum > 0) column.positive += sum;
      else column.negative -= sum;
    }
  }
  return [...sums.values()];
}

// =============================================================
// counter.js
// Sayaç sayfasının kuralları. Buradaki fonksiyonlar ekrana dokunmaz:
// eski durumu alır, yeni durumu döndürür. Böylece kolayca test edilir.
//
// entries: kullanıcının tanımladığı girdiler  { id, title, points }
//          points artıysa olumlu (yeşil), eksiyse olumsuz (kırmızı)
// log:     hangi gün ne işaretlendi  { gün: { girdiId: { title, points } } }
// =============================================================

import { addDays, periodRange } from './dates.js';

export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function addEntry(state, { title, points }) {
  return { ...state, entries: [...state.entries, { id: newId(), title, points }] };
}

export function updateEntry(state, id, { title, points }) {
  return {
    ...state,
    entries: state.entries.map((e) => (e.id === id ? { ...e, title, points } : e)),
  };
}

// Sadece listeden siler. Geçmiş kayıtlar log içinde durmaya devam eder.
export function removeEntry(state, id) {
  return { ...state, entries: state.entries.filter((e) => e.id !== id) };
}

// Kutucuğa dokununca: işaretli değilse işaretle, işaretliyse geri al
export function toggleEntry(state, id, day) {
  const dayLog = { ...state.log[day] };
  if (dayLog[id]) {
    delete dayLog[id];
  } else {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return state;
    // Puanı o anki haliyle yazıyoruz, girdi sonradan değişse de geçmiş bozulmaz
    dayLog[id] = { title: entry.title, points: entry.points };
  }
  const log = { ...state.log, [day]: dayLog };
  if (Object.keys(dayLog).length === 0) delete log[day];
  return { ...state, log };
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
  }));
  // Bugün işaretlenip sonra silinen girdiler de toplamda var, listede de görünsün
  const known = new Set(state.entries.map((e) => e.id));
  for (const [id, item] of Object.entries(dayLog)) {
    if (!known.has(id)) rows.push({ id, ...item, checked: true, deleted: true });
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
    for (const [id, { title, points }] of Object.entries(state.log[day])) {
      if (points > 0) positive += points;
      else negative -= points; // kırmızı sayaç da yukarı doğru sayar
      const row = rows.get(id) ?? { id, title, count: 0, sum: 0 };
      row.title = titles.get(id) ?? title;
      row.count += 1;
      row.sum += points;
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
    for (const { points } of Object.values(items)) {
      if (points > 0) column.positive += points;
      else column.negative -= points;
    }
  }
  return [...sums.values()];
}

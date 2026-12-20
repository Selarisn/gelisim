// =============================================================
// store.js
// Verileri telefonda saklar (localStorage) ve yedek dosyasını okur.
// =============================================================

import { isDayKey } from './dates.js';
import { upgradeLevel } from './levels.js';

export const STORAGE_KEY = 'gelisim';
export const VERSION = 2; // 2: bölümlere can eklendi

export const emptyState = () => ({ version: VERSION, entries: [], log: {}, levels: [] });

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.length > 0;
const isPoints = (v) => Number.isInteger(v) && v !== 0;
const isCount = (v) => Number.isInteger(v) && v >= 0;

const isEntry = (e) => isObject(e) && isText(e.id) && isText(e.title) && isPoints(e.points);

const isLog = (log) =>
  isObject(log) &&
  Object.entries(log).every(
    ([day, items]) =>
      isDayKey(day) &&
      isObject(items) &&
      Object.values(items).every((i) => isObject(i) && isText(i.title) && isPoints(i.points)),
  );

// Her sürümde aynı olan alanlar
const isBaseLevel = (l) =>
  isObject(l) &&
  isText(l.id) &&
  isText(l.name) &&
  isCount(l.days) &&
  l.days > 0 &&
  Array.isArray(l.tasks) &&
  l.tasks.length > 0 &&
  l.tasks.every((t) => isObject(t) && isText(t.id) && isText(t.title)) &&
  isDayKey(l.startDay) &&
  Array.isArray(l.doneDays) &&
  l.doneDays.every(isDayKey) &&
  isObject(l.checks) &&
  isDayKey(l.checks.day) &&
  Array.isArray(l.checks.ids) &&
  isCount(l.lost) &&
  (l.completedOn === null || isDayKey(l.completedOn));

const isLevel = (l) =>
  isBaseLevel(l) &&
  isDayKey(l.runStart) &&
  isDayKey(l.reviewed) &&
  Array.isArray(l.missed) &&
  l.missed.every(isDayKey) &&
  isCount(l.best) &&
  isCount(l.spent);

const isOldLevel = (l) => isBaseLevel(l) && isCount(l.seen);

// Yazıyı duruma çevirir. Dosya bozuksa veya başka bir uygulamanınsa hata verir.
export function parseState(text) {
  const data = JSON.parse(text);
  const valid =
    isObject(data) &&
    (data.version === VERSION || data.version === 1) &&
    Array.isArray(data.entries) &&
    data.entries.every(isEntry) &&
    isLog(data.log) &&
    Array.isArray(data.levels) &&
    data.levels.every(data.version === 1 ? isOldLevel : isLevel);
  if (!valid) throw new Error('Geçersiz veri');
  const levels = data.version === 1 ? data.levels.map(upgradeLevel) : data.levels;
  return { version: VERSION, entries: data.entries, log: data.log, levels };
}

export function load(storage) {
  const text = storage.getItem(STORAGE_KEY);
  if (text === null) return emptyState();
  try {
    return parseState(text);
  } catch {
    // Okunamayan veriyi silmek yerine kenara koyuyoruz, belki kurtarılır
    storage.setItem(`${STORAGE_KEY}-bozuk`, text);
    return emptyState();
  }
}

export function save(storage, state) {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// =============================================================
// dates.js
// Tarih işleri. Bütün uygulamada bir gün "2026-12-20" gibi bir
// yazıyla tutulur. Bu yazılar alfabetik sıralanınca tarih sırası da
// doğru çıkar, o yüzden < ve > ile karşılaştırabiliriz.
// =============================================================

const DAY_MS = 24 * 60 * 60 * 1000;

// Gün gece yarısı değil 04.30'da değişir: gece 02.00 hâlâ önceki gündür
const DAY_START_MINUTES = 4 * 60 + 30;

// Telefonun saatine göre bugünün yazısı. Saat ve tarihi yerel okuyup
// hesabı UTC'de yapıyoruz ki yaz saati geçişleri sonucu kaydırmasın.
export function dayKey(date = new Date()) {
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes());
  return fromUtc(new Date(local - DAY_START_MINUTES * 60 * 1000));
}

// Saat 00.00 ile 04.30 arasında mı? (takvim ilerledi, uygulamanın günü sürüyor)
export const isLateNight = (date = new Date()) =>
  date.getHours() * 60 + date.getMinutes() < DAY_START_MINUTES;

// Hesapları UTC'de yapıyoruz: UTC'de yaz saati yok, her gün tam 24 saat
function toUtc(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date) {
  return date.toISOString().slice(0, 10);
}

// "2026-13-45" gibi gerçekte olmayan günleri de eler
export function isDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = toUtc(value);
  return !Number.isNaN(date.getTime()) && fromUtc(date) === value;
}

export function addDays(key, count) {
  return fromUtc(new Date(toUtc(key).getTime() + count * DAY_MS));
}

// from'dan to'ya kaç gün var (to önceyse eksi)
export const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS);

// Haftanın pazartesisi (getUTCDay: 0 = pazar, 1 = pazartesi ...)
function mondayOf(key) {
  return addDays(key, -((toUtc(key).getUTCDay() + 6) % 7));
}

export const PERIODS = [
  { id: 'day', label: 'Gün' },
  { id: 'week', label: 'Hafta' },
  { id: 'twoWeeks', label: '2 Hafta' },
  { id: 'month', label: 'Ay' },
  { id: 'year', label: 'Yıl' },
];

// Seçilen dönemin ilk ve son günü (ikisi de dahil)
export function periodRange(period, today) {
  const [year, month] = today.split('-');
  const monday = mondayOf(today);
  switch (period) {
    case 'week':
      return { start: monday, end: addDays(monday, 6) };
    case 'twoWeeks': // geçen hafta + bu hafta
      return { start: addDays(monday, -7), end: addDays(monday, 6) };
    case 'month': {
      // Bir sonraki ayın 0. günü = bu ayın son günü
      const last = fromUtc(new Date(Date.UTC(Number(year), Number(month), 0)));
      return { start: `${year}-${month}-01`, end: last };
    }
    case 'year':
      return { start: `${year}-01-01`, end: `${year}-12-31` };
    default:
      return { start: today, end: today };
  }
}

const format = (key, options) =>
  new Intl.DateTimeFormat('tr-TR', { ...options, timeZone: 'UTC' }).format(toUtc(key));

// "19 Aralık 2026"
export const dayLabel = (key) => format(key, { day: 'numeric', month: 'long', year: 'numeric' });

// Ekranda görünen dönem adı: "20 Aralık Pazar", "14 – 20 Aralık" ...
export function periodLabel(period, today) {
  if (period === 'day') return format(today, { day: 'numeric', month: 'long', weekday: 'long' });
  if (period === 'month') return format(today, { month: 'long', year: 'numeric' });
  if (period === 'year') return today.slice(0, 4);
  const { start, end } = periodRange(period, today);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const first = format(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' });
  return `${first} – ${format(end, { day: 'numeric', month: 'long' })}`;
}

// ---- Grafik etiketleri ----------------------------------------
const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
const MONTHS = ['O', 'Ş', 'M', 'N', 'M', 'H', 'T', 'A', 'E', 'E', 'K', 'A'];

// Sütunun altındaki kısa yazı. Ayda yer dar, haftada bir yazılır.
export function columnLabel(period, index) {
  if (period === 'year') return MONTHS[index];
  if (period === 'month') return index % 7 === 0 ? String(index + 1) : '';
  return WEEKDAYS[index % 7];
}

// Dokununca görünen uzun ad: "16 Aralık Çarşamba" veya "Kasım"
export const columnName = (period, key) =>
  period === 'year' ? format(`${key}-01`, { month: 'long' }) : periodLabel('day', key);

// =============================================================
// app.js
// Uygulamanın başladığı yer: veriyi yükler, sekmeleri yönetir,
// gün değişince ekranı yeniler, cihazları eşitler.
// =============================================================

import { dayKey, isLateNight } from './dates.js';
import { isPending, refreshLevel } from './levels.js';
import { same } from './merge.js';
import { STORAGE_KEY, load, save } from './store.js';
import { createSync } from './sync.js';
import { createCounterPage } from './ui-counter.js';
import { openData } from './ui-data.js';
import { createLevelsPage } from './ui-levels.js';
import { h, svg, toast } from './ui.js';

// Sayfaların ortak kullandığı nesne
const app = {
  state: load(localStorage),
  today: dayKey(),

  // Yeni durumu belleğe ve bu cihaza yazar, sonra diğerlerine gönderir
  commit(next) {
    app.state = next;
    updateDot();
    try {
      save(localStorage, next);
    } catch {
      toast('Kaydedilemedi. Cihazında boş yer olduğundan emin ol.');
    }
    sync.queue();
  },

  // Yedekten dönme
  restore(next) {
    app.commit(next);
    reviewLevel();
    app.render();
  },

  render() {
    pages[tab].render();
    // Telefonun üst çubuğu Bölüm sayfasının rengine uysun.
    // İlk etiket geçerli olur, o yoksa index.html'deki lacivert kullanılır.
    const color = pages[tab].themeColor?.();
    if (color) {
      themeMeta.content = color;
      document.head.prepend(themeMeta);
    } else {
      themeMeta.remove();
    }
  },

  menuButton() {
    const dots = [5, 12, 19].map((cx) => svg('circle', { cx, cy: 12, r: 1.8 }));
    return h(
      'button',
      { type: 'button', class: 'icon-button', 'aria-label': 'Eşitleme ve yedek', onclick: () => openData(app, sync) },
      svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ...dots),
    );
  },
};

const pages = { counter: createCounterPage(app), levels: createLevelsPage(app) };
const themeMeta = h('meta', { name: 'theme-color' });
let tab = 'counter';

// ---- Sekmeler -------------------------------------------------
const tabButtons = document.querySelectorAll('[data-tab]');

function showTab(next) {
  tab = next;
  for (const button of tabButtons) {
    if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  document.getElementById('page').replaceChildren(pages[tab].el);
  app.render();
  window.scrollTo(0, 0);
}

for (const button of tabButtons) {
  button.addEventListener('click', () => showTab(button.dataset.tab));
}

// Bugünün bölüm görevleri bitmediyse Bölüm sekmesinde nokta görünür
function updateDot() {
  document.getElementById('pending-dot').hidden = !isPending(app.state.levels.at(-1), app.today);
}

// ---- Eşitleme -------------------------------------------------
const sync = createSync({
  storage: localStorage,
  request: (...args) => fetch(...args),
  today: () => dayKey(),
  onState: adopt,
  onStatus(status) {
    if (status === 'syncing') return;
    // Kullanıcının düzeltmesi gereken hata varsa ••• üstünde nokta çıkar
    const needsUser = !['ok', 'offline', 'github'].includes(status);
    document.documentElement.classList.toggle('sync-problem', needsUser);
  },
});

// Diğer cihazdan ya da sekmeden gelen hâli gösterir
function adopt(next) {
  if (same(next, app.state)) return;
  app.state = next;
  updateDot();
  app.render();
}

// Uygulama başka sekmede de açıksa oradaki değişikliği al
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && e.newValue) adopt(load(localStorage));
});

// ---- Gün değişimi ---------------------------------------------
let late = isLateNight(); // gece notu görünüyor mu

// Geçen günleri değerlendirir: kaçırıldıysa can gider ya da başa dönülür
function reviewLevel() {
  const last = app.state.levels.at(-1);
  if (!last) return;
  const next = refreshLevel(last, app.today);
  if (next === last) return;
  app.commit({ ...app.state, levels: [...app.state.levels.slice(0, -1), next] });
  app.render();
}

// Dün diğer cihazda bitmiş olabilir. Boşuna can gitti görünmesin diye
// önce eşitlenir; internet yavaşsa 4 saniyeden fazla beklenmez.
async function startDay() {
  app.today = dayKey();
  late = isLateNight();
  updateDot();
  app.render();
  if (sync.info && navigator.onLine) {
    await Promise.race([sync.run(), new Promise((resolve) => setTimeout(resolve, 4000))]);
  }
  reviewLevel();
}

function checkDay() {
  if (document.hidden || (dayKey() === app.today && isLateNight() === late)) return false;
  startDay();
  return true;
}

// Uygulama arka plandan dönünce ve açıkken saat 00.00 ya da 04.30 olunca
// gün yenilenir. Ekrandan ayrılırken bekleyen değişiklikler gönderilir.
document.addEventListener('visibilitychange', () => {
  if (!checkDay()) sync.run();
});
window.addEventListener('online', () => sync.run());
setInterval(checkDay, 15_000);
// Açık duran ekran diğer cihazda işaretlenenleri de göstersin
setInterval(() => {
  if (!document.hidden) sync.run();
}, 60_000);

// ---- Başlangıç ------------------------------------------------
showTab('counter');
startDay();

// iPhone'da Safari sekmesi ile ana ekran uygulamasının kayıtları ayrıdır.
// navigator.standalone yalnızca iPhone ve iPad'de vardır.
if (navigator.standalone === false) {
  document.body.prepend(
    h('p', { class: 'install' }, 'Önce Paylaş menüsünden “Ana Ekrana Ekle”yi seç, sonra oradan aç. Burada girdiklerin oraya taşınmaz.'),
  );
}

// Tarayıcıdan verileri kendiliğinden silmemesini iste
navigator.storage?.persist?.();

// İnternetsiz çalışma. Geliştirirken eski dosyalar görünmesin diye
// kendi bilgisayarında kapalı; denemek için adresin sonuna ?sw ekle.
const isLocal = /^(.+\.)?localhost$|^127\.0\.0\.1$/.test(location.hostname);
if ('serviceWorker' in navigator && (!isLocal || location.search === '?sw')) {
  navigator.serviceWorker.register('sw.js');
}

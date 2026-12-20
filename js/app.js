// =============================================================
// app.js
// Uygulamanın başladığı yer: veriyi yükler, sekmeleri yönetir,
// gün değişince ekranı yeniler, yedek almayı sağlar.
// =============================================================

import { dayKey, isLateNight } from './dates.js';
import { isPending, refreshLevel } from './levels.js';
import { load, parseState, save } from './store.js';
import { createCounterPage } from './ui-counter.js';
import { createLevelsPage } from './ui-levels.js';
import { h, openSheet, svg, toast } from './ui.js';

// Sayfaların ortak kullandığı nesne
const app = {
  state: load(localStorage),
  today: dayKey(),

  // Yeni durumu hem belleğe hem telefona yazar
  commit(next) {
    app.state = next;
    updateDot();
    try {
      save(localStorage, next);
    } catch {
      toast('Kaydedilemedi. Telefonunda boş yer olduğundan emin ol.');
    }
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
      { type: 'button', class: 'icon-button', 'aria-label': 'Yedekleme', onclick: openBackup },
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

// ---- Gün değişimi ---------------------------------------------
let late = isLateNight(); // gece notu görünüyor mu

// Son bölümün serisini kontrol eder, gün kaçırıldıysa başa döndürür
function refreshDay() {
  app.today = dayKey();
  late = isLateNight();
  updateDot();
  const last = app.state.levels.at(-1);
  if (!last) return;
  const next = refreshLevel(last, app.today);
  if (next !== last) app.commit({ ...app.state, levels: [...app.state.levels.slice(0, -1), next] });
}

function checkDay() {
  if (document.hidden || (dayKey() === app.today && isLateNight() === late)) return;
  refreshDay();
  app.render();
}

// Uygulama arka plandan dönünce ve açıkken saat 00.00 ya da 04.30 olunca
document.addEventListener('visibilitychange', checkDay);
setInterval(checkDay, 15_000);

// ---- Yedekleme ------------------------------------------------
async function shareBackup() {
  const text = JSON.stringify(app.state, null, 2);
  const file = new File([text], `gelisim-yedek-${app.today}.json`, { type: 'application/json' });
  // iPhone'da paylaşma menüsü açılır, oradan "Dosyalar'a Kaydet" seçilir
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // kullanıcı vazgeçti
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function openBackup() {
  openSheet('Yedekleme', (close) => {
    const result = h('div', { class: 'stack', 'aria-live': 'polite' });

    async function readBackup() {
      const file = input.files[0];
      input.value = ''; // aynı dosya tekrar seçilebilsin
      if (!file) return;
      let restored;
      try {
        restored = parseState(await file.text());
      } catch {
        result.replaceChildren(h('p', { class: 'error' }, 'Bu dosya bir Gelişim yedeği değil ya da bozulmuş.'));
        return;
      }
      const replace = () => {
        app.commit(restored);
        refreshDay();
        close();
        app.render();
        toast('Yedek geri yüklendi.');
      };
      const days = Object.keys(restored.log).length;
      result.replaceChildren(
        h(
          'p',
          {},
          `Yedekte ${restored.entries.length} girdi, ${days} günlük kayıt ve ${restored.levels.length} bölüm var. Şu anki verilerin yerine geçecek.`,
        ),
        h('button', { type: 'button', class: 'danger', onclick: replace }, 'Şu anki verileri değiştir'),
      );
    }

    const input = h('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'visually-hidden',
      'aria-label': 'Yedek dosyası',
      onchange: readBackup,
    });

    return h(
      'div',
      { class: 'stack' },
      h('p', { class: 'hint' }, 'Verilerin yalnızca bu telefonda durur. Uygulamayı silersen onlar da silinir, arada bir yedek al.'),
      h('button', { type: 'button', class: 'primary', onclick: shareBackup }, 'Yedek al'),
      h('button', { type: 'button', class: 'secondary', onclick: () => input.click() }, 'Yedekten geri yükle'),
      input,
      result,
    );
  });
}

// ---- Başlangıç ------------------------------------------------
refreshDay();
showTab('counter');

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

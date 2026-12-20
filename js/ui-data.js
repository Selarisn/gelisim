// =============================================================
// ui-data.js
// Sağ üstteki ••• menüsü: cihazları eşitleme ve yedekleme.
// =============================================================

import { parseState } from './store.js';
import { REPO } from './sync.js';
import { h, openSheet, toast } from './ui.js';

const NEW_REPO = `https://github.com/new?name=${REPO}&visibility=private`;
const NEW_TOKEN =
  'https://github.com/settings/personal-access-tokens/new?name=Gelisim&description=Gelisim+uygulamasinin+cihazlari+esitlemesi+icin&contents=write&expires_in=none';

const ERRORS = {
  offline: 'İnternete ulaşılamadı. Bağlantı gelince kendiliğinden eşitlenecek.',
  token: 'GitHub anahtarı geçersiz ya da süresi dolmuş. Bağlantıyı kesip yeni bir anahtarla yeniden bağlan.',
  repo: `${REPO} deposu bulunamadı. Depoyu oluşturduğundan ve anahtarda onu seçtiğinden emin ol.`,
  public: `${REPO} deposu herkese açık. Kayıtların görünmesin diye GitHub’da depoyu gizli (Private) yap.`,
  permission: 'Anahtarın bu depoya yazma izni yok. Yeni anahtarda “Contents: Read and write” seçili olmalı.',
  data: 'Ortak kayıt okunamadı. Uygulamayı iki cihazda da tamamen kapatıp aç, en yeni sürüme geçsin.',
  github: 'GitHub şu an yanıt vermiyor. Biraz sonra yeniden denenecek.',
};
export const errorText = (code) => ERRORS[code] ?? ERRORS.github;

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const button = (kind, text, onclick) => h('button', { type: 'button', class: kind, onclick }, text);

const timeText = (time) =>
  new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(time);

// ---- Yedek ----------------------------------------------------
async function shareBackup(app) {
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

function backupSection(app, connected, close) {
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
      app.restore(restored);
      close();
      toast('Yedek geri yüklendi.');
    };
    const days = Object.keys(restored.log).length;
    result.replaceChildren(
      h(
        'p',
        {},
        `Yedekte ${restored.entries.length} girdi, ${days} günlük kayıt ve ${restored.levels.length} bölüm var. Şu anki verilerin yerine geçecek${connected ? ', diğer cihazında da' : ''}.`,
      ),
      button('danger', 'Şu anki verileri değiştir', replace),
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
    'section',
    { class: 'stack' },
    h('h3', {}, 'Yedek'),
    connected
      ? null
      : h('p', { class: 'hint' }, 'Verilerin yalnızca bu cihazda durur. Uygulamayı silersen onlar da silinir, arada bir yedek al.'),
    button('secondary', 'Yedek al', () => shareBackup(app)),
    button('secondary', 'Yedekten geri yükle', () => input.click()),
    input,
    result,
  );
}

// ---- Eşitleme -------------------------------------------------
function connectedSection(sync, close) {
  const line = h('p', { role: 'status' });
  const show = () => {
    const { lastSync } = sync.info;
    line.className = sync.status === 'ok' ? 'hint' : 'error';
    line.textContent =
      sync.status === 'ok' ? `Cihazların bağlı. Son eşitleme: ${lastSync ? timeText(lastSync) : 'henüz yok'}` : errorText(sync.status);
  };
  if (sync.status === 'syncing') {
    line.className = 'hint';
    line.textContent = 'Eşitleniyor…';
    sync.run().then(() => sync.info && show());
  } else {
    show();
  }

  async function syncNow(e) {
    const el = e.currentTarget;
    el.disabled = true;
    line.className = 'hint';
    line.textContent = 'Eşitleniyor…';
    await sync.run();
    el.disabled = false;
    if (sync.info) show();
  }

  // İlk dokunuş sorar, ikincisi keser
  function askDisconnect(e) {
    if (!e.target.dataset.sure) {
      e.target.dataset.sure = '1';
      e.target.textContent = 'Kesmek için tekrar dokun';
      return;
    }
    sync.disconnect();
    close();
    toast('Bağlantı kesildi. Verilerin bu cihazda duruyor.');
  }

  return h(
    'section',
    { class: 'stack' },
    h('h3', {}, 'Eşitleme'),
    line,
    button('primary', 'Şimdi eşitle', syncNow),
    button('danger', 'Bu cihazın bağlantısını kes', askDisconnect),
  );
}

function openConnect(sync) {
  openSheet('Cihazlarını birleştir', (close) => {
    const token = h('input', {
      type: 'text',
      placeholder: 'github_pat_…',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
    });
    const error = h('p', { class: 'error', role: 'alert' });
    const choice = h('div', { class: 'stack' });
    const submitButton = h('button', { type: 'submit', class: 'primary' }, 'Bağlan');

    // İki cihazda ayrı bölüm sürüyorsa hangisinin kalacağını sorar
    const chooseLevel = (mine, theirs) =>
      new Promise((resolve) => {
        const option = (level, where, answer) =>
          button('secondary', `${level.name} (${where}, ${level.doneDays.length} gün yapıldı)`, () => {
            choice.replaceChildren();
            resolve(answer);
          });
        choice.replaceChildren(
          h('p', {}, 'İki cihazda ayrı bölüm sürüyor. Hangisiyle devam edeceksin? Diğeri silinir.'),
          option(mine, 'bu cihaz', 'local'),
          option(theirs, 'diğer cihaz', 'remote'),
        );
        choice.scrollIntoView({ block: 'nearest' });
      });

    async function submit(e) {
      e.preventDefault();
      if (submitButton.disabled) return;
      const value = token.value.trim();
      if (!value) {
        error.textContent = 'Önce anahtarı yapıştır.';
        token.focus();
        return;
      }
      error.textContent = '';
      submitButton.disabled = true;
      submitButton.textContent = 'Bağlanıyor…';
      try {
        await sync.connect(value, chooseLevel);
        token.value = '';
        close();
        toast('Bağlandı. Verilerin birleşti.');
      } catch (problem) {
        error.textContent =
          problem.code === 'token' ? 'GitHub bu anahtarı kabul etmedi. Tamamını kopyaladığından emin ol.' : errorText(problem.code);
      }
      submitButton.disabled = false;
      submitButton.textContent = 'Bağlan';
    }

    return h(
      'form',
      { novalidate: true, onsubmit: submit },
      h('p', { class: 'hint' }, 'Verilerin GitHub hesabındaki, yalnızca senin görebildiğin bir depoda buluşur. Telefonunda da bilgisayarında da bir kez bağlan.'),
      h(
        'ol',
        { class: 'steps' },
        h('li', {}, link(NEW_REPO, 'Gizli depoyu oluştur'), '. Bunu yalnızca ilk cihazda yap.'),
        h(
          'li',
          {},
          link(NEW_TOKEN, 'Anahtar oluştur'),
          '. Repository access altında ',
          h('strong', {}, 'Only select repositories'),
          ' ile ',
          h('strong', {}, REPO),
          ' deposunu seç, sonra Generate token’a bas.',
        ),
        h('li', {}, 'Anahtarı kopyalayıp buraya yapıştır.'),
      ),
      h('label', { class: 'field' }, h('span', {}, 'GitHub anahtarı'), token),
      error,
      choice,
      submitButton,
      h('p', { class: 'hint' }, 'Anahtar yalnızca bu cihazda saklanır, yedeklere yazılmaz.'),
    );
  });
}

export function openData(app, sync) {
  openSheet('Verilerin', (close) => {
    const connected = Boolean(sync.info);
    const join = () => {
      close();
      openConnect(sync);
    };
    return h(
      'div',
      { class: 'stack wide' },
      connected
        ? connectedSection(sync, close)
        : h(
            'section',
            { class: 'stack' },
            h('h3', {}, 'Eşitleme'),
            h('p', { class: 'hint' }, 'Telefonunda ve bilgisayarında işaretlediklerin tek yerde birleşsin.'),
            button('primary', 'Cihazlarımı birleştir', join),
          ),
      backupSection(app, connected, close),
    );
  });
}

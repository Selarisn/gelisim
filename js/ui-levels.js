// =============================================================
// ui-levels.js
// 2. sayfa: bölüm, gün gün ilerleyen yol ve bugünün görevleri.
// =============================================================

import { dayLabel, isLateNight } from './dates.js';
import {
  MAX_PER_WEEK, WEEK, checkedIds, createLevel, editLevel, isTodayDone, lives, livesFor, nextStartDay, progress, refreshLevel,
  toggleTask, weekStatus,
} from './levels.js';
import { checkRow, h, lateNote, numberChoice, openSheet, svg } from './ui.js';

// ---- Renkler --------------------------------------------------
// Her bölümün kendi rengi ve üstüne yazılan koyu tonu.
// Bölümler renklerden fazlaysa baştan başlar.
const COLORS = [
  { base: '#ffbc1f', ink: '#3b2a00' }, // sarı
  { base: '#2cc7bd', ink: '#00322f' }, // turkuaz
  { base: '#ff86b8', ink: '#4a0a2b' }, // pembe
  { base: '#5fb0ff', ink: '#05294d' }, // mavi
  { base: '#b1dc3f', ink: '#263500' }, // fıstık yeşili
  { base: '#b199ff', ink: '#22105a' }, // mor
];
const colorOf = (number) => COLORS[(number - 1) % COLORS.length];

function paint(element, number) {
  const { base, ink } = colorOf(number);
  element.style.setProperty('--level', base);
  element.style.setProperty('--level-ink', ink);
  return element;
}

// ---- Yol çizimi ----------------------------------------------
const PER_ROW = 7; // bir sırada 7 gün = 1 hafta
const MAX_ROWS = 5; // uzun bölümlerde yalnızca bulunduğun yerin çevresi görünür
const WIDTH = 340;
const SIDE = 40;
const TOP = 26;
const ROW_GAP = 54;
const STEP = (WIDTH - SIDE * 2) / (PER_ROW - 1);

// Sıralar yılan gibi gider: biri soldan sağa, sonraki sağdan sola
function pointOf(index, firstRow) {
  const row = Math.floor(index / PER_ROW);
  const col = index % PER_ROW;
  const x = SIDE + STEP * (row % 2 === 0 ? col : PER_ROW - 1 - col);
  return { x, y: TOP + (row - firstRow) * ROW_GAP, row };
}

function pathThrough(from, to, firstRow) {
  let d = '';
  for (let i = from; i <= to; i += 1) {
    const p = pointOf(i, firstRow);
    if (i === from) {
      d = `M${p.x} ${p.y}`;
    } else if (i % PER_ROW === 0) {
      // Sıra sonu: yarım daire ile alt sıraya dön
      const r = ROW_GAP / 2;
      d += `A${r} ${r} 0 0 ${p.row % 2} ${p.x} ${p.y}`;
    } else {
      d += `L${p.x} ${p.y}`;
    }
  }
  return d;
}

// justDone: gün şimdi bitti, yol yeni durağa doğru akarak dolsun
function drawPath(level, done, todayDone, justDone) {
  const rows = Math.ceil(level.days / PER_ROW);
  const current = Math.min(todayDone ? done - 1 : done, level.days - 1);
  const currentRow = Math.floor(current / PER_ROW);
  const firstRow = Math.max(0, Math.min(currentRow - 2, rows - MAX_ROWS));
  const lastRow = Math.min(rows, firstRow + MAX_ROWS) - 1;
  const first = firstRow * PER_ROW;
  const last = Math.min(level.days, (lastRow + 1) * PER_ROW) - 1;

  const root = svg('svg', {
    class: 'path',
    viewBox: `0 0 ${WIDTH} ${TOP * 2 + (lastRow - firstRow) * ROW_GAP}`,
    role: 'img',
    'aria-label': `${level.days} günün ${done} günü tamamlandı`,
  });
  root.append(svg('path', { class: 'track', d: pathThrough(first, last, firstRow) }));
  const reached = Math.min(done - 1, last);
  const flows = justDone && reached > first;
  const settled = flows ? reached - 1 : reached;
  if (settled > first) root.append(svg('path', { class: 'track done', d: pathThrough(first, settled, firstRow) }));
  if (flows) root.append(svg('path', { class: 'track done flow', pathLength: 1, d: pathThrough(settled, reached, firstRow) }));
  for (let i = first; i <= last; i += 1) {
    const { x, y } = pointOf(i, firstRow);
    let state = '';
    if (i < done) state = 'done';
    else if (i === current) state = 'now';
    if (justDone && i === reached) state += ' arrive';
    // Son gün biraz daha büyük: hedef orası
    const circle = svg('circle', { cx: x, cy: y, r: i === level.days - 1 ? 18 : 14 });
    const text = svg('text', { x, y: y + 4.5 }, String(i + 1));
    root.append(svg('g', { class: `stop ${state}` }, circle, text));
  }
  if (justDone) {
    const { x, y } = pointOf(reached, firstRow);
    root.append(svg('g', { transform: `translate(${x} ${y})` }, ...dust()));
  }
  return root;
}

// Gün bitince durağın çevresine saçılan küçük noktalar
function dust() {
  const count = 10;
  return Array.from({ length: count }, (_, i) => {
    const dot = svg('circle', { class: i % 2 ? 'dust light' : 'dust', r: 3.5 });
    dot.style.setProperty('--angle', `${(360 / count) * i}deg`);
    dot.style.setProperty('--far', `${i % 2 ? 44 : 32}px`);
    return dot;
  });
}

// Bölüm bitince büyük rakamın çevresine saçılan renkli noktalar
function sparks() {
  const count = 24;
  const dots = Array.from({ length: count }, (_, i) => {
    const dot = h('i');
    dot.style.setProperty('--angle', `${(360 / count) * i}deg`);
    dot.style.setProperty('--far', `${[110, 170, 230][i % 3]}px`);
    dot.style.setProperty('--spark', i % 4 === 0 ? '#ffffff' : COLORS[i % COLORS.length].base);
    return dot;
  });
  return h('span', { class: 'sparks', 'aria-hidden': 'true' }, dots);
}

// Kalan canlar dolu, kullanılanlar boş kalp
const HEART = 'M12 20.5C5.5 16 3 12.6 3 9a4.7 4.7 0 0 1 9-2.2A4.7 4.7 0 0 1 21 9c0 3.6-2.5 7-9 11.5z';
const MAX_HEARTS = 5; // daha fazlası sığmaz, "8 / 12" diye yazılır

// losing: az önce giden can sayısı, o kalpler dolu başlayıp boşalır
function hearts(level, losing) {
  const { total, left } = lives(level);
  if (total === 0 || level.completedOn) return null;
  const heart = (state) =>
    svg('svg', { class: `heart ${state}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: HEART }));
  const few = total <= MAX_HEARTS;
  const stateOf = (i) => {
    if (i < left) return 'full';
    return i < left + losing ? 'losing' : '';
  };
  return h(
    'p',
    { class: 'hearts' },
    h('span', { class: 'visually-hidden' }, `${total} candan ${left} can kaldı`),
    few ? Array.from({ length: total }, (_, i) => heart(stateOf(i))) : [heart(left > 0 ? 'full' : ''), h('span', { 'aria-hidden': 'true' }, `${left} / ${total}`)],
  );
}

// ---- Sayfa ----------------------------------------------------
export function createLevelsPage(app) {
  const el = h('div', { class: 'page' });

  // Sıradaki bölüm hep listenin sonundadır
  const current = () => app.state.levels.at(-1);
  const currentNumber = () => app.state.levels.length;

  function replaceCurrent(level) {
    app.commit({ ...app.state, levels: [...app.state.levels.slice(0, -1), level] });
  }

  const topbar = () =>
    h(
      'header',
      { class: 'topbar' },
      h('div', {}, h('h1', { class: 'page-title' }, `Bölüm ${currentNumber() || 1}`), isLateNight() ? lateNote() : null),
      app.menuButton(),
    );

  // Can kaybı animasyonu her kayıp için bir kez oynar
  let shownLoss = null;
  function newlyLost(level) {
    const key = `${level.id} ${level.reviewed}`;
    if (level.spent === 0 || shownLoss === key) return 0;
    shownLoss = key;
    return level.spent;
  }

  // Üstteki renkli alan: numara, ad, durum ve yol
  function hero({ name, status, hearts: heartRow, path, celebrate }) {
    return h(
      'section',
      { class: 'hero' },
      topbar(),
      h(
        'div',
        { class: 'hero-main' },
        h('span', { class: 'level-number', 'aria-hidden': 'true' }, String(currentNumber() || 1), celebrate ? sparks() : null),
        h(
          'div',
          {},
          h('p', { class: 'level-name' }, name),
          status ? h('p', { class: 'level-status', role: 'status' }, status) : null,
          heartRow,
        ),
      ),
      path,
    );
  }

  function renderEmpty() {
    el.replaceChildren(
      hero({ name: 'İlk bölümün seni bekliyor' }),
      h(
        'div',
        { class: 'empty-state' },
        h('p', {}, 'Her gün ya da haftanın birkaç günü yapacağın görevleri seç. Her 7 güne 1 can verilir, kaçırdığın gün bir can götürür. Canın bitince kaçırırsan bölümün başına dönersin.'),
        h('button', { type: 'button', class: 'primary', onclick: () => openForm() }, 'Bölümü kur'),
      ),
    );
  }

  function statusText(level, done, todayDone) {
    if (level.completedOn) return `${level.days} günün hepsi tamam`;
    if (app.today < level.startDay) return `Yarın başlıyor, ${level.days} gün sürecek`;
    if (todayDone) return `${done} / ${level.days} gün tamam, yarın devam`;
    return `${done + 1}. gün / ${level.days}`;
  }

  // Gün kaçırıldıysa ne olduğunu anlatır
  function noticeText(level) {
    const { total, left } = lives(level);
    if (level.lost > 0) {
      const renewed = total > 0 ? ', canların yenilendi' : '';
      return `Bölüm ${currentNumber()} yeniden başlıyor${renewed}. En iyi ilerlemen: ${level.best} gün.`;
    }
    if (level.spent > 0) {
      const rest = left > 0 ? `${left} canın kaldı.` : 'Canın kalmadı, bir gün daha kaçırırsan bölüm baştan başlar.';
      return `${level.spent} gün kaçırdın, ${level.spent} can gitti. ${rest}`;
    }
    return null;
  }

  // Haftalık görevin altındaki küçük yazı: "Bu hafta 1/3 · 4 gün kaldı"
  function weekNote(level, task, checked, waiting) {
    if (!task.perWeek) return null;
    if (waiting) return `${WEEK} günde ${task.perWeek}`;
    const { before, left, required } = weekStatus(level, task, app.today);
    const count = before + (checked ? 1 : 0);
    let tail = left === 1 ? 'bugün son gün' : `${left} gün kaldı`;
    if (count >= task.perWeek) tail = 'tamam';
    else if (required && !checked) tail = 'bugün yapmalısın';
    return `Bu hafta ${count}/${task.perWeek} · ${tail}`;
  }

  function taskList(level, waiting) {
    const ids = checkedIds(level, app.today);
    return h(
      'section',
      { class: 'list' },
      h(
        'div',
        { class: 'list-head' },
        h('h2', {}, waiting ? 'Yarının görevleri' : 'Bugünün görevleri'),
        level.completedOn
          ? null
          : h('button', { type: 'button', class: 'text-button', onclick: () => openForm(level) }, 'Düzenle'),
      ),
      level.tasks.map((task) => {
        const note = weekNote(level, task, ids.includes(task.id), waiting);
        return checkRow({
          title: [task.title, note ? h('small', {}, note) : null],
          tone: 'level',
          checked: ids.includes(task.id),
          disabled: waiting,
          onToggle: (e) => onToggle(task.id, e.currentTarget),
        });
      }),
    );
  }

  function pastLevels() {
    const past = app.state.levels.slice(0, -1);
    if (past.length === 0) return null;
    const items = past.map((l, i) =>
      h(
        'li',
        {},
        paint(
          h(
            'button',
            { type: 'button', class: 'row level past', onclick: () => openPast(l, i + 1) },
            h('span', { class: 'past-number' }, String(i + 1)),
            h('span', { class: 'row-title' }, l.name, h('small', {}, `${l.days} gün`)),
            svg('svg', { class: 'past-open', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M9 5l7 7-7 7' })),
          ),
          i + 1,
        ),
      ),
    );
    return h(
      'section',
      { class: 'list' },
      h('div', { class: 'list-head' }, h('h2', {}, 'Geçtiğin bölümler')),
      h('ul', {}, items.reverse()),
    );
  }

  // Geçilen bölümün içeriği. Sadece bakmak için, değiştirilemez.
  function openPast(level, number) {
    const fact = (term, value) => h('div', {}, h('dt', {}, term), h('dd', {}, value));
    openSheet(`Bölüm ${number}`, () =>
      paint(
        h(
          'div',
          { class: 'stack' },
          h(
            'div',
            { class: 'past-hero' },
            h('span', { class: 'level-number', 'aria-hidden': 'true' }, String(number)),
            h('p', { class: 'level-name' }, level.name),
          ),
          h(
            'dl',
            { class: 'facts' },
            fact('Başladın', dayLabel(level.startDay)),
            fact('Bitirdin', dayLabel(level.completedOn)),
            fact('Süre', `${level.days} gün`),
            lives(level).total > 0 ? fact('Kullandığın can', `${lives(level).used} / ${lives(level).total}`) : null,
          ),
          h(
            'section',
            {},
            h('h3', {}, 'Görevlerin'),
            h(
              'ul',
              {},
              level.tasks.map((t) =>
                h(
                  'li',
                  { class: 'row level' },
                  h('span', { class: 'row-title' }, t.title, h('small', {}, t.perWeek ? `${WEEK} günde ${t.perWeek}` : 'Her gün')),
                ),
              ),
            ),
          ),
        ),
        number,
      ),
    );
  }

  // justDone: son dokunuş günü bitirdi. Bölüm de bittiyse kutlama büyür.
  function render({ justDone = false } = {}) {
    const level = current();
    // Alttaki sekme de aynı rengi kullandığı için bütün sayfaya veriyoruz
    paint(document.documentElement, currentNumber() || 1);
    if (!level) {
      renderEmpty();
      return;
    }
    const { today } = app;
    const done = progress(level);
    const todayDone = Boolean(level.completedOn) || isTodayDone(level, today);
    // Bölüm önceki günlerde bittiyse işaretlenecek görev kalmamıştır
    const showTasks = !level.completedOn || level.completedOn === today;

    const parts = [
      hero({
        name: level.name,
        status: statusText(level, done, todayDone),
        hearts: hearts(level, newlyLost(level)),
        path: drawPath(level, done, todayDone, justDone),
        celebrate: justDone && Boolean(level.completedOn),
      }),
      noticeText(level) ? h('p', { class: 'notice' }, noticeText(level)) : null,
      level.completedOn
        ? paint(
            // Düğme sıradaki bölümün renginde: yeni rengi ucundan gösterir
            h(
              'div',
              { class: 'finish' },
              h(
                'button',
                { type: 'button', class: 'primary next', onclick: () => openForm() },
                `Bölüm ${currentNumber() + 1} için hazırım`,
              ),
            ),
            currentNumber() + 1,
          )
        : null,
      showTasks ? taskList(level, today < level.startDay) : null,
      pastLevels(),
    ];
    el.replaceChildren(...parts.filter(Boolean));
  }

  function onToggle(taskId, button) {
    // Eşitleme beklenirken dün henüz değerlendirilmemiş olabilir
    const before = refreshLevel(current(), app.today);
    const level = toggleTask(before, taskId, app.today);
    replaceCurrent(level);
    const dayChanged = isTodayDone(before, app.today) !== isTodayDone(level, app.today);
    // Haftalık görevin sayısı da değiştiği için satır yeniden çizilir
    const weekly = level.tasks.some((t) => t.id === taskId && t.perWeek);
    if (dayChanged || weekly || before.lost > 0 || before.spent > 0) {
      // Yol değişti: sayfayı yeniden çiz ve odağı aynı görevde bırak
      const position = [...button.parentElement.children].indexOf(button);
      render({ justDone: dayChanged && isTodayDone(level, app.today) });
      el.querySelector('.list').children[position]?.focus({ preventScroll: true });
      if (level.completedOn) window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      button.setAttribute('aria-checked', String(checkedIds(level, app.today).includes(taskId)));
    }
  }

  // level verilirse düzenleme, verilmezse sıradaki bölümü kurma
  function openForm(level) {
    const number = level ? currentNumber() : currentNumber() + 1;
    openSheet(level ? `Bölüm ${number}` : `Yeni bölüm: ${number}`, (close) => {
      const name = h('input', {
        type: 'text',
        maxlength: 40,
        value: level?.name,
        placeholder: 'Örn. Sabah düzeni',
        autocomplete: 'off',
        autofocus: !level,
      });
      const days = numberChoice({
        legend: 'Kaç gün sürecek',
        name: 'days',
        options: [7, 21, 30],
        value: level?.days ?? 7,
        max: 365,
      });
      // Süre değiştikçe kaç can olacağını hemen gösterir
      const livesHint = h('p', { class: 'hint', 'aria-live': 'polite' });
      const showLives = () => {
        const count = days.read();
        if (count === null) {
          livesHint.textContent = '';
          return;
        }
        const total = livesFor(count);
        const used = level ? current().missed.length : 0;
        let text = `${total} can. Her 7 güne 1 can verilir.`;
        if (total === 0) text = 'Can yok. 7 günden kısa bölümlere can verilmez.';
        else if (used > 0) text = `${total} can. ${used} can kullandın, ${Math.max(0, total - used)} can kalır.`;
        livesHint.textContent = text;
      };
      days.el.append(livesHint);
      days.el.addEventListener('input', showLives);
      showLives();
      const tasks = h('div', {});
      const error = h('p', { class: 'error', role: 'alert' });

      function addTask(task, focus) {
        const input = h('input', {
          type: 'text',
          maxlength: 60,
          value: task?.title,
          'data-id': task?.id,
          'aria-label': 'Görev',
          placeholder: tasks.children.length === 0 ? 'Örn. 20 sayfa kitap' : 'Bir görev daha',
          autocomplete: 'off',
        });
        // Her gün mü, 7 günün kaçında mı yapılacak
        const often = h(
          'select',
          { 'aria-label': 'Ne sıklıkla', class: 'often' },
          h('option', { value: '', selected: !task?.perWeek }, 'Her gün'),
          Array.from({ length: MAX_PER_WEEK }, (_, i) =>
            h('option', { value: String(i + 1), selected: task?.perWeek === i + 1 }, `${WEEK} günde ${i + 1}`),
          ),
        );
        const remove = () => {
          row.remove();
          if (tasks.children.length === 0) addTask(null, true);
        };
        const row = h(
          'div',
          { class: 'task-input' },
          input,
          often,
          h('button', { type: 'button', class: 'text-button', 'aria-label': 'Görevi çıkar', onclick: remove }, 'Çıkar'),
        );
        tasks.append(row);
        if (focus) input.focus();
      }
      if (level) level.tasks.forEach((t) => addTask(t));
      else addTask();

      function submit(e) {
        e.preventDefault();
        const data = {
          name: name.value.trim(),
          days: days.read(),
          tasks: [...tasks.querySelectorAll('.task-input')]
            .map((row) => {
              const input = row.querySelector('input');
              const perWeek = Number(row.querySelector('select').value);
              const task = { id: input.dataset.id, title: input.value.trim() };
              return perWeek ? { ...task, perWeek } : task;
            })
            .filter((t) => t.title),
        };
        if (!data.name) {
          error.textContent = 'Bölüme bir ad ver.';
          name.focus();
          return;
        }
        if (data.days === null) {
          error.textContent = 'Süre 1 ile 365 gün arasında olmalı.';
          return;
        }
        if (data.tasks.length === 0) {
          error.textContent = 'En az bir görev yaz.';
          tasks.querySelector('input').focus();
          return;
        }
        if (level) {
          // Form açıkken gün değişmiş ya da diğer cihazdan yenisi gelmiş
          // olabilir, o yüzden güncel bölümü kullan
          const latest = current();
          if (latest?.id === level.id) replaceCurrent(editLevel(refreshLevel(latest, app.today), data, app.today));
        } else if (!current() || current().completedOn) {
          const next = createLevel(data, nextStartDay(current(), app.today));
          app.commit({ ...app.state, levels: [...app.state.levels, next] });
        }
        close();
        app.render();
        window.scrollTo(0, 0);
      }

      return h(
        'form',
        { novalidate: true, onsubmit: submit },
        h('label', { class: 'field' }, h('span', {}, 'Bölümün adı'), name),
        days.el,
        h(
          'fieldset',
          {},
          h('legend', {}, 'Görevler'),
          tasks,
          h('button', { type: 'button', class: 'add-row', onclick: () => addTask(null, true) }, 'Görev ekle'),
          h(
            'p',
            { class: 'hint' },
            `“${WEEK} günde 3” seçersen haftanın istediğin 3 gününde yaparsın. Yetişmeyecek hâle geldiği gün şart olur.`,
          ),
        ),
        error,
        h('button', { type: 'submit', class: 'primary' }, level ? 'Kaydet' : 'Bölümü başlat'),
      );
    });
  }

  return { el, render, themeColor: () => colorOf(currentNumber() || 1).base };
}

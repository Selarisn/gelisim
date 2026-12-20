// =============================================================
// ui.js
// İki sayfanın da kullandığı küçük ekran parçaları.
// =============================================================

// HTML elemanı oluşturur: h('p', { class: 'not' }, 'Merhaba')
// Yazılar her zaman düz metin olarak eklenir, HTML olarak yorumlanmaz.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// SVG elemanları farklı bir "isim alanı" ister
export function svg(tag, props = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props)) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

// "+3" veya "−2" (gerçek eksi işareti, tire değil)
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

const tick = () =>
  svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M6 12.5l4 4 8-9' }));

// İşaretlenebilir satır. tone: 'pos' | 'neg' | 'level'
export function checkRow({ title, tone, checked, side, disabled, onToggle }) {
  return h(
    'button',
    {
      type: 'button',
      class: `row ${tone}`,
      role: 'checkbox',
      'aria-checked': String(checked),
      disabled,
      onclick: onToggle,
    },
    h('span', { class: 'box' }, tick()),
    h('span', { class: 'row-title' }, title),
    side ? h('span', { class: 'row-side' }, side) : null,
  );
}

// Günde birden fazla kez işaretlenen satır. Diğerleriyle aynı görünür, farkı
// sayı kutucuğudur: satır sayıyı artırır, kutucuk sayıyı düzeltmeyi açar.
export function countRow({ title, tone, count, side, onAdd, onCount }) {
  const number = h('button', { type: 'button', class: 'count', onclick: onCount });
  const points = h('span', { class: 'row-side' });
  const add = h(
    'button',
    { type: 'button', class: 'row-hit', onclick: onAdd },
    h('span', { class: 'box' }, tick()),
    h('span', { class: 'row-title' }, title, h('span', { class: 'visually-hidden' }, ', bir kez daha ekle')),
  );
  const el = h('div', { class: `row ${tone}` }, add, number, points);
  const update = (next) => {
    el.classList.toggle('on', next.count > 0);
    if (number.textContent !== String(next.count)) number.replaceChildren(h('span', {}, String(next.count)));
    number.setAttribute('aria-label', `${title}: bugün ${next.count} kez, sayıyı değiştir`);
    points.textContent = next.side;
  };
  update({ count, side });
  return { el, update };
}

// Rakamı, eskisini kaydırıp yenisini getirerek değiştirir
export function rollNumber(el, text, up) {
  if (el.dataset.value === text) return;
  const old = el.lastElementChild;
  el.dataset.value = text;
  const next = h('span', {}, text);
  if (!old) {
    el.append(next);
    return;
  }
  old.className = up ? 'roll-out-up' : 'roll-out-down';
  old.setAttribute('aria-hidden', 'true');
  next.className = up ? 'roll-in-up' : 'roll-in-down';
  el.replaceChildren(old, next);
  old.addEventListener('animationend', () => old.remove());
}

// Alttan açılan pencere. build(close) içeriği döndürür.
export function openSheet(title, build) {
  const dialog = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => dialog.close();
  dialog.append(
    h(
      'div',
      { class: 'sheet-body' },
      h(
        'header',
        { class: 'sheet-head' },
        h('h2', {}, title),
        h('button', { type: 'button', class: 'text-button', onclick: close }, 'Kapat'),
      ),
      build(close),
    ),
  );
  // Pencerenin dışına dokununca kapat
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

// Hazır sayılar + "Diğer" ile elle sayı girme
export function numberChoice({ legend, name, options, value, max }) {
  const custom = !options.includes(value);
  const input = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 1,
    max,
    step: 1,
    value: custom ? value : null,
    'aria-label': `${legend} (elle)`,
    placeholder: `1 ile ${max} arası`,
  });
  const inputWrap = h('div', { class: 'custom-number' }, input);
  inputWrap.hidden = !custom;

  const chip = (id, label, checked) =>
    h(
      'label',
      { class: 'chip' },
      h('input', {
        type: 'radio',
        name,
        value: id,
        checked,
        onchange: () => {
          inputWrap.hidden = id !== 'custom';
          if (id === 'custom') input.focus();
        },
      }),
      h('span', {}, label),
    );

  const el = h(
    'fieldset',
    {},
    h('legend', {}, legend),
    h(
      'div',
      { class: 'chips' },
      options.map((n) => chip(n, String(n), n === value)),
      chip('custom', 'Diğer', custom),
    ),
    inputWrap,
  );

  return {
    el,
    // Geçerli değilse null döner
    read() {
      const picked = el.querySelector('input[type=radio]:checked').value;
      const n = Number(picked === 'custom' ? input.value : picked);
      return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
    },
  };
}

// Gece yarısından sonra tarihin neden değişmediğini söyler
export const lateNote = () => h('p', { class: 'late' }, 'Bu gün 04.30’da bitiyor');

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

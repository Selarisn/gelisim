// =============================================================
// ui-counter.js
// 1. sayfa: yeşil ve kırmızı sayaç, kutucuklar, girdi formu.
// =============================================================

import { MAX_COUNT, addEntry, dayRows, removeEntry, setCount, summarize, toggleEntry, updateEntry } from './counter.js';
import { PERIODS, isLateNight, periodLabel } from './dates.js';
import { createChart } from './ui-chart.js';
import { checkRow, countRow, h, lateNote, numberChoice, openSheet, rollNumber, signed } from './ui.js';

const toneOf = (points) => (points > 0 ? 'pos' : 'neg');

// Üç kez yapılan +1'lik girdi +3 yazar ki liste ile toplam tutsun
const sideOf = (row) => signed(row.points * Math.max(row.count, 1));

export function createCounterPage(app) {
  let period = 'day';
  let editing = false;

  const label = h('h1', { class: 'page-title' });
  const late = lateNote();
  const positive = h('span', { class: 'number' });
  const negative = h('span', { class: 'number' });
  // Yazılar ekranda görünmez, yalnızca ekran okuyucu (VoiceOver) söyler
  const side = (tone, text, number) =>
    h('div', { class: `side ${tone}` }, h('span', { class: 'visually-hidden' }, text), number);
  const numbers = h('div', { class: 'numbers' }, side('pos', 'Olumlu', positive), side('neg', 'Olumsuz', negative));
  const greenBar = h('i', { class: 'pos' });
  const redBar = h('i', { class: 'neg' });
  const balance = h('div', { class: 'balance', 'aria-hidden': 'true' }, greenBar, redBar);
  const net = h('p', { class: 'net' });
  const chart = h('div', {});
  const list = h('section', { class: 'list' });
  const shown = { positive: 0, negative: 0 };

  const periodPicker = h(
    'div',
    { class: 'segments', role: 'radiogroup', 'aria-label': 'Dönem' },
    PERIODS.map(({ id, label: text }) =>
      h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name: 'period',
          value: id,
          checked: id === period,
          onchange: () => {
            period = id;
            editing = false;
            render();
          },
        }),
        h('span', {}, text),
      ),
    ),
  );

  const el = h(
    'div',
    { class: 'page' },
    h('header', { class: 'topbar' }, h('div', {}, label, late), app.menuButton()),
    periodPicker,
    h('section', { class: 'score', 'aria-label': 'Puan' }, numbers, balance, net),
    chart,
    list,
  );

  // Rakamlar ve denge çubuğu
  function renderScore() {
    const sum = summarize(app.state, period, app.today);
    const plus = signed(sum.positive);
    const minus = signed(-sum.negative);
    rollNumber(positive, plus, sum.positive >= shown.positive);
    rollNumber(negative, minus, sum.negative >= shown.negative);
    shown.positive = sum.positive;
    shown.negative = sum.negative;
    // Yıllık toplam uzayınca yazı küçülsün ki ekrana sığsın
    numbers.style.setProperty('--chars', Math.max(plus.length, minus.length, 3));
    greenBar.style.flexGrow = sum.positive;
    redBar.style.flexGrow = sum.negative;
    greenBar.hidden = sum.positive === 0;
    redBar.hidden = sum.negative === 0;
    net.textContent = `Net ${signed(sum.net)}`;
    return sum;
  }

  function dayItem(row) {
    if (editing) {
      if (row.deleted) return null;
      return h(
        'button',
        { type: 'button', class: `row ${toneOf(row.points)}`, onclick: () => openForm(row.id) },
        h('span', { class: 'row-title' }, row.title),
        h('span', { class: 'row-action' }, 'Değiştir'),
      );
    }
    if (row.multi) return multiItem(row);
    const item = checkRow({
      title: row.title,
      tone: toneOf(row.points),
      checked: row.checked,
      side: sideOf(row),
      onToggle: () => {
        app.commit(toggleEntry(app.state, row.id, app.today));
        const now = dayRows(app.state, app.today).find((r) => r.id === row.id);
        if (!now) {
          // Silinmiş girdinin işareti kaldırıldı, satır da gitsin
          render();
          return;
        }
        // Listeyi baştan çizmiyoruz ki işaretin animasyonu görünsün
        item.setAttribute('aria-checked', String(now.checked));
        item.className = `row ${toneOf(now.points)}`;
        item.querySelector('.row-side').textContent = sideOf(now);
        renderScore();
      },
    });
    return item;
  }

  function multiItem(row) {
    const current = () => dayRows(app.state, app.today).find((r) => r.id === row.id);
    const apply = (next) => {
      app.commit(next);
      const now = current();
      item.update({ count: now.count, side: sideOf(now) });
      renderScore();
    };
    const item = countRow({
      title: row.title,
      tone: toneOf(row.points),
      count: row.count,
      side: sideOf(row),
      onAdd: () => apply(toggleEntry(app.state, row.id, app.today)),
      onCount: () => openCount(row.title, () => current()?.count ?? 0, (n) => apply(setCount(app.state, row.id, app.today, n))),
    });
    return item.el;
  }

  // Sayı kutucuğuna dokununca: fazla ya da eksik işareti düzeltme
  function openCount(title, read, write) {
    openSheet(title, () => {
      const number = h('strong', { class: 'stepper-number', role: 'status' });
      const step = (text, name, change) =>
        h('button', { type: 'button', class: 'secondary', 'aria-label': name, onclick: () => { write(read() + change); show(); } }, text);
      const less = step('−', 'Bir azalt', -1);
      const more = step('+', 'Bir artır', 1);
      const show = () => {
        number.textContent = read();
        less.disabled = read() === 0;
        more.disabled = read() >= MAX_COUNT;
      };
      show();
      return h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Bugün kaç kez yaptın?'), h('div', { class: 'stepper' }, less, number, more));
    });
  }

  function renderDay() {
    const rows = dayRows(app.state, app.today);
    if (rows.length === 0) {
      list.replaceChildren(
        h(
          'div',
          { class: 'empty-state' },
          h('p', {}, 'Seni geliştiren veya geri çeken bir şey ekle. Sonra her gün tek dokunuşla işaretle.'),
          h('button', { type: 'button', class: 'primary', onclick: () => openForm() }, 'İlk girdini ekle'),
        ),
      );
      return;
    }
    const toggleEditing = () => {
      editing = !editing;
      render();
    };
    list.replaceChildren(
      h(
        'div',
        { class: 'list-head' },
        h('h2', {}, 'Bugün'),
        h('button', { type: 'button', class: 'text-button', onclick: toggleEditing }, editing ? 'Bitti' : 'Düzenle'),
      ),
      ...rows.map(dayItem).filter(Boolean),
      h('button', { type: 'button', class: 'add-row', onclick: () => openForm() }, 'Girdi ekle'),
    );
  }

  function renderSummary(rows) {
    if (rows.length === 0) {
      list.replaceChildren(h('div', { class: 'empty-state' }, h('p', {}, 'Bu dönemde henüz işaret yok.')));
      return;
    }
    list.replaceChildren(
      h('div', { class: 'list-head' }, h('h2', {}, 'Neler yaptın')),
      h(
        'ul',
        {},
        rows.map((r) =>
          h(
            'li',
            { class: `row ${toneOf(r.sum)}` },
            h('span', { class: 'row-title' }, r.title, h('small', {}, `${r.count} kez`)),
            h('span', { class: 'row-side' }, signed(r.sum)),
          ),
        ),
      ),
    );
  }

  // id verilirse düzenleme, verilmezse yeni girdi
  function openForm(id) {
    const entry = app.state.entries.find((e) => e.id === id);
    openSheet(entry ? 'Girdiyi değiştir' : 'Yeni girdi', (close) => {
      const title = h('input', {
        type: 'text',
        maxlength: 60,
        value: entry?.title,
        placeholder: 'Örn. 1 saat İngilizce',
        autocomplete: 'off',
        enterkeyhint: 'done',
        autofocus: !entry,
      });
      const isNegative = entry ? entry.points < 0 : false;
      const kind = (value, text, checked) =>
        h(
          'label',
          { class: `chip ${value}` },
          h('input', { type: 'radio', name: 'kind', value, checked }),
          h('span', {}, text),
        );
      const points = numberChoice({
        legend: 'Kaç puan',
        name: 'points',
        options: [1, 2, 3, 5],
        value: Math.abs(entry?.points ?? 1),
        max: 99,
      });
      const often = (value, text, checked) =>
        h('label', { class: 'chip' }, h('input', { type: 'radio', name: 'often', value, checked }), h('span', {}, text));
      const error = h('p', { class: 'error', role: 'alert' });

      function submit(e) {
        e.preventDefault();
        const name = title.value.trim();
        const amount = points.read();
        if (!name) {
          error.textContent = 'Girdiye bir ad yaz.';
          title.focus();
          return;
        }
        if (amount === null) {
          error.textContent = 'Puan 1 ile 99 arasında bir tam sayı olmalı.';
          return;
        }
        const sign = form.querySelector('[name=kind]:checked').value === 'neg' ? -1 : 1;
        const multi = form.querySelector('[name=often]:checked').value === 'many';
        const data = { title: name, points: sign * amount, multi };
        app.commit(entry ? updateEntry(app.state, entry.id, data) : addEntry(app.state, data));
        close();
        app.render();
      }

      // İlk dokunuş sorar, ikincisi siler
      function askDelete(e) {
        if (!e.target.dataset.sure) {
          e.target.dataset.sure = '1';
          e.target.textContent = 'Silmek için tekrar dokun';
          return;
        }
        app.commit(removeEntry(app.state, entry.id));
        close();
        app.render();
      }

      const form = h(
        'form',
        { novalidate: true, onsubmit: submit },
        h('label', { class: 'field' }, h('span', {}, 'Ne yapıyorsun?'), title),
        h(
          'fieldset',
          {},
          h('legend', {}, 'Gelişimine etkisi'),
          h('div', { class: 'chips' }, kind('pos', '+ Olumlu', !isNegative), kind('neg', '− Olumsuz', isNegative)),
        ),
        points.el,
        h(
          'fieldset',
          {},
          h('legend', {}, 'Günde kaç kez işaretlenir'),
          h('div', { class: 'chips' }, often('once', 'Bir kez', !entry?.multi), often('many', 'Birden fazla', entry?.multi)),
        ),
        error,
        h('button', { type: 'submit', class: 'primary' }, entry ? 'Kaydet' : 'Ekle'),
        entry ? h('button', { type: 'button', class: 'danger', onclick: askDelete }, 'Listeden sil') : null,
        entry ? h('p', { class: 'hint' }, 'Değişiklikler geçmişte aldığın puanları etkilemez.') : null,
      );
      return form;
    });
  }

  function render() {
    label.textContent = periodLabel(period, app.today);
    late.hidden = period !== 'day' || !isLateNight();
    // Gün görünümü sade kalır, grafik yalnızca uzun dönemlerde
    chart.replaceChildren(...[period === 'day' ? null : createChart(app.state, period, app.today)].filter(Boolean));
    const sum = renderScore();
    if (app.state.entries.length === 0) editing = false;
    if (period === 'day') renderDay();
    else renderSummary(sum.rows);
  }

  return { el, render };
}

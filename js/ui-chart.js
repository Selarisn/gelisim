// =============================================================
// ui-chart.js
// Sayaç grafiği: yeşil çubuklar yukarı, kırmızılar aşağı.
// İkisi aynı ölçeği kullanır, boyları karşılaştırılabilir.
// Bir sütuna dokununca (ya da parmağı kaydırınca) değeri yazılır.
// =============================================================

import { columns } from './counter.js';
import { columnLabel, columnName } from './dates.js';
import { h, signed, svg } from './ui.js';

const WIDTH = 335;
const PLOT = 104; // çubukların sığacağı yükseklik
const LABELS = 22;

// Yalnızca ucu yuvarlak, sıfır çizgisine oturan çubuk
function bar(x, width, base, height, up) {
  const r = Math.min(4, width / 2, height);
  const s = up ? -1 : 1;
  const tip = base + s * height;
  const sweep = up ? 1 : 0;
  return (
    `M${x} ${base}V${tip - s * r}A${r} ${r} 0 0 ${sweep} ${x + r} ${tip}` +
    `H${x + width - r}A${r} ${r} 0 0 ${sweep} ${x + width} ${tip - s * r}V${base}Z`
  );
}

const valueText = ({ positive, negative }) =>
  positive + negative === 0 ? 'işaret yok' : [positive && signed(positive), negative && signed(-negative)].filter(Boolean).join('  ');

export function createChart(state, period, today) {
  const data = columns(state, period, today);
  const maxUp = Math.max(...data.map((c) => c.positive));
  const maxDown = Math.max(...data.map((c) => c.negative));
  if (maxUp + maxDown === 0) return null;

  const unit = (PLOT - 2) / (maxUp + maxDown);
  const base = maxUp * unit + 1;
  const step = WIDTH / data.length;
  const width = Math.min(18, step - 2);

  const marker = svg('rect', { class: 'chart-marker', y: 0, width: step, height: PLOT + LABELS, rx: 6 });
  const root = svg('svg', { viewBox: `0 0 ${WIDTH} ${PLOT + LABELS}`, 'aria-hidden': 'true' }, marker);
  root.append(svg('line', { class: 'chart-base', x1: 0, x2: WIDTH, y1: base, y2: base }));
  data.forEach((c, i) => {
    const x = i * step + (step - width) / 2;
    // Sıfır çizgisinden 1'er piksel uzak dursunlar ki çizgi görünsün
    if (c.positive) root.append(svg('path', { class: 'chart-pos', d: bar(x, width, base - 1, c.positive * unit, true) }));
    if (c.negative) root.append(svg('path', { class: 'chart-neg', d: bar(x, width, base + 1, c.negative * unit, false) }));
    const label = columnLabel(period, i);
    if (label) {
      root.append(svg('text', { class: c.current ? 'now' : '', x: (i + 0.5) * step, y: PLOT + LABELS - 6 }, label));
    }
  });

  const readout = h('p', { class: 'chart-readout' });
  const slider = h(
    'div',
    {
      class: 'chart-plot',
      role: 'slider',
      tabindex: 0,
      'aria-label': period === 'year' ? 'Aylara göre puan' : 'Günlere göre puan',
      'aria-valuemin': 1,
      'aria-valuemax': data.length,
    },
    root,
  );

  let selected;
  function select(index) {
    selected = Math.max(0, Math.min(data.length - 1, index));
    const c = data[selected];
    marker.setAttribute('x', selected * step);
    const name = c.current ? (period === 'year' ? 'Bu ay' : 'Bugün') : columnName(period, c.key);
    readout.replaceChildren(h('span', {}, name), h('strong', {}, valueText(c)));
    slider.setAttribute('aria-valuenow', selected + 1);
    slider.setAttribute('aria-valuetext', `${name}, ${valueText(c)}`);
  }
  select(data.findIndex((c) => c.current));

  const pick = (e) => {
    const box = slider.getBoundingClientRect();
    select(Math.floor(((e.clientX - box.left) / box.width) * data.length));
  };
  slider.addEventListener('pointerdown', pick);
  slider.addEventListener('pointermove', pick);
  slider.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    select(selected + move);
  });

  return h('section', { class: 'chart', 'aria-label': 'Grafik' }, readout, slider);
}

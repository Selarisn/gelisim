import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, summarize, toggleEntry } from '../js/counter.js';
import { addDays } from '../js/dates.js';
import { checkedIds, createLevel, refreshLevel, replayLevel, toggleTask } from '../js/levels.js';
import { STORAGE_KEY, emptyState, parseState, save } from '../js/store.js';
import { SYNC_KEY, createSync } from '../js/sync.js';

// GitHub'ın kullandığımız kadarını taklit eder
function fakeGitHub() {
  const hub = { file: null, version: 0, writes: 0, isPrivate: true, hasRepo: true, big: false, onWrite: null };
  const reply = (status, body = {}) => new Response(JSON.stringify(body), { status });
  hub.request = async (url, { method, headers, body }) => {
    const path = url.replace('https://api.github.com', '');
    if (headers.Authorization !== 'Bearer iyi') return reply(401);
    if (path === '/user') return reply(200, { login: 'biri' });
    if (!hub.hasRepo) return reply(404);
    if (path === '/repos/biri/gelisim-veri') return reply(200, { private: hub.isPrivate });
    if (path.startsWith('/repos/biri/gelisim-veri/git/blobs/')) return reply(200, { encoding: 'base64', content: hub.file });
    assert.equal(path, '/repos/biri/gelisim-veri/contents/gelisim.json');
    const sha = `v${hub.version}`;
    if (method === 'GET') {
      if (!hub.file) return reply(404);
      return reply(200, hub.big ? { sha, encoding: 'none', content: '' } : { sha, encoding: 'base64', content: hub.file });
    }
    hub.onWrite?.();
    const data = JSON.parse(body);
    if (hub.file && data.sha !== `v${hub.version}`) return reply(409);
    hub.file = data.content;
    hub.version += 1;
    hub.writes += 1;
    return reply(200);
  };
  hub.read = () => JSON.parse(Buffer.from(hub.file, 'base64').toString());
  return hub;
}

function device(hub, clock = { today: '2026-12-20' }) {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  const d = { storage, clock, online: true, dropReply: false };
  const request = async (url, options) => {
    if (!d.online) throw new TypeError('ağ yok');
    const response = await hub.request(url, options);
    if (d.dropReply && options.method === 'PUT') throw new TypeError('yanıt gelmedi');
    return response;
  };
  d.sync = createSync({ storage, request, today: () => clock.today, onState() {}, onStatus() {} });
  d.get = () => parseState(storage.getItem(STORAGE_KEY));
  d.set = (change) => save(storage, change(storage.getItem(STORAGE_KEY) ? d.get() : emptyState()));
  return d;
}

const positive = (d) => summarize(d.get(), 'day', d.clock.today).positive;
const never = () => assert.fail('bölüm sorulmamalıydı');

test('iki cihaz bağlanınca veriler iki yönde de geçer', async () => {
  const hub = fakeGitHub();
  const [phone, computer] = [device(hub), device(hub)];
  phone.set((s) => addEntry(s, { title: 'İngilizce çalış, ğüşöç 🎯', points: 1 }));
  await phone.sync.connect('iyi', never);
  await computer.sync.connect('iyi', never);
  assert.deepEqual(computer.get(), phone.get());

  const { id } = computer.get().entries[0];
  computer.set((s) => toggleEntry(s, id, '2026-12-20'));
  await computer.sync.run();
  await phone.sync.run();
  assert.equal(positive(phone), 1);
  // Değişiklik yoksa boşuna yazılmaz
  const { writes } = hub;
  await phone.sync.run();
  await computer.sync.run();
  assert.equal(hub.writes, writes);
});

test('anahtar ortak kayda ve uygulama verisine karışmaz', async () => {
  const hub = fakeGitHub();
  const phone = device(hub);
  phone.set((s) => addEntry(s, { title: 'Su', points: 1 }));
  await phone.sync.connect('iyi', never);
  assert.ok(!JSON.stringify(hub.read()).includes('iyi'));
  assert.ok(!phone.storage.getItem(STORAGE_KEY).includes('iyi'));
  assert.deepEqual(Object.keys(phone.sync.info), ['owner', 'lastSync']);
  phone.sync.disconnect();
  assert.equal(phone.storage.getItem(SYNC_KEY), null);
  assert.equal(phone.get().entries.length, 1);
});

test('bağlanma hataları ayırt edilir ve bağlantı yarım kalmaz', async () => {
  const hub = fakeGitHub();
  const phone = device(hub);
  const code = (token) => phone.sync.connect(token, never).then(() => 'bağlandı', (e) => e.code);
  assert.equal(await code('kötü'), 'token');
  hub.hasRepo = false;
  assert.equal(await code('iyi'), 'repo');
  hub.hasRepo = true;
  hub.isPrivate = false;
  assert.equal(await code('iyi'), 'public');
  phone.online = false;
  assert.equal(await code('iyi'), 'offline');
  assert.equal(phone.sync.info, null);
  assert.equal(hub.writes, 0);
});

test('yanıtı kaybolan yazma ikinci kez sayılmaz', async () => {
  const hub = fakeGitHub();
  const phone = device(hub);
  phone.set((s) => addEntry(s, { title: 'Su', points: 1, multi: true }));
  await phone.sync.connect('iyi', never);
  const { id } = phone.get().entries[0];
  const drink = (d) => d.set((s) => toggleEntry(s, id, '2026-12-20'));
  drink(phone);
  drink(phone);
  phone.dropReply = true;
  await phone.sync.run();
  assert.equal(phone.sync.status, 'offline');
  phone.dropReply = false;
  // Arada başka cihaz da yazsın
  const computer = device(hub);
  await computer.sync.connect('iyi', never);
  drink(computer);
  await computer.sync.run();
  drink(phone);
  await phone.sync.run();
  assert.equal(phone.sync.status, 'ok');
  assert.equal(positive(phone), 4);
});

test('araya giren yazma ve eşitlenirken gelen dokunuş kaybolmaz', async () => {
  const hub = fakeGitHub();
  const [phone, computer] = [device(hub), device(hub)];
  phone.set((s) => addEntry(s, { title: 'Su', points: 1, multi: true }));
  await phone.sync.connect('iyi', never);
  await computer.sync.connect('iyi', never);
  const { id } = phone.get().entries[0];
  const drink = (d) => d.set((s) => toggleEntry(s, id, '2026-12-20'));
  drink(phone);
  drink(computer);
  hub.onWrite = () => {
    hub.onWrite = null;
    drink(phone); // istek yoldayken bir dokunuş daha
    hub.version += 1; // ve dosya bu arada değişmiş
  };
  await phone.sync.run();
  await computer.sync.run();
  await phone.sync.run();
  assert.deepEqual([positive(phone), positive(computer)], [3, 3]);
});

test('verisi kaybolan cihaz diğerlerini boşaltmaz', async () => {
  const hub = fakeGitHub();
  const phone = device(hub);
  phone.set((s) => addEntry(s, { title: 'Su', points: 1 }));
  await phone.sync.connect('iyi', never);
  for (const broken of ['{bozuk', JSON.stringify(emptyState())]) {
    phone.storage.setItem(STORAGE_KEY, broken);
    await phone.sync.run();
    assert.equal(phone.get().entries.length, 1);
    assert.equal(hub.read().entries.length, 1);
  }
});

test('büyük dosya okunur, bozuk ya da yeni sürüm kaydın üstüne yazılmaz', async () => {
  const hub = fakeGitHub();
  const phone = device(hub);
  phone.set((s) => addEntry(s, { title: 'Su', points: 1 }));
  await phone.sync.connect('iyi', never);
  hub.big = true;
  await phone.sync.run();
  assert.equal(phone.sync.status, 'ok');
  const { writes } = hub;
  hub.file = Buffer.from(JSON.stringify({ ...hub.read(), version: 99 })).toString('base64');
  await phone.sync.run();
  assert.equal(phone.sync.status, 'data');
  assert.equal(hub.writes, writes);
});

test('iki ayrı bölüm sürüyorsa kullanıcının seçtiği kalır', async () => {
  for (const answer of ['local', 'remote']) {
    const hub = fakeGitHub();
    const [phone, computer] = [device(hub), device(hub)];
    const level = (name) => (s) => ({ ...s, levels: [createLevel({ name, days: 7, tasks: [{ title: 'x' }] }, '2026-12-20')] });
    phone.set(level('Telefon'));
    computer.set(level('Bilgisayar'));
    await phone.sync.connect('iyi', never);
    await computer.sync.connect('iyi', async (mine, theirs) => {
      assert.deepEqual([mine.name, theirs.name], ['Bilgisayar', 'Telefon']);
      return answer;
    });
    await phone.sync.run();
    const expected = answer === 'local' ? 'Bilgisayar' : 'Telefon';
    for (const d of [phone, computer]) assert.deepEqual(d.get().levels.map((l) => l.name), [expected]);
  }
});

// Rastgele 40 günlük kullanım: üç cihaz, kesilen internet, kaybolan yanıtlar.
// Sonunda hepsi aynı olmalı ve hiçbir dokunuş kaybolmamalı.
test('karışık kullanımda cihazlar aynı sonuca varır', async () => {
  // Daha geniş tarama: SEEDS=1-200 node --test test/sync.test.js
  const [from, to] = (process.env.SEEDS ?? '1-12').split('-').map(Number);
  for (let seed = from; seed <= to; seed += 1) {
    let n = seed * 7919;
    const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
    const hub = fakeGitHub();
    const clock = { today: '2026-12-01' };
    const devices = [device(hub, clock), device(hub, clock), device(hub, clock)];
    devices[0].set((s) => {
      const next = addEntry(s, { title: 'Su', points: 1, multi: true });
      return { ...next, levels: [createLevel({ name: 'Bir', days: 60, tasks: [{ title: 'a' }, { title: 'b' }] }, clock.today)] };
    });
    for (const d of devices) await d.sync.connect('iyi', never);
    const water = devices[0].get().entries[0].id;
    let drinks = 0;
    const ticked = new Map(); // gün → işaretlenen görevler

    for (let step = 0; step < 40; step += 1) {
      for (const d of devices) {
        if (random() < 0.3) d.online = !d.online;
        d.dropReply = random() < 0.2;
        d.set((s) => ({ ...s, levels: [refreshLevel(s.levels[0], clock.today)] }));
        if (random() < 0.5) {
          drinks += 1;
          d.set((s) => toggleEntry(s, water, clock.today));
        }
        for (const task of d.get().levels[0].tasks) {
          const level = d.get().levels[0];
          if (random() < 0.45 && !checkedIds(level, clock.today).includes(task.id)) {
            d.set((s) => ({ ...s, levels: [toggleTask(s.levels[0], task.id, clock.today)] }));
            ticked.set(clock.today, (ticked.get(clock.today) ?? new Set()).add(task.id));
          }
        }
        await d.sync.run();
      }
      // Gün değişmeden herkes bağlansın ki yarım görevler buluşsun
      if (random() < 0.5) {
        for (const d of [...devices, ...devices]) {
          Object.assign(d, { online: true, dropReply: false });
          await d.sync.run();
        }
      }
      clock.today = addDays(clock.today, 1);
    }
    for (const d of devices) Object.assign(d, { online: true, dropReply: false });
    for (const d of [...devices, ...devices]) await d.sync.run();

    const [first, ...others] = devices.map((d) => d.get());
    for (const other of others) assert.deepEqual(other, first, `tohum ${seed}`);
    const total = Object.values(first.log).reduce((sum, items) => sum + items[water].count, 0);
    assert.equal(total, drinks, `tohum ${seed}`);

    const level = refreshLevel(first.levels[0], clock.today);
    for (const d of level.doneDays) assert.equal(ticked.get(d)?.size, 2);
    // Canlar, aynı günleri tek cihazda yaşamış gibi
    const alone = replayLevel(level, undefined, [], clock.today);
    const facts = ({ runStart, missed, best, completedOn }) => ({ runStart, missed, best, completedOn });
    assert.deepEqual(facts(level), facts(alone), `tohum ${seed}`);
  }
});

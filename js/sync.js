// =============================================================
// sync.js
// Cihazların verisini kullanıcının kendi GitHub hesabındaki gizli
// bir depoda buluşturur (gelisim-veri/gelisim.json).
//
// Her eşitleme: ortak kaydı oku → buradakiyle birleştir → değiştiyse yaz.
// Araya başka cihaz girdiyse GitHub yazmayı reddeder, baştan denenir.
//
// Bağlantı bilgisi yalnızca bu cihazda, ayrı bir anahtarda durur;
// yedek dosyasına ve ortak kayda girmez:
//   token    GitHub erişim anahtarı
//   owner    GitHub kullanıcı adı
//   device   bu cihazın rastgele kimliği
//   base     cihazın en son eşitlendiği hâl
//   pending  yanıtı henüz gelmemiş yazma { id, state }
// =============================================================

import { newId } from './counter.js';
import { merge, runningLevel, same } from './merge.js';
import { STORAGE_KEY, checkState, emptyState, parseState, save } from './store.js';

export const REPO = 'gelisim-veri';
export const SYNC_KEY = 'gelisim-esitleme';
const FILE = 'gelisim.json';
const API = 'https://api.github.com';

// code: offline | token | repo | public | permission | data | github
export class SyncError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// GitHub dosya içeriğini base64 ister. Türkçe harfler için önce UTF-8.
function encode(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
const decode = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

const isEmpty = (s) => s.entries.length === 0 && s.levels.length === 0 && Object.keys(s.log).length === 0;

export function createSync({ storage, request, today, onState, onStatus }) {
  let status = 'ok'; // 'ok', 'syncing' ya da hata kodu

  function readConfig() {
    try {
      return JSON.parse(storage.getItem(SYNC_KEY));
    } catch {
      return null;
    }
  }
  const writeConfig = (config) => storage.setItem(SYNC_KEY, JSON.stringify(config));

  function setStatus(next) {
    status = next;
    onStatus(next);
  }

  // ---- GitHub -------------------------------------------------
  async function call(token, path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await request(API + path, {
        method,
        body: body && JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
    } catch {
      throw new SyncError('offline');
    }
    if (response.status === 401) throw new SyncError('token');
    if (response.status >= 500 || response.status === 429) throw new SyncError('github');
    return response;
  }

  async function checkRepo({ token, owner }) {
    const response = await call(token, `/repos/${owner}/${REPO}`);
    if (!response.ok) throw new SyncError('repo');
    // Kişisel kayıtlar yanlışlıkla herkese açık bir depoya yazılmasın
    if (!(await response.json()).private) throw new SyncError('public');
  }

  async function readRemote(config) {
    const { token, owner } = config;
    const response = await call(token, `/repos/${owner}/${REPO}/contents/${FILE}`);
    if (response.status === 404) {
      await checkRepo(config);
      return { state: null, syncs: {} }; // depo var, ilk kayıt henüz yazılmamış
    }
    if (!response.ok) throw new SyncError('permission');
    let file = await response.json();
    const { sha } = file;
    if (file.encoding !== 'base64' || !file.content) {
      // 1 MB'tan büyük dosyanın içeriği ayrı istenir
      const blob = await call(token, `/repos/${owner}/${REPO}/git/blobs/${sha}`);
      if (!blob.ok) throw new SyncError('github');
      file = await blob.json();
    }
    try {
      const data = JSON.parse(decode(file.content));
      return { sha, state: checkState(data), syncs: data.syncs ?? {} };
    } catch {
      throw new SyncError('data');
    }
  }

  // Araya başka cihaz girdiyse false
  async function writeRemote({ token, owner }, data, sha) {
    const response = await call(token, `/repos/${owner}/${REPO}/contents/${FILE}`, {
      method: 'PUT',
      body: { message: 'Eşitleme', content: encode(JSON.stringify(data)), sha },
    });
    if (response.status === 409 || response.status === 422) return false;
    if (!response.ok) throw new SyncError('permission');
    return true;
  }

  // ---- Eşitleme -----------------------------------------------
  // Okunamıyorsa null. Boş sayıp diğer cihazı da boşaltmamak için ayırıyoruz.
  function readLocal() {
    try {
      return parseState(storage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  }

  // drop: ilk bağlantıda kullanıcının vazgeçtiği bölüm
  async function pass(drop) {
    const without = (state) => (drop ? { ...state, levels: state.levels.filter((l) => l.id !== drop) } : state);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const config = readConfig();
      if (!config) return;
      const local = without(readLocal() ?? emptyState());
      const remote = await readRemote(config);

      let { base } = config;
      // Son yazmanın yanıtı gelmeden uygulama kapanmış ama yazma ulaşmış:
      // aynı işaretleri ikinci kez saymamak için oradan devam et
      const { pending } = config;
      if (pending && remote.syncs[config.device] === pending.id) base = pending.state;
      // Burada her şey bir anda yok olduysa bu silme değil, kayıp veridir
      if (base && isEmpty(local)) base = null;

      const merged = remote.state ? merge(base, local, without(remote.state), today()) : local;
      if (!remote.state || !same(merged, remote.state)) {
        // Yanıt gelmezse ortak nokta, gönderirken burada olan hâldir: diğer
        // cihazdan gelenler henüz buraya yazılmadı
        const push = { id: newId(), state: local };
        writeConfig({ ...config, base, pending: push });
        const syncs = { ...remote.syncs, [config.device]: push.id };
        if (!(await writeRemote(config, { ...merged, syncs }, remote.sha))) continue;
      }

      // Beklerken bağlantı kesilmiş ya da bir şey işaretlenmiş olabilir
      if (readConfig()?.device !== config.device) return;
      const before = storage.getItem(STORAGE_KEY);
      const now = without(readLocal() ?? local);
      const next = same(now, local) ? merged : merge(local, now, merged, today());
      save(storage, next);
      try {
        writeConfig({ ...config, base: merged, pending: null, lastSync: Date.now() });
      } catch (error) {
        // İkisi birlikte yazılmazsa bir sonraki birleşme yanlış hesaplar
        if (before === null) storage.removeItem(STORAGE_KEY);
        else storage.setItem(STORAGE_KEY, before);
        throw error;
      }
      onState(next);
      if (same(next, merged)) return;
    }
    throw new SyncError('github');
  }

  // Aynı uygulama iki sekmede açıksa sırayla eşitlensinler
  const locked = (work) => (globalThis.navigator?.locks ? navigator.locks.request(SYNC_KEY, work) : work());

  let running = null;
  let again = false;

  // Sonucu bekletir ama hata fırlatmaz, durumu onStatus ile bildirir
  function run() {
    clearTimeout(timer);
    if (!readConfig()) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      setStatus('syncing');
      try {
        do {
          again = false;
          await locked(() => pass());
        } while (again);
        setStatus('ok');
      } catch (error) {
        setStatus(error.code ?? 'github');
      } finally {
        running = null;
      }
    })();
    return running;
  }

  // Art arda dokunuşları tek eşitlemede toplar
  let timer;
  function queue() {
    clearTimeout(timer);
    if (readConfig()) timer = setTimeout(run, 1500);
  }

  // chooseLevel(buradaki, oradaki) → 'local' | 'remote'
  async function connect(token, chooseLevel) {
    const user = await call(token, '/user');
    if (!user.ok) throw new SyncError('token');
    const config = { token, owner: (await user.json()).login, device: newId(), base: null, pending: null };
    await checkRepo(config);
    const { state } = await readRemote(config);
    const mine = runningLevel(readLocal() ?? emptyState());
    const theirs = state && runningLevel(state);
    let drop;
    if (mine && theirs && mine.id !== theirs.id) {
      drop = (await chooseLevel(mine, theirs)) === 'local' ? theirs.id : mine.id;
    }
    writeConfig(config);
    try {
      await locked(() => pass(drop));
      setStatus('ok');
    } catch (error) {
      disconnect();
      throw error;
    }
  }

  function disconnect() {
    clearTimeout(timer);
    storage.removeItem(SYNC_KEY);
    setStatus('ok');
  }

  return {
    run,
    queue,
    connect,
    disconnect,
    get status() {
      return status;
    },
    // Bağlı değilse null. Anahtar dışarı verilmez.
    get info() {
      const config = readConfig();
      return config && { owner: config.owner, lastSync: config.lastSync ?? null };
    },
  };
}

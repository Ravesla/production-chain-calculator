const endpoint = '/api/sheets';
const draftKey = 'recipes.pendingSheet';

async function request(path = '', body) {
  try {
    const response = await fetch(endpoint + path, body && {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body, keepalive: document.hidden && new Blob([body]).size < 60000
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || '配方表存取失敗。'), { status: response.status });
    return data;
  } catch (error) {
    if (error instanceof TypeError) throw new Error('無法連到本機服務，請重新啟動後按「儲存」重試。');
    throw error;
  }
}

export const emptyCanvas = () => ({ cards: [], links: [], target: null });
export const untitled = '未命名配方表';

export function createSession(model, openCanvas, ui) {
  let index = { folders: [], sheets: [] }, active = null;
  let timer, changed = false, writing = null, failed = false;
  const get = id => index.sheets.find(s => s.id === id);

  function freeName(base, folderId) {
    let name = base, i = 1;
    while (index.sheets.some(s => s.name === name && s.folderId === folderId)) {
      name = base.slice(0, 72) + ' ' + ++i;
    }
    return name;
  }

  function activate(sheet, canvas) {
    active = sheet;
    changed = false;
    failed = false;
    if (canvas) openCanvas(canvas);
    ui.render(index, active, true);
    ui.status(sheet ? '已儲存' : '');
  }

  async function open(id) {
    const { canvas, ...sheet } = await request('/' + id);
    const entry = get(id);
    if (entry) Object.assign(entry, sheet);
    else index.sheets.push(sheet);
    activate(sheet, canvas);
  }

  async function post(change) {
    index = await request('', JSON.stringify(change));
  }

  // 每次送出獨立的快照。等待回應期間若又輸入，沿用最新版本號再存一次。
  async function drain() {
    while (changed) {
      changed = false;
      ui.status('儲存中…');
      try {
        const firstSave = !active.revision;
        await post({ action: 'save', ...active, canvas: model });
        active = get(active.id);
        failed = false;
        if (firstSave) ui.render(index, active);
        if (!changed) ui.status('已儲存');
      } catch (error) {
        changed = failed = true;
        ui.status('未儲存', error.message);
        throw error;
      }
    }
  }
  async function flush() {
    clearTimeout(timer);
    if (!writing && changed) writing = drain().finally(() => { writing = null; });
    await writing;
  }
  function dirty() {
    if (!active) {
      active = { id: crypto.randomUUID(), revision: 0, name: freeName(untitled, null), folderId: null };
      ui.render(index, active, true);
    }
    changed = true;
    ui.status('待儲存');
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(ui.error), 380);
  }

  async function perform(command) {
    const { action, id, name, folderId } = command;
    if (action === 'copy') {
      // 原表發生版本衝突時，仍能把這個分頁的內容另存。
      try { await flush(); } catch {}
    } else await flush();
    if (action === 'open') return open(id);
    if (action === 'new' || action === 'copy') {
      const canvas = action === 'new' ? emptyCanvas() : model;
      const key = crypto.randomUUID();
      await post({ action: 'save', id: key, name, folderId, revision: 0, canvas });
      activate(get(key), action === 'new' ? canvas : null);
      return;
    }
    const current = active?.id === id;
    const revision = current ? active.revision : command.revision;
    await post({ ...command, revision });
    if (action === 'remove' && current) activate(null, emptyCanvas());
    else if (action === 'edit' && current) activate(get(id));
    else ui.render(index, active);
  }

  // 快速重新整理時補存尚未寫完的草稿，不把上次的表載入首頁。
  async function recover(draft) {
    if ((get(draft.id)?.revision ?? 0) === draft.revision) {
      try {
        await post({ ...draft, action: 'save' });
        return;
      } catch (error) {
        if (error.status !== 409) throw error;
        // 舊分頁的請求可能剛好完成，重新核對，以免重複建立副本。
        index = await request();
      }
    }
    if (get(draft.id)) {
      const saved = await request('/' + draft.id);
      if (JSON.stringify(saved.canvas) === JSON.stringify(draft.canvas)) return;
    }
    const name = freeName(draft.name.slice(0, 72) + '（復原）', null);
    await post({ action: 'save', id: crypto.randomUUID(), name, folderId: null, revision: 0, canvas: draft.canvas });
  }

  async function start() {
    index = await request();
    let draft;
    try { draft = JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
    if (draft) {
      try {
        await recover(draft);
        sessionStorage.removeItem(draftKey);
      } catch (error) { ui.error(error); }
    }
    activate(null, emptyCanvas());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush().catch(ui.error);
  });
  window.addEventListener('beforeunload', event => {
    if (failed) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  window.addEventListener('pagehide', () => {
    if (!changed && !writing) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({ ...active, canvas: model })); } catch {}
  });
  return { start, dirty, flush, perform, freeName, get active() { return active; } };
}

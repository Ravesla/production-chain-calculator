import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const isId = value => typeof value === 'string' && uuid.test(value);
const isText = value => typeof value === 'string' && value.length <= 80;
function requireValid(ok, message = '配方表格式不正確。', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

// 未填秒數或數量的草稿也能儲存。連線、端點及目標必須仍屬於同一張表。
export function validateCanvas(canvas) {
  requireValid(Array.isArray(canvas?.cards) && Array.isArray(canvas.links));
  const ids = new Set(), inputs = new Map(), outputs = new Map(), graph = new Map();
  function register(id) {
    requireValid(isId(id) && !ids.has(id));
    ids.add(id);
  }
  for (const card of canvas.cards) {
    register(card?.id);
    requireValid(isText(card.name) && isText(card.seconds) &&
      Number.isFinite(card.x) && Number.isFinite(card.y));
    graph.set(card.id, { upstream: [], waiting: 0 });
    for (const [side, index] of [['inputs', inputs], ['outputs', outputs]]) {
      requireValid(Array.isArray(card[side]));
      for (const slot of card[side]) {
        register(slot?.id);
        requireValid(isId(slot.imageId) && isText(slot.quantity));
        index.set(slot.id, { card: card.id, image: slot.imageId });
      }
    }
  }
  const target = canvas.target;
  requireValid(target === null || (isId(target?.card) && outputs.get(target.slot)?.card === target.card));
  for (const link of canvas.links) {
    const input = inputs.get(link?.input), output = outputs.get(link?.output);
    requireValid(input && output && input.card === link.consumer &&
      output.card === link.supplier && input.image === output.image, '配方連線不正確。');
    inputs.delete(link.input);
    graph.get(link.consumer).upstream.push(link.supplier);
    graph.get(link.supplier).waiting++;
  }
  const queue = [...graph.values()].filter(node => !node.waiting);
  for (const node of queue) {
    for (const id of node.upstream) {
      const next = graph.get(id);
      if (--next.waiting === 0) queue.push(next);
    }
  }
  requireValid(queue.length === graph.size, '配方連線不能形成循環。');
}

function catalog({ folders, sheets }) {
  return { folders, sheets: sheets.map(({ id, name, folderId, revision }) => ({ id, name, folderId, revision })) };
}

function change(data, request) {
  const { folders, sheets } = data;
  requireValid(isId(request?.id));
  const { action, id, folderId, revision, canvas } = request;
  const name = isText(request.name) ? request.name.trim() : '';
  if (action === 'folder' || action === 'removeFolder') {
    const folder = folders.find(f => f.id === id);
    if (action === 'removeFolder') {
      requireValid(folder, '找不到資料夾。', 404);
      requireValid(!sheets.some(s => s.folderId === id), '請先移出資料夾內的配方表。', 409);
      data.folders = folders.filter(f => f.id !== id);
    } else {
      requireValid(name, '請輸入資料夾名稱。');
      requireValid(name !== '未分類' && !folders.some(f => f.id !== id && f.name === name), '已有同名資料夾。', 409);
      if (folder) folder.name = name;
      else folders.push({ id, name });
    }
    return;
  }
  const sheet = sheets.find(s => s.id === id);
  requireValid(sheet ? sheet.revision === revision : revision === 0 && action === 'save',
    '這份配方表已在其他分頁變更。請另存副本或重新整理。', 409);
  if (action === 'remove') {
    data.sheets = sheets.filter(s => s.id !== id);
    return;
  }
  requireValid(action === 'save' || action === 'edit');
  if (!sheet || action === 'edit') {
    requireValid(name, '請輸入配方表名稱。');
    requireValid(folderId === null || folders.some(f => f.id === folderId), '找不到指定資料夾。');
    requireValid(!sheets.some(s => s.id !== id && s.folderId === folderId && s.name === name),
      '這個資料夾已有同名配方表。', 409);
  }
  if (action === 'save') validateCanvas(canvas);
  if (!sheet) sheets.push({ id, name, folderId, revision: 1, canvas });
  else {
    if (action === 'save') sheet.canvas = canvas;
    else Object.assign(sheet, { name, folderId });
    sheet.revision++;
  }
}

export function createSheetStore(root) {
  const folder = path.join(root, '資料');
  const file = path.join(folder, '配方表.json');
  async function read() {
    let raw;
    try { raw = await readFile(file, 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') return { version: 1, folders: [], sheets: [] };
      throw error;
    }
    try {
      const data = JSON.parse(raw);
      if (data?.version === 1 && Array.isArray(data.folders) && Array.isArray(data.sheets)) return data;
    } catch {}
    requireValid(false, '無法讀取「資料／配方表.json」，原檔已保留。請檢查檔案格式。', 422);
  }
  // 序列化讀取、修改及換檔，避免同時儲存兩份表時互相覆蓋。
  let pending = Promise.resolve();
  async function write(request) {
    const data = await read();
    change(data, request);
    const result = catalog(data);
    const temp = file + '.' + randomUUID() + '.part';
    await mkdir(folder, { recursive: true });
    try {
      await writeFile(temp, JSON.stringify(data), { flag: 'wx', flush: true });
      await rename(temp, file);
    } finally {
      await rm(temp, { force: true }).catch(() => {});
    }
    return result;
  }
  return {
    async list() { return catalog(await read()); },
    async get(id) {
      const sheet = (await read()).sheets.find(s => s.id === id);
      requireValid(sheet, '找不到這份配方表。', 404);
      validateCanvas(sheet.canvas);
      return sheet;
    },
    update(request) {
      const result = pending.then(() => write(request));
      pending = result.catch(() => {});
      return result;
    }
  };
}

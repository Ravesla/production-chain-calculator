import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createSheetStore } from '../server/sheet-store.mjs';
import { validateCanvas } from '../server/validation.mjs';
import { openDatabase } from '../server/database.mjs';
import { calculate } from '../web/calculate.mjs';
import { createSession, emptyCanvas } from '../web/sheet-session.mjs';

async function setup(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'recipe-sheets-'));
  const db = openDatabase(root);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  return { root, store: createSheetStore(db) };
}

function sheet(name, folderId = null) {
  return { action: 'save', id: randomUUID(), name, revision: 0, folderId,
    canvas: { cards: [], links: [], target: null } };
}

function production() {
  const slot = (imageId, quantity) => ({ id: randomUUID(), imageId, quantity });
  const plate = randomUUID(), gear = randomUUID(), motor = randomUUID();
  const a = { id: randomUUID(), name: '馬達', seconds: '10', x: -28.5, y: 81,
    inputs: [slot(gear, '2'), slot(plate, '1')], outputs: [slot(motor, '1')] };
  const b = { id: randomUUID(), name: '齒輪', seconds: '7', x: 8, y: 482,
    inputs: [slot(plate, '3')], outputs: [slot(gear, '4')] };
  const draft = { id: randomUUID(), name: '', seconds: '', x: 33, y: -12, inputs: [], outputs: [] };
  return { cards: [a, b, draft], target: { card: a.id, slot: a.outputs[0].id },
    links: [{ consumer: a.id, input: a.inputs[0].id, supplier: b.id, output: b.outputs[0].id }] };
}

test('重開後保留位置、草稿、圖片、連線與目標，重新計算仍需要 15 塊鐵板', async t => {
  const { root, store } = await setup(t);
  const item = { ...sheet('馬達產線'), canvas: production() };
  const result = await store.update(item);
  assert.equal(result.sheets[0].canvas, undefined);
  const reopened = openDatabase(root);
  let saved;
  try { saved = await createSheetStore(reopened).get(item.id); }
  finally { reopened.close(); }
  assert.deepEqual(saved.canvas, item.canvas);
  assert.deepEqual([...calculate(saved.canvas).raw.values()], [15]);
});

test('啟動時顯示空白首頁，補存草稿後仍需手動開啟配方表', async t => {
  const { store } = await setup(t);
  const item = { ...sheet('馬達產線'), canvas: production() };
  await store.update(item);
  const storage = new Map([['recipes.lastSheet', item.id]]);
  const tab = { getItem: key => storage.get(key), removeItem: key => storage.delete(key) };
  const browser = { window: new EventTarget(), document: new EventTarget(), sessionStorage: tab };
  for (const [key, value] of Object.entries(browser)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.body) return Response.json(await store.update(JSON.parse(options.body)));
    return Response.json(url === '/api/sheets' ? await store.list() : await store.get(item.id));
  });
  const draft = await store.get(item.id);
  draft.canvas.cards[0].name = '改良馬達';
  for (const pending of [false, true]) {
    if (pending) storage.set('recipes.pendingSheet', JSON.stringify(draft));
    const opened = [];
    const session = createSession(emptyCanvas(), canvas => opened.push(canvas), {
      render: () => {}, status: () => {}, error: assert.fail
    });
    await session.start();
    assert.equal(session.active, null);
    assert.deepEqual(opened, [emptyCanvas()]);
    assert.equal(storage.has('recipes.pendingSheet'), false);
    assert.equal((await store.list()).sheets.length, 1);
    await session.perform({ action: 'open', id: item.id });
    assert.deepEqual(opened[1], pending ? draft.canvas : item.canvas);
  }
});

test('資料夾改名、表格移動、同名檢查、非空資料夾保護和刪除', async t => {
  const { store } = await setup(t);
  const folder = { id: randomUUID(), name: '工廠', action: 'folder' };
  await store.update(folder);
  const first = sheet('零件', folder.id), second = sheet('零件');
  await store.update(first);
  await store.update(second);
  await store.update({ ...folder, name: '工廠二' });
  assert.equal((await store.list()).folders[0].name, '工廠二');
  await assert.rejects(store.update({ ...folder, action: 'removeFolder' }), /先移出/);
  const move = { ...first, action: 'edit', revision: 1, folderId: null };
  await assert.rejects(store.update(move), /同名/);
  await store.update({ ...move, name: '零件 A' });
  await store.update({ ...folder, action: 'removeFolder' });
  assert.equal((await store.get(first.id)).folderId, null);
  await store.update({ action: 'remove', id: first.id, revision: 2 });
  await assert.rejects(store.get(first.id), { status: 404 });
  assert.equal((await store.list()).sheets[0].id, second.id);
});

test('同時儲存不同配方互不影響，過期的分頁不可覆寫或刪除新版', async t => {
  const { store } = await setup(t);
  const a = sheet('原版'), b = sheet('副本');
  await Promise.all([store.update(a), store.update(b)]);
  const edited = { ...a, revision: 1, canvas: production() };
  await store.update(edited);
  await assert.rejects(store.update({ ...a, revision: 1 }), { status: 409 });
  await assert.rejects(store.update({ ...a, revision: 1, action: 'remove' }), { status: 409 });
  assert.deepEqual((await store.get(a.id)).canvas, edited.canvas);
  assert.deepEqual((await store.get(b.id)).canvas, b.canvas);
});

test('錯誤的目標、重複連線、錯誤物品與循環連線都不會被存入', () => {
  const canvas = production();
  const [a, b] = canvas.cards;
  const [link] = canvas.links;
  assert.throws(() => validateCanvas({ ...canvas, target: { card: b.id, slot: a.outputs[0].id } }));
  assert.throws(() => validateCanvas({ ...canvas, links: [link, link] }));
  assert.throws(() => validateCanvas({ ...canvas, links: [{ ...link, input: a.inputs[1].id }] }));
  b.inputs[0].imageId = a.outputs[0].imageId;
  canvas.links.push({ consumer: b.id, input: b.inputs[0].id, supplier: a.id, output: a.outputs[0].id });
  assert.throws(() => validateCanvas(canvas), /循環/);
});

test('首次移轉遇到損壞舊檔會回滾；修正後可匯入，再次開啟不會重複匯入', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'recipe-import-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, '資料'));
  const file = path.join(root, '資料', '配方表.json');
  await writeFile(file, '{"broken":');
  assert.throws(() => openDatabase(root), /無法匯入/);
  assert.equal(await readFile(file, 'utf8'), '{"broken":');
  const folder = {id: randomUUID(), name: '產線'};
  const {action, ...original} = sheet('齒輪', folder.id);
  original.revision = 7; original.canvas = production();
  const good = JSON.stringify({version:1, folders:[folder], sheets:[original]});
  await writeFile(file, good);
  const db = openDatabase(root);
  try {
    const store = createSheetStore(db);
    assert.deepEqual(await store.get(original.id), original);
    await store.update({...original, action:'remove'});
  } finally { db.close(); }
  const again = openDatabase(root);
  try { assert.deepEqual((await createSheetStore(again).list()).sheets, []); }
  finally { again.close(); }
  assert.equal(await readFile(file, 'utf8'), good);
});

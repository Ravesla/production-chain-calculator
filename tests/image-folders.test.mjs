import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase } from '../server/database.mjs';
import { createImageStore } from '../server/image-store.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=', 'base64');

test('既有 PNG、分類、移動及最後選擇在重開與搬移專案後保留', () => {
  const temp = mkdtempSync(path.join(tmpdir(), 'canvas-gallery-'));
  let root = path.join(temp, '原位置');
  const library = path.join(root, '資料', '圖片庫');
  mkdirSync(library, {recursive:true});
  const oldName = randomUUID() + '.png';
  writeFileSync(path.join(library, oldName), png);
  let db;
  try {
    db = openDatabase(root);
    let store = createImageStore(root, db);
    store.initialize();
    const [original] = store.list();
    assert.equal(original.categoryId, null);
    const parts = store.createCategory('零件');
    const materials = store.createCategory('原料');
    assert.equal(store.catalog().categoryId, materials.id);
    store.select(parts.id);
    const saved = store.save(png, parts.id);
    assert.deepEqual(readFileSync(path.join(library, '零件', saved.id + '.png')), png);
    assert.equal(store.move(original.id, parts.id).url, original.url);
    assert.deepEqual(readFileSync(path.join(library, '零件', oldName)), png);
    assert.throws(() => readFileSync(path.join(library, oldName)), {code:'ENOENT'});
    for (const bad of ['..', '../別處', 'D:', 'nul.txt', '尾端.', '未分類', '']) {
      assert.throws(() => store.createCategory(bad), {status:400});
    }
    assert.throws(() => store.createCategory('零件'), {status:409});
    assert.throws(() => store.move(original.id, randomUUID()), {status:404});
    assert.deepEqual(store.read(oldName), png);
    db.close(); db = null;
    const movedRoot = path.join(temp, '新位置');
    renameSync(root, movedRoot); root = movedRoot;
    db = openDatabase(root);
    store = createImageStore(root, db);
    store.initialize();
    assert.equal(store.catalog().categoryId, parts.id);
    assert.equal(store.list().length, 2);
    assert.deepEqual(store.read(oldName), png);
    store.move(original.id, null);
    assert.equal(store.list().find(image => image.id === original.id).categoryId, null);
    assert.deepEqual(readFileSync(path.join(root, '資料', '圖片庫', oldName)), png);
  } finally { db?.close(); rmSync(temp, {recursive:true, force:true}); }
});

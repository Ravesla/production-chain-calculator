import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { transaction } from './database.mjs';
import { isId, requireValid } from './validation.mjs';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const imageName = /^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.png$/;
export const maxImageBytes = 24 * 1024 * 1024;

function validName(name) {
  return name.length > 0 && name.length <= 80 && name === name.trim() && name !== '未分類'
    && !/[<>:"/\\|?*\x00-\x1f]/.test(name) && !/[. ]$/.test(name)
    && !/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[0-9¹²³]|LPT[0-9¹²³])(?:\.|$)/i.test(name);
}
function directory(dir) {
  const stat = lstatSync(dir);
  requireValid(stat.isDirectory() && !stat.isSymbolicLink(), '圖片分類必須是專案內的實體資料夾。');
  return dir;
}
function describe({id, filename, categoryId}) {
  return { id, url: '/images/' + filename, label: '物品 ' + id.slice(0, 6).toUpperCase(), categoryId };
}
function validatePng(bytes) {
  requireValid(bytes.length >= 45 && bytes.subarray(0, 8).equals(pngSignature)
    && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR'
    && bytes.readUInt32BE(16) && bytes.readUInt32BE(20)
    && bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND',
  '圖片格式不完整，請重新擷取並貼上。');
}

export function createImageStore(root, db) {
  const parent = path.join(root, '資料');
  const folder = path.join(parent, '圖片庫');
  const columns = 'id, filename, category_id AS categoryId';
  const byId = db.prepare('SELECT ' + columns + ' FROM images WHERE id = ?');
  const all = db.prepare('SELECT ' + columns + ' FROM images ORDER BY id');
  const categories = db.prepare('SELECT id, name FROM image_categories ORDER BY name');
  const findCategory = db.prepare('SELECT name FROM image_categories WHERE id = ?');
  const insertCategory = db.prepare('INSERT INTO image_categories(id, name) VALUES (?, ?)');
  const insertImage = db.prepare('INSERT INTO images(id, filename, category_id) VALUES (?, ?, ?)');
  const remember = db.prepare('UPDATE library_state SET category_id = ? WHERE id = 1');

  function categoryPath(id) {
    directory(parent);
    directory(folder);
    if (id === null) return folder;
    const category = isId(id) && findCategory.get(id);
    requireValid(category && validName(category.name), '找不到這個圖片分類。', 404);
    return directory(path.join(folder, category.name));
  }
  function filePath(image) {
    const file = path.join(categoryPath(image.categoryId), image.filename);
    requireValid(lstatSync(file).isFile(), '圖片必須是專案內的 PNG 檔案。');
    return file;
  }
  function catalog() {
    return { images: all.all().map(describe), categories: categories.all(),
      categoryId: db.prepare('SELECT category_id FROM library_state WHERE id = 1').get().category_id };
  }
  function indexDirectory(dir, categoryId) {
    for (const entry of readdirSync(directory(dir), { withFileTypes: true })) {
      if (!entry.isFile() || !imageName.test(entry.name)) continue;
      const id = entry.name.slice(0, -4);
      requireValid(!byId.get(id), '圖庫中有重複的圖片識別碼：' + id);
      insertImage.run(id, entry.name, categoryId);
    }
  }
  return {
    folder, catalog,
    list: () => all.all().map(describe),
    initialize() {
      directory(parent);
      mkdirSync(folder, { recursive: true });
      directory(folder);
      // 磁碟上的 PNG 是原檔。交易內重建索引，也能修復意外中斷的分類移動。
      transaction(db, () => {
        db.exec('DELETE FROM images');
        indexDirectory(folder, null);
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
          if (!entry.isDirectory() || !validName(entry.name)) continue;
          let category = db.prepare('SELECT id FROM image_categories WHERE name = ?').get(entry.name);
          if (!category) {
            category = { id: randomUUID() };
            insertCategory.run(category.id, entry.name);
          }
          indexDirectory(path.join(folder, entry.name), category.id);
        }
        for (const category of categories.all()) {
          requireValid(validName(category.name), '資料庫內的圖片分類名稱無效。');
          mkdirSync(path.join(folder, category.name), { recursive: true });
          categoryPath(category.id);
        }
      });
    },
    createCategory(value) {
      const name = typeof value === 'string' ? value.trim().normalize('NFC') : '';
      requireValid(validName(name), '請輸入有效的分類名稱（最多 80 字），避開 Windows 保留名稱、路徑符號與「未分類」。');
      let createdDirectory;
      try {
        return transaction(db, () => {
          const dir = path.join(categoryPath(null), name);
          requireValid(!existsSync(dir) && !db.prepare('SELECT 1 FROM image_categories WHERE name = ?').get(name),
            '已有同名圖片分類。', 409);
          const id = randomUUID();
          insertCategory.run(id, name);
          remember.run(id);
          mkdirSync(dir);
          createdDirectory = dir;
          return {id, name};
        });
      } catch (error) {
        if (createdDirectory) rmdirSync(createdDirectory);
        throw error;
      }
    },
    select(id) {
      categoryPath(id);
      remember.run(id);
      return {categoryId: id};
    },
    read(filename) {
      const image = imageName.test(filename) && byId.get(filename.slice(0, -4));
      requireValid(image, '找不到圖片。', 404);
      return readFileSync(filePath(image));
    },
    save(bytes, categoryId = null) {
      validatePng(bytes);
      const id = randomUUID(), filename = id + '.png';
      let createdFile;
      try {
        return transaction(db, () => {
          const file = path.join(categoryPath(categoryId), filename);
          insertImage.run(id, filename, categoryId);
          const temp = file + '.part';
          try {
            writeFileSync(temp, bytes, {flag: 'wx', flush: true});
            renameSync(temp, file);
            createdFile = file;
          } finally { rmSync(temp, {force: true}); }
          return describe({id, filename, categoryId});
        });
      } catch (error) {
        if (createdFile) rmSync(createdFile, {force: true});
        throw error;
      }
    },
    move(id, categoryId) {
      let moved;
      try {
        return transaction(db, () => {
          const image = isId(id) && byId.get(id);
          requireValid(image, '找不到圖片。', 404);
          const dest = path.join(categoryPath(categoryId), image.filename);
          if (categoryId !== image.categoryId) {
            const source = filePath(image);
            requireValid(!existsSync(dest), '目標分類已有同名檔案。', 409);
            db.prepare('UPDATE images SET category_id = ? WHERE id = ?').run(categoryId, id);
            renameSync(source, dest);
            moved = {source, dest};
          }
          return describe({...image, categoryId});
        });
      } catch (error) {
        if (moved) renameSync(moved.dest, moved.source);
        throw error;
      }
    }
  };
}

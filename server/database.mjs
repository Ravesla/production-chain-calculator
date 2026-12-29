import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isId, isText, validateCanvas } from './validation.mjs';

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function importLegacy(db, directory) {
  let raw;
  try { raw = readFileSync(path.join(directory, '配方表.json'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.folders) || !Array.isArray(data.sheets)) {
      throw new Error('不支援的格式');
    }
    const addFolder = db.prepare('INSERT INTO sheet_folders(id, name) VALUES (?, ?)');
    const addSheet = db.prepare('INSERT INTO sheets(id, name, folder_id, revision, canvas_json) VALUES (?, ?, ?, ?, ?)');
    for (const folder of data.folders) {
      if (!isId(folder.id) || !isText(folder.name) || !folder.name.trim()) throw new Error('資料夾格式錯誤');
      addFolder.run(folder.id, folder.name);
    }
    for (const sheet of data.sheets) {
      if (!isId(sheet.id) || !isText(sheet.name) || !sheet.name.trim()
          || !Number.isSafeInteger(sheet.revision) || sheet.revision < 1) throw new Error('配方表格式錯誤');
      validateCanvas(sheet.canvas);
      addSheet.run(sheet.id, sheet.name, sheet.folderId, sheet.revision, JSON.stringify(sheet.canvas));
    }
  } catch (error) {
    throw new Error('無法匯入「資料／配方表.json」，原檔已保留。' + error.message);
  }
}

export function openDatabase(root) {
  const directory = path.join(root, '資料');
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(path.join(directory, '圖形化計算工具.sqlite'));
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    transaction(db, () => {
      const version = db.prepare('PRAGMA user_version').get().user_version;
      if (version === 1) return;
      if (version !== 0) throw new Error('此資料庫版本較新，請使用對應版本的工具。');
      db.exec(`
        CREATE TABLE sheet_folders (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE);
        CREATE TABLE sheets (
          id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, folder_id TEXT REFERENCES sheet_folders(id),
          revision INTEGER NOT NULL CHECK(revision > 0), canvas_json TEXT NOT NULL CHECK(json_valid(canvas_json))
        );
        CREATE UNIQUE INDEX sheet_name_in_folder ON sheets(IFNULL(folder_id, ''), name);
        CREATE TABLE image_categories (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL COLLATE NOCASE UNIQUE);
        CREATE TABLE images (
          id TEXT PRIMARY KEY NOT NULL, filename TEXT NOT NULL UNIQUE,
          category_id TEXT REFERENCES image_categories(id)
        );
        CREATE INDEX images_by_category ON images(category_id);
        CREATE TABLE library_state (
          id INTEGER PRIMARY KEY CHECK(id = 1), category_id TEXT REFERENCES image_categories(id)
        );
        INSERT INTO library_state VALUES (1, NULL);
      `);
      importLegacy(db, directory);
      db.exec('PRAGMA user_version = 1');
    });
    return db;
  } catch (error) { db.close(); throw error; }
}

import { transaction } from './database.mjs';
import { isId, isText, requireValid, validateCanvas } from './validation.mjs';

export function createSheetStore(db) {
  const columns = 'id, name, folder_id AS folderId, revision';
  const folders = db.prepare('SELECT id, name FROM sheet_folders ORDER BY rowid');
  const sheets = db.prepare('SELECT ' + columns + ' FROM sheets ORDER BY rowid');
  const find = db.prepare('SELECT ' + columns + ' FROM sheets WHERE id = ?');
  const getSheet = db.prepare('SELECT ' + columns + ', canvas_json FROM sheets WHERE id = ?');
  const folderExists = db.prepare('SELECT 1 FROM sheet_folders WHERE id = ?');
  const sameFolder = db.prepare('SELECT 1 FROM sheet_folders WHERE name = ? AND id <> ?');
  const sameSheet = db.prepare('SELECT 1 FROM sheets WHERE folder_id IS ? AND name = ? AND id <> ?');

  function catalog() { return { folders: folders.all(), sheets: sheets.all() }; }

  function update(request) {
    requireValid(isId(request?.id));
    const { id, action, folderId, revision, canvas } = request;
    const name = isText(request.name) ? request.name.trim() : '';
    if (action === 'folder') {
      requireValid(name, '請輸入資料夾名稱。');
      requireValid(name !== '未分類' && !sameFolder.get(name, id), '已有同名資料夾。', 409);
      db.prepare('INSERT INTO sheet_folders VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name').run(id, name);
      return;
    }
    if (action === 'removeFolder') {
      requireValid(folderExists.get(id), '找不到資料夾。', 404);
      requireValid(!db.prepare('SELECT 1 FROM sheets WHERE folder_id = ? LIMIT 1').get(id), '請先移出資料夾內的配方表。', 409);
      db.prepare('DELETE FROM sheet_folders WHERE id = ?').run(id);
      return;
    }
    const sheet = find.get(id);
    requireValid(sheet ? sheet.revision === revision : revision === 0 && action === 'save',
      '這份配方表已在其他分頁變更。請另存副本或重新整理。', 409);
    if (action === 'remove') {
      db.prepare('DELETE FROM sheets WHERE id = ?').run(id);
      return;
    }
    requireValid(action === 'save' || action === 'edit');
    if (!sheet || action === 'edit') {
      requireValid(name, '請輸入配方表名稱。');
      requireValid(folderId === null || (isId(folderId) && folderExists.get(folderId)), '找不到指定資料夾。');
      requireValid(!sameSheet.get(folderId, name, id), '這個資料夾已有同名配方表。', 409);
    }
    if (action === 'edit') {
      db.prepare('UPDATE sheets SET name = ?, folder_id = ?, revision = revision + 1 WHERE id = ?').run(name, folderId, id);
      return;
    }
    validateCanvas(canvas);
    const json = JSON.stringify(canvas);
    if (sheet) db.prepare('UPDATE sheets SET canvas_json = ?, revision = revision + 1 WHERE id = ?').run(json, id);
    else db.prepare('INSERT INTO sheets(id, name, folder_id, revision, canvas_json) VALUES (?, ?, ?, 1, ?)').run(id, name, folderId, json);
  }
  return {
    async list() { return catalog(); },
    async get(id) {
      const row = getSheet.get(id);
      requireValid(row, '找不到這份配方表。', 404);
      const { canvas_json, ...sheet } = row;
      const canvas = JSON.parse(canvas_json);
      validateCanvas(canvas);
      return { ...sheet, canvas };
    },
    async update(request) {
      return transaction(db, () => { update(request); return catalog(); });
    }
  };
}

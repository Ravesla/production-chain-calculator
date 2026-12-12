import { el, icon, iconButton } from './icons.mjs';

export const images = new Map();
export function itemImage(id) {
  const info = images.get(id);
  const img = el('img');
  img.alt = info?.label || '未知物品';
  if (info) img.src = info.url;
  img.draggable = false;
  return img;
}
let pending, pick, saving = false, message = '', failed = false, sequence = 0;
const dialog = document.querySelector('#picker');
const status = document.querySelector('#server-state');

function setMessage(text, error = false) { message = text; failed = error; }
function online(ok) {
  status.textContent = ok ? '本機已連線' : '服務未連線';
  status.classList.toggle('online', ok);
}
async function pngFromClipboard(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('圖片轉換失敗，請縮小擷取範圍後再貼上。');
    if (png.size > 24 * 1024 * 1024) throw new Error('圖片超過 24 MB，請縮小擷取範圍。');
    return png;
  } finally { bitmap.close(); }
}
function clearPending() {
  if (pending) URL.revokeObjectURL(pending.url);
  pending = null;
}
async function paste(event) {
  if (document.querySelector('dialog[open]:not(#picker)')) return;
  const file = [...(event.clipboardData?.items || [])].find(item => item.type.startsWith('image/'))?.getAsFile();
  if (!file && event.target.closest('input,textarea,[contenteditable=true]')) return;
  event.preventDefault();
  if (saving) return;
  const ticket = ++sequence;
  clearPending();
  if (!file) { setMessage('剪貼簿沒有圖片。請先用 Win + Shift + S 擷取物品。', true); render(); return; }
  setMessage('正在讀取圖片…'); render();
  try {
    const blob = await pngFromClipboard(file);
    if (ticket !== sequence) return;
    pending = { blob, url: URL.createObjectURL(blob) };
    setMessage('預覽就緒，按 Enter 儲存。');
  } catch (error) {
    if (ticket !== sequence) return;
    setMessage(error.message.includes('範圍') ? error.message : '無法讀取這張圖片，請重新擷取後貼上。', true);
  }
  render();
}
async function save() {
  if (!pending || saving) return;
  saving = true; setMessage('正在寫入圖片…'); render();
  try {
    const response = await fetch('/api/images', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: pending.blob });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '儲存失敗，請再試一次。');
    images.set(data.id, data); clearPending(); online(true);
    setMessage('圖片已儲存。');
  } catch (error) {
    if (error instanceof TypeError) online(false);
    setMessage(error instanceof TypeError ? '無法連到本機服務。請重新啟動後再按 Enter 儲存。' : error.message, true);
  } finally { saving = false; render(); }
}
function draw(container, choosing) {
  const pasteArea = el('div', 'paste-box');
  pasteArea.tabIndex = 0; pasteArea.setAttribute('aria-label', '貼上物品截圖');
  pasteArea.innerHTML = icon('paste', 26) + '<strong>貼上物品截圖</strong><small><kbd>Ctrl</kbd> + <kbd>V</kbd> 貼上，再按 <kbd>Enter</kbd> 儲存</small>';
  container.replaceChildren(pasteArea);
  if (pending) {
    const row = el('div', 'preview');
    const img = el('img'); img.src = pending.url; img.alt = '待儲存預覽';
    const commit = el('button','mini-btn','儲存圖片'); commit.onclick = save; commit.disabled = saving;
    const cancel = iconButton('close', '取消預覽'); cancel.disabled = saving;
    cancel.onclick = () => { clearPending(); setMessage(''); render(); };
    row.append(img,commit,cancel); container.append(row);
  }
  if (message) {
    const msg = el('p', 'library-message' + (failed ? ' error' : ''), message);
    msg.setAttribute('role','status'); container.append(msg);
  }
  if (!images.size) {
    container.append(el('p', 'library-empty', '圖庫目前沒有物品。已儲存的截圖會顯示在這裡。')); return;
  }
  const grid = el('div', 'thumb-grid');
  for (const info of images.values()) {
    const tile = el(choosing ? 'button' : 'div','thumb');
    tile.title = info.label;
    tile.append(itemImage(info.id), el('small','',info.label.slice(3)));
    if (choosing) tile.onclick = () => { const select = pick; dialog.close(); select?.(info.id); };
    grid.append(tile);
  }
  container.append(grid);
}
function render() {
  document.querySelector('#image-count').textContent = images.size;
  draw(document.querySelector('#library'), false);
  if (dialog.open) draw(document.querySelector('#picker-library'), true);
}
export function openPicker(title, callback) {
  pick = callback; document.querySelector('#picker-title').textContent = title;
  dialog.showModal(); render(); dialog.querySelector('.paste-box').focus();
}
export async function loadLibrary() {
  document.addEventListener('paste', paste);
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.target.closest('input,textarea')) return;
    if (event.key === 'Enter' && pending && !document.querySelector('dialog[open]:not(#picker)')) {
      event.preventDefault(); event.stopImmediatePropagation(); save();
    }
  }, true);
  try {
    const response = await fetch('/api/images');
    if (!response.ok) throw new Error();
    for (const image of await response.json()) images.set(image.id, image);
    online(true);
  } catch { online(false); setMessage('無法載入圖片庫。請確認服務已啟動，再重新整理網頁。', true); }
  render();
}

import { el } from './icons.mjs';
import { createGalleryView } from './gallery-view.mjs';
import { imageFolders } from './image-folders.mjs';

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
let loaded = false;
const dialog = document.querySelector('#picker');
const status = document.querySelector('#server-state');
const folders = imageFolders({render, message: setMessage, moved: info => images.set(info.id, info)});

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
  if (!pending || saving || folders.busy || !loaded) return;
  saving = true; setMessage('正在寫入圖片…'); render();
  try {
    const url = folders.id ? '/api/images?category=' + encodeURIComponent(folders.id) : '/api/images';
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: pending.blob });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '儲存失敗，請再試一次。');
    images.set(data.id, data); clearPending(); online(true);
    setMessage('圖片已儲存到「' + folders.label() + '」。');
  } catch (error) {
    if (error instanceof TypeError) online(false);
    setMessage(error instanceof TypeError ? '無法連到本機服務。請重新啟動後再按 Enter 儲存。' : error.message, true);
  } finally { saving = false; render(); }
}
const viewOptions = {
  folders, itemImage, save,
  cancel() { clearPending(); setMessage(''); render(); }
};
const sidebar = createGalleryView(document.querySelector('#library'), viewOptions);
const picker = createGalleryView(document.querySelector('#picker-library'), {
  ...viewOptions,
  choose(id) {
    const callback = pick;
    dialog.close();
    callback?.(id);
  }
});
function currentView() {
  const items = [...images.values()].filter(info => info.categoryId === folders.id);
  return { items, pending, saving, loaded, message, failed };
}
function render() {
  document.querySelector('#image-count').textContent = images.size;
  const view = currentView();
  sidebar.update(view);
  if (dialog.open) picker.update(view);
}
export function openPicker(title, callback) {
  pick = callback; document.querySelector('#picker-title').textContent = title;
  picker.update(currentView());
  dialog.showModal();
  picker.focusPaste();
}
export async function loadLibrary() {
  render();
  document.addEventListener('paste', paste);
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.target.closest('input,textarea,select')) return;
    if (event.key === 'Enter' && pending && !document.querySelector('dialog[open]:not(#picker)')) {
      event.preventDefault(); event.stopImmediatePropagation(); save();
    }
  }, true);
  try {
    const response = await fetch('/api/image-library');
    if (!response.ok) throw new Error();
    const catalog = await response.json();
    for (const image of catalog.images) images.set(image.id, image);
    folders.load(catalog);
    loaded = true;
    online(true);
  } catch { online(false); setMessage('無法載入圖片庫。請確認服務已啟動，再重新整理網頁。', true); }
  render();
}

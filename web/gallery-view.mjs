import { el, icon, iconButton } from './icons.mjs';

// 側欄與選圖視窗各自保留一份 DOM，只有資料變動時才更新縮圖清單。
export function createGalleryView(container, { folders, itemImage, choose, save, cancel }) {
  const controls = folders.controls();
  const paste = el('div', 'paste-box');
  paste.tabIndex = 0;
  paste.setAttribute('aria-label', '貼上物品截圖');
  paste.innerHTML = icon('paste', 26) + '<strong>貼上物品截圖</strong><small><kbd>Ctrl</kbd> + <kbd>V</kbd> 貼上，再按 <kbd>Enter</kbd> 儲存</small>';

  const preview = el('div', 'preview');
  const photo = el('img');
  photo.alt = '待儲存預覽';
  const commit = el('button', 'mini-btn', '儲存圖片');
  commit.onclick = save;
  const discard = iconButton('close', '取消預覽');
  discard.onclick = cancel;
  preview.append(commit, discard);
  const status = el('p', 'library-message');
  status.setAttribute('role', 'status');
  const empty = el('p', 'library-empty', '這個分類還沒有圖片。');
  const grid = el('div', 'thumb-grid');
  container.replaceChildren(controls.element, paste, preview, status, empty, grid);

  let lastCategory, lastClickable, displayed = [];
  function tile(info, clickable) {
    const node = el(clickable ? 'button' : 'div', 'thumb');
    const move = !choose && clickable;
    node.title = (move ? '移動' : '') + info.label;
    node.append(itemImage(info.id), el('small', '', info.label.slice(3) + (move ? ' · 移動' : '')));
    if (choose) node.onclick = () => choose(info.id);
    else if (move) node.onclick = () => folders.edit(info);
    return node;
  }

  return {
    focusPaste() { paste.focus({preventScroll: true}); },
    update({items, pending, saving, loaded, message, failed}) {
      const disabled = saving || !loaded || folders.busy;
      controls.update(disabled);
      preview.hidden = !pending;
      if (pending && photo.getAttribute('src') !== pending.url) {
        photo.src = pending.url;
        preview.prepend(photo);
      } else if (!pending && photo.parentElement) {
        photo.remove();
        photo.removeAttribute('src');
      }
      commit.disabled = disabled;
      discard.disabled = saving;
      status.hidden = !message;
      if (status.textContent !== message) status.textContent = message;
      status.classList.toggle('error', failed);
      empty.hidden = !loaded || items.length > 0;
      grid.hidden = !items.length;
      const clickable = Boolean(choose || folders.canMove);
      const switched = lastCategory !== folders.id;
      if (switched || clickable !== lastClickable || displayed.length !== items.length ||
          items.some((item, i) => item !== displayed[i])) {
        grid.replaceChildren(...items.map(info => tile(info, clickable)));
        if (switched) grid.scrollTop = 0;
        displayed = items;
        lastCategory = folders.id;
        lastClickable = clickable;
      }
      if (clickable) for (const node of grid.children) node.disabled = disabled;
    }
  };
}

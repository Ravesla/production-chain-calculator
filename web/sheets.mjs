import { el, icon, iconButton } from './icons.mjs';
import { createSession, untitled } from './sheet-session.mjs';

const $ = selector => document.querySelector(selector);
const root = $('.layout'), list = $('#sheet-list'), menu = $('#sheet-menu');
const dialog = $('#sheet-dialog'), form = $('#sheet-form');
const name = $('#sheet-name'), folder = $('#sheet-folder'), submit = $('#sheet-submit');
const narrow = matchMedia('(max-width: 1100px)');
const unfiled = { id: null, name: '未分類' };

export function initializeSheets(model, openCanvas, toast) {
  let index, command, busy = false;
  const collapsed = new Set();
  const session = createSession(model, openCanvas, { render, status, error: e => toast(e.message) });
  function status(text, error) {
    const node = $('#save-status');
    node.textContent = text;
    node.title = error || '';
    node.classList.toggle('error-text', !!error);
  }

  function shelf(visible) {
    $('#shelf').hidden = !visible;
    $('#show-shelf').hidden = visible && !narrow.matches;
    $('#show-shelf').setAttribute('aria-expanded', String(visible));
    $('#shelf-shade').hidden = !(visible && narrow.matches);
    root.classList.toggle('with-shelf', visible && !narrow.matches);
  }
  function resetShelf() { shelf(!narrow.matches); }
  $('#hide-shelf').onclick = $('#shelf-shade').onclick = () => shelf(false);
  $('#show-shelf').onclick = () => shelf(true);
  narrow.addEventListener('change', resetShelf);
  resetShelf();

  function lock(value) {
    busy = value;
    $('#shelf').inert = value;
    $('.workspace').inert = value;
    $('#new-card').disabled = value;
    form.setAttribute('aria-busy', String(value));
    form.querySelectorAll('button, input, select').forEach(node => { node.disabled = value; });
  }
  lock(true);

  async function run(change) {
    if (busy) return;
    lock(true);
    try {
      await session.perform(change);
      if (dialog.open) dialog.close();
      if (change.action === 'folder') {
        collapsed.delete(change.id);
        render(index, session.active);
      }
      if (['open', 'new', 'copy'].includes(change.action) && narrow.matches) shelf(false);
    } catch (error) {
      if (dialog.open) $('#sheet-error').textContent = error.message;
      else toast(error.message);
    } finally { lock(false); }
  }

  function edit(action, entry, destination = session.active?.folderId ?? null) {
    const isFolder = action === 'folder' || action === 'removeFolder';
    const remove = action === 'remove' || action === 'removeFolder';
    const titles = {
      new: '新增配方表', copy: session.active ? '另存副本' : '儲存配方表',
      edit: '重新命名或移動', remove: '刪除配方表',
      folder: entry ? '重新命名資料夾' : '新增資料夾', removeFolder: '刪除資料夾'
    };
    command = { action, id: entry?.id ?? crypto.randomUUID(), revision: entry?.revision };
    $('#sheet-heading').textContent = titles[action];
    $('#name-field').hidden = remove;
    $('#name-field span').textContent = isFolder ? '資料夾名稱' : '配方表名稱';
    $('#folder-field').hidden = isFolder || remove;
    name.required = !remove;
    name.value = entry?.name || '';
    if (action === 'copy' && session.active) {
      name.value = session.freeName(session.active.name.slice(0, 74) + ' 副本', destination);
    }
    folder.replaceChildren(...[unfiled, ...index.folders].map(f => new Option(f.name, f.id || '')));
    folder.value = (entry ? entry.folderId : destination) || '';
    $('#sheet-note').textContent = remove
      ? '確定刪除「' + entry.name + '」？刪除後無法復原。'
      : action === 'copy' && session.active ? '將目前的畫布複製到新配方表，並開啟副本。' : '';
    $('#sheet-error').textContent = '';
    submit.textContent = remove ? '刪除' : action === 'new' || (isFolder && !entry) ? '建立' : '儲存';
    submit.classList.toggle('danger', remove);
    dialog.showModal();
  }

  // 選字期間將 Enter 和 Esc 留給輸入法，不送出表單或關閉視窗。
  let composingName = false;
  name.addEventListener('compositionstart', () => { composingName = true; });
  name.addEventListener('compositionend', () => { composingName = false; });
  name.addEventListener('blur', () => { composingName = false; });
  dialog.oncancel = event => { if (busy || composingName) event.preventDefault(); };
  form.onsubmit = event => {
    event.preventDefault();
    if (composingName) return;
    if (name.required && !name.value.trim()) {
      $('#sheet-error').textContent = '請輸入名稱。';
      return;
    }
    run({ ...command, name: name.value.trim(), folderId: folder.value || null });
  };

  function options(item, isFolder) {
    const button = iconButton('more', item.name + '的選項');
    button.onclick = () => {
      const rename = el('button'), remove = el('button', 'danger');
      rename.innerHTML = icon('pencil', 15) + (isFolder ? '重新命名' : '重新命名或移動');
      remove.innerHTML = icon('trash', 15) + (isFolder ? '刪除資料夾' : '刪除配方表');
      rename.onclick = () => { menu.hidePopover(); edit(isFolder ? 'folder' : 'edit', item); };
      remove.onclick = () => {
        menu.hidePopover();
        if (isFolder && index.sheets.some(s => s.folderId === item.id)) {
          toast('請先用「重新命名或移動」移出資料夾內的配方表。');
        } else edit(isFolder ? 'removeFolder' : 'remove', item);
      };
      menu.replaceChildren(rename, remove);
      const rect = button.getBoundingClientRect();
      menu.showPopover();
      menu.style.left = Math.max(6, Math.min(rect.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 6)) + 'px';
      menu.style.top = Math.max(6, Math.min(rect.bottom, innerHeight - menu.offsetHeight - 6)) + 'px';
      rename.focus();
    };
    return button;
  }

  function group(item, rows, active) {
    const block = el('section', 'sheet-group');
    const head = el('div', 'folder-row');
    const toggle = el('button', 'folder-toggle');
    toggle.innerHTML = icon('chevron', 15) + icon('folder', 17);
    toggle.append(el('span', '', item.name), el('small', '', rows.length));
    toggle.title = item.name;
    const contents = el('div', 'sheet-rows');
    function fold(close) {
      if (close) collapsed.add(item.id);
      else collapsed.delete(item.id);
      contents.hidden = close;
      toggle.setAttribute('aria-expanded', String(!close));
    }
    toggle.onclick = () => fold(!contents.hidden);
    fold(collapsed.has(item.id));
    const add = iconButton('plus', '在「' + item.name + '」新增配方表');
    add.onclick = () => edit('new', null, item.id);
    head.append(toggle, add);
    if (item.id) head.append(options(item, true));
    block.append(head, contents);
    for (const sheet of rows) {
      const row = el('div', 'sheet-row');
      const button = el('button', 'open-sheet');
      button.innerHTML = icon('sheets', 16);
      button.append(el('span', '', sheet.name));
      button.title = sheet.name;
      if (sheet.id === active?.id) button.setAttribute('aria-current', 'page');
      button.onclick = () => {
        if (sheet.id !== session.active?.id) run({ action: 'open', id: sheet.id });
        else if (narrow.matches) shelf(false);
      };
      row.append(button, options(sheet, false));
      contents.append(row);
    }
    if (!rows.length) contents.append(el('p', 'empty-group', '尚無配方表'));
    return block;
  }

  function render(data, active, reveal = false) {
    index = data;
    const title = active?.name || untitled;
    $('#sheet-title span').textContent = title;
    $('#sheet-title').title = title + ' · 重新命名或移動';
    document.title = active ? title + ' · 圖形化計算工具' : '圖形化計算工具';
    if (reveal && active) collapsed.delete(active.folderId);
    const sheets = active?.revision === 0 ? [...index.sheets, active] : index.sheets;
    const groups = [...index.folders, unfiled].map(f => group(f, sheets.filter(s => s.folderId === f.id), active));
    list.replaceChildren(...groups);
    if (!sheets.length) list.append(el('p', 'shelf-tip', '新增配方表，或直接在畫布加一張卡片，即可自動儲存。'));
    if (reveal) list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  async function save() {
    if (busy || document.querySelector('dialog[open]')) return;
    if (!session.active) return edit('copy');
    try { await session.flush(); toast('已儲存「' + session.active.name + '」'); }
    catch (error) { toast(error.message); }
  }
  $('#new-folder').onclick = () => edit('folder');
  $('#new-sheet').onclick = () => edit('new');
  $('#save-sheet').onclick = save;
  $('#copy-sheet').onclick = () => edit('copy');
  $('#sheet-title').onclick = () => session.active ? edit('edit', session.active) : edit('copy');
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229 || composingName) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!e.repeat) save();
    }
    if (e.key === 'Escape' && narrow.matches && !document.querySelector('dialog[open], :popover-open')) shelf(false);
  });

  return {
    dirty: session.dirty,
    async start() {
      try { await session.start(); }
      catch (error) {
        if (!index) render({ folders: [], sheets: [] }, null);
        status('載入失敗', error.message);
        toast(error.message);
      } finally { lock(false); }
    }
  };
}

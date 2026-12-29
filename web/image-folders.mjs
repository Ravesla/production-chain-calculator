import { el, iconButton } from './icons.mjs';

async function post(route, values) {
  let response;
  try {
    response = await fetch(route, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values)});
  } catch { throw new Error('無法連到本機服務，請重新啟動後再試。'); }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '圖片分類操作失敗。');
  return data;
}

export function imageFolders({render, message, moved}) {
  const dialog = document.querySelector('#image-folder-dialog');
  const form = dialog.querySelector('form');
  const name = form.elements.namedItem('name');
  const destination = form.elements.namedItem('destination');
  const errorText = dialog.querySelector('[role=alert]');
  let categories = [], current = null, moving = null, busy = false;
  const label = () => categories.find(category => category.id === current)?.name || '未分類';

  function choices(select, skip) {
    const list = [{id:null, name:'未分類'}, ...categories];
    select.replaceChildren(...list.filter(c => c.id !== skip).map(c => new Option(c.name, c.id ?? '')));
  }
  async function run(action) {
    if (busy) return;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    for (const field of form.elements) field.disabled = true;
    render();
    try { await action(); }
    catch (error) {
      if (dialog.open) errorText.textContent = error.message;
      else message(error.message, true);
    } finally {
      busy = false;
      form.setAttribute('aria-busy', 'false');
      for (const field of form.elements) field.disabled = false;
      render();
    }
  }
  function edit(image = null) {
    moving = image;
    errorText.textContent = '';
    name.value = '';
    name.required = !image;
    name.parentElement.hidden = !!image;
    destination.parentElement.hidden = !image;
    choices(destination, image?.categoryId);
    dialog.querySelector('h2').textContent = image ? '移動' + image.label : '新增圖片分類';
    dialog.querySelector('[type=submit]').textContent = image ? '移動' : '建立';
    dialog.showModal();
    (image ? destination : name).focus();
  }
  let composing = false;
  name.oncompositionstart = () => { composing = true; };
  name.oncompositionend = name.onblur = () => { composing = false; };
  dialog.oncancel = event => { if (busy || composing) event.preventDefault(); };
  form.onsubmit = event => {
    event.preventDefault();
    if (composing) return;
    const requestedName = name.value.trim(), categoryId = destination.value || null;
    run(async () => {
      if (moving) {
        const image = await post('/api/image-library/move', {id:moving.id, categoryId});
        moved(image);
        const to = categories.find(c => c.id === categoryId)?.name || '未分類';
        message('圖片已移到「' + to + '」。');
      } else {
        const category = await post('/api/image-categories', {name:requestedName});
        categories = [...categories, category];
        current = category.id;
        message('已開啟「' + category.name + '」。');
      }
      dialog.close();
    });
  };
  return {
    get id() { return current; },
    get busy() { return busy; },
    get canMove() { return categories.length > 0; },
    label, edit,
    load(catalog) { categories = catalog.categories; current = catalog.categoryId; },
    controls() {
      const bar = el('div', 'library-folders');
      const field = el('label', '', '圖片分類');
      const select = el('select');
      let displayedCategories;
      select.onchange = () => {
        const categoryId = select.value || null;
        const previous = current;
        current = categoryId;
        run(async () => {
          try { await post('/api/image-library/selection', {categoryId}); }
          catch (error) { current = previous; throw error; }
          message('');
        });
      };
      const add = iconButton('plus', '新增圖片分類', 'mini-btn');
      add.onclick = () => edit();
      field.append(select);
      bar.append(field, add);
      return {
        element: bar,
        update(disabled) {
          if (displayedCategories !== categories) {
            choices(select);
            displayedCategories = categories;
          }
          select.value = current ?? '';
          select.disabled = add.disabled = disabled || busy;
        }
      };
    }
  };
}

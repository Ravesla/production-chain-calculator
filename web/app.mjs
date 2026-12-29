import { icon } from './icons.mjs';
import { model, addSlot, removeSlot, removeCard } from './model.mjs';
import { loadLibrary, openPicker } from './library.mjs';
import { initializeCanvas, addCard, redraw, forgetCard, refreshTarget, clearSelection, openCanvas } from './canvas.mjs';
import { initializeSheets } from './sheets.mjs';
import { renderResults } from './results.mjs';
import { calculate } from './calculate.mjs';
import { refreshProduction } from './card.mjs';

let timer;
function toast(text) {
  const node = document.querySelector('#toast');
  node.textContent = text; node.hidden = false;
  clearTimeout(timer); timer = setTimeout(()=>{ node.hidden = true; },4400);
}
function refresh() {
  const result = calculate(model);
  refreshTarget();
  refreshProduction(model, result.details);
  renderResults(model, result);
}
function update() { refresh(); sheets.dirty(); }
function changed(card) { clearSelection(); redraw(card); update(); }
const actions = {
  update, refresh, dirty: () => sheets.dirty(),
  target(card,slot) { clearSelection(); model.target = {card:card.id,slot:slot.id}; update(); },
  addSlot(card,side) {
    openPicker(side === 'inputs' ? '選擇材料圖片' : '選擇產物圖片', id => { addSlot(card,side,id); changed(card); });
  },
  replace(card,side,slot) {
    openPicker('更換材料圖片', id => {
      if (id !== slot.imageId) {
        model.links = model.links.filter(link=>link.input !== slot.id);
        slot.imageId = id;
      }
      changed(card);
    });
  },
  removeSlot(card,side,slot) { removeSlot(card,side,slot.id); changed(card); },
  removeCard(card) {
    if ((card.inputs.length || card.outputs.length) && !confirm('刪除這張配方卡與它的連線？')) return;
    removeCard(card); forgetCard(card); update();
  }
};
for (const part of document.querySelectorAll('[data-icon]')) part.innerHTML = icon(part.dataset.icon);
document.querySelector('#new-card').onclick = addCard;
document.querySelector('#first-card').onclick = addCard;
document.querySelector('#help-button').onclick = () => document.querySelector('#help').showModal();
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => document.getElementById(button.dataset.close).close();
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click',e=>{
  if (e.target !== dialog || dialog.querySelector('form[aria-busy="true"]')) return;
  const b = dialog.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
});
function showSheet(canvas) {
  openCanvas(canvas);
  // 新表的明細長度可能差很多，只重設右欄外層，保留圖庫內部的位置。
  document.querySelector('.inspector').scrollTop = 0;
}
const sheets = initializeSheets(model, showSheet, toast);
initializeCanvas(actions, toast);
refresh();
await loadLibrary();
await sheets.start();

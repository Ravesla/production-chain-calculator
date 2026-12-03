import { formatRate } from './format.mjs';
import { el, icon } from './icons.mjs';
import { rateRow } from './rate-row.mjs';

function block(title, role) {
  const section = el('section','summary-block'); section.dataset.group = role;
  section.append(el('h3','',title)); return section;
}
function rateGroup(title, items) {
  const group = el('div', 'rate-group');
  group.append(el('h5', '', title));
  for (const item of items) {
    const row = rateRow(item.imageId, item.rate);
    if ('supplied' in item) row.title = item.supplied ? '由上游供應' : '末端原料';
    group.append(row);
  }
  return group;
}
export function renderResults(model, result) {
  const panel = document.querySelector('#totals');
  panel.replaceChildren();
  if (result.idle) {
    const hint = el('div','summary-idle');
    hint.append(el('strong','','尚未選擇目標產物'), el('p','','點選配方卡右側的產物圖片，即可查看 1 台最終機器滿速運轉所需的原料。'));
    panel.append(hint); return;
  }
  if (result.error) {
    const alert = el('div','alert'); alert.innerHTML = icon('warning',17);
    alert.append(el('span','',result.error)); panel.append(alert); return;
  }
  const raw = block('末端原料需求', 'raw');
  for (const [imageId, rate] of result.raw) raw.append(rateRow(imageId,rate));
  const output = block('最終配方產量 · ' + (result.details[0].card.name || '未命名配方'), 'products');
  for (const slot of result.products) output.append(rateRow(slot.imageId,slot.rate,slot.id === model.target.slot));
  const details = block('各道配方用量（' + result.details.length + '）', 'recipes');
  for (const { card, runs, inputs, outputs } of result.details) {
    const section = el('section', 'recipe-usage');
    section.dataset.recipe = card.id;
    section.append(
      el('h4', '', card.name || '未命名配方'),
      el('small', '', '每分鐘加工 ' + formatRate(runs) + ' 次'),
      rateGroup('產出速率', outputs),
      rateGroup('原料消耗速率', inputs)
    );
    details.append(section);
  }
  panel.append(output, raw, details);
}

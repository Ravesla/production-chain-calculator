import { formatRate } from './format.mjs';
import { el, icon } from './icons.mjs';
import { images, itemImage } from './library.mjs';

export function appendRateValue(row, rate) {
  row.append(el('b', 'row-rate', formatRate(rate)), el('small', '', '／分'));
}

export function targetMark(selected) {
  const mark = el('span', 'target-mark');
  mark.title = '目標產物';
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', mark.title);
  mark.innerHTML = icon('target', 14);
  mark.hidden = !selected;
  return mark;
}

// 可選取目標的產物列才需要目標標記。
export function rateRow(imageId, rate, target = null) {
  const row = el('div', 'summary-row');
  row.dataset.image = imageId;
  row.append(itemImage(imageId), el('span', 'item-code', images.get(imageId)?.label.slice(3)));
  if (target !== null) row.append(targetMark(target));
  appendRateValue(row, rate);
  return row;
}

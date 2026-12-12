import { el, icon, iconButton } from './icons.mjs';
import { itemImage } from './library.mjs';
import { fullSpeedOutput } from './calculate.mjs';
import { formatRate } from './format.mjs';
import { appendRateValue, targetMark } from './rate-row.mjs';

function numberField(value, label, onChange) {
  const field = el('input','numeric');
  field.type = 'number'; field.step = 'any'; field.min = '0'; field.placeholder = '—';
  field.value = value; field.setAttribute('aria-label', label);
  field.addEventListener('input', () => onChange(field.value));
  return field;
}
function productionLine(label, className) {
  const line = el('div', className);
  line.append(el('span', 'rate-label', label));
  appendRateValue(line, null);
  return line;
}
function productionReadout(outputs) {
  const panel = el('div', 'card-production');
  for (const slot of outputs) {
    const product = el('div', 'product-rates');
    product.dataset.output = slot.id;
    const thumb = el('span', 'rate-thumb');
    const image = itemImage(slot.imageId);
    thumb.title = image.alt;
    thumb.append(image, targetMark(false));
    const lines = el('div', 'output-rates');
    const chain = productionLine('產線', 'chain-line');
    chain.hidden = true;
    lines.append(productionLine('單機', 'capacity-line'), chain);
    product.append(thumb, lines);
    panel.append(product);
  }
  return panel;
}

export function refreshProduction({cards, target}, details = []) {
  const chainOutputs = new Map(details.map(recipe => [recipe.card.id, recipe.outputs]));
  for (const card of cards) {
    if (!card.outputs.length) continue;
    const panel = document.querySelector('.recipe-card[data-id="' + card.id + '"] .card-production');
    const outputs = chainOutputs.get(card.id);
    card.outputs.forEach((slot, index) => {
      const row = panel.querySelector('[data-output="' + slot.id + '"]');
      row.querySelector('.capacity-line .row-rate').textContent = formatRate(fullSpeedOutput(card.seconds, slot.quantity));
      const chain = row.querySelector('.chain-line');
      chain.hidden = !outputs;
      chain.querySelector('.row-rate').textContent = formatRate(outputs?.[index]?.rate);
      row.querySelector('.target-mark').hidden = slot.id !== target?.slot;
    });
  }
}
function drawSlot(card, side, slot, actions, index) {
  const input = side === 'inputs';
  const label = (input ? '材料' : '產物') + ' ' + (index + 1);
  const group = el('div','item-slot ' + (input ? 'input-slot' : 'output-slot'));
  group.dataset.slot = slot.id;
  const photo = el('button','item-photo');
  photo.title = input ? '更換材料圖片' : '設為目標產物';
  photo.setAttribute('aria-label', label + '：' + photo.title);
  photo.append(itemImage(slot.imageId));
  photo.onclick = () => input ? actions.replace(card, side, slot) : actions.target(card, slot);
  const remove = iconButton('close', '移除' + label, 'slot-remove');
  remove.onclick = () => actions.removeSlot(card, side, slot);
  const port = el('button','port');
  Object.assign(port.dataset, { card: card.id, slot: slot.id, side, imageId: slot.imageId });
  port.setAttribute('aria-label', label + '連線端點');
  port.title = label + '連線端點，可以拖曳或依序點兩端';
  const quantity = numberField(slot.quantity, label + '每次加工數量', value => { slot.quantity = value; actions.update(); });
  group.append(photo, quantity, port, remove);
  return group;
}
function drawSide(card, side, actions) {
  const isInput = side === 'inputs', label = isInput ? '材料' : '產物';
  const section = el('div','card-side ' + (isInput ? 'material-side' : 'product-side'));
  const header = el('div','side-label');
  const name = el('span','',label);
  const add = iconButton('plus','新增' + label,'add-slot');
  add.onclick = () => actions.addSlot(card,side);
  header.append(name,add); section.append(header);
  const slots = el('div','slots');
  card[side].forEach((slot,i) => slots.append(drawSlot(card,side,slot,actions,i)));
  if (!card[side].length) {
    const empty = el('button','empty-slot');
    empty.innerHTML = icon('plus',25); empty.title = '選擇' + label + '圖片';
    empty.setAttribute('aria-label', empty.title); empty.onclick = add.onclick;
    slots.append(empty);
  }
  section.append(slots); return section;
}
export function renderCard(card, actions) {
  const node = el('article','recipe-card'); node.dataset.id = card.id;
  node.style.left = card.x + 'px'; node.style.top = card.y + 'px';
  const head = el('div','card-head'); head.title = '拖曳標頭移動配方';
  const name = el('input','card-name'); name.value = card.name; name.maxLength = 60;
  name.type = 'text'; name.lang = 'zh-TW'; name.inputMode = 'text';
  name.setAttribute('aria-label','配方名稱'); name.placeholder = '未命名配方';
  function commitName() {
    if (card.name === name.value) return;
    card.name = name.value;
    actions.update();
  }
  name.oninput = event => { if (!event.isComposing) commitName(); };
  name.addEventListener('compositionend', commitName);
  const trash = iconButton('trash','刪除配方卡','card-delete');
  trash.onclick = () => actions.removeCard(card);
  head.append(name, productionReadout(card.outputs), trash);
  const body = el('div','card-body');
  const time = el('div','card-time');
  time.innerHTML = icon('clock',16) + '<span>加工時間</span>';
  const seconds = numberField(card.seconds,'加工秒數', value => { card.seconds = value; actions.update(); });
  time.append(seconds, el('small','','秒／次'));
  body.append(drawSide(card,'inputs',actions),time,drawSide(card,'outputs',actions));
  node.append(head,body);
  return node;
}

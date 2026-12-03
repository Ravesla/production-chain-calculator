export const model = { cards: [], links: [], target: null };
export const byId = id => model.cards.find(card => card.id === id);

export function newCard(x, y) {
  const card = { id: crypto.randomUUID(), name: '', seconds: '',
    inputs: [], outputs: [], x, y };
  model.cards.push(card);
  return card;
}
export function addSlot(card, side, imageId) {
  const slot = { id: crypto.randomUUID(), imageId, quantity: '1' };
  card[side].push(slot);
  return slot;
}
export function removeSlot(card, side, id) {
  card[side] = card[side].filter(slot => slot.id !== id);
  model.links = model.links.filter(link => link.input !== id && link.output !== id);
  if (model.target?.slot === id) model.target = null;
}
export function removeCard(card) {
  model.cards = model.cards.filter(other => other !== card);
  model.links = model.links.filter(link => link.consumer !== card.id && link.supplier !== card.id);
  if (model.target?.card === card.id) model.target = null;
}
export function connect(first, second) {
  if (first.side === second.side) return '請選擇一個材料端點及一個產物端點。';
  const [a, b] = first.side === 'inputs' ? [first, second] : [second, first];
  if (a.card === b.card) return '同一張配方無法供應自己，這會形成循環。';
  if (a.imageId !== b.imageId) return '兩端物品不同，請使用圖庫裡的同一張圖片。';
  const retained = model.links.filter(link => link.input !== a.slot);
  const seen = new Set();
  const stack = [b.card];
  while (stack.length) {
    const id = stack.pop();
    if (id === a.card) return '這條線會形成循環，請改選其他供應配方。';
    if (seen.has(id)) continue;
    seen.add(id);
    for (const link of retained) if (link.consumer === id) stack.push(link.supplier);
  }
  model.links = [...retained, { consumer: a.card, input: a.slot, supplier: b.card, output: b.slot }];
  return '';
}

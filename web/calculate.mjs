// 連線方向從使用材料的配方指向供應者。只有目標可達的卡片參與運算。
const positive = value => Number.isFinite(Number(value)) && Number(value) > 0;
const fullSpeedRuns = seconds => 60 / Number(seconds);

export function fullSpeedOutput(seconds, quantity) {
  if (!positive(seconds) || !positive(quantity)) return null;
  const rate = fullSpeedRuns(seconds) * Number(quantity);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}
function accumulate(map, key, amount) {
  const sum = (map.get(key) || 0) + amount;
  if (!Number.isFinite(sum)) throw new Error('數值超過可計算範圍，請調整數量或秒數。');
  map.set(key, sum);
}
function checkedRate(rate) {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('速率超過可計算範圍，請調整數量或秒數。');
  return rate;
}
function solve({ cards, links, target }) {
  const index = new Map(cards.map(card => [card.id, card]));
  const root = index.get(target.card);
  if (!root?.outputs.some(slot => slot.id === target.slot)) throw new Error('請重新選擇目標產物。');
  const feeds = new Map(links.map(link => [link.input, link]));
  const graph = new Map();
  const remaining = new Map();
  const stack = [root];
  while (stack.length) {
    const card = stack.pop();
    if (graph.has(card.id)) continue;
    const name = card.name.trim() || '未命名配方';
    if (!positive(card.seconds)) throw new Error('「' + name + '」的加工秒數必須大於 0。');
    if (!card.inputs.length || !card.outputs.length) throw new Error('「' + name + '」請至少加入一格材料與一格產物。');
    for (const [side, slots] of [['材料', card.inputs], ['產物', card.outputs]]) {
      slots.forEach((slot, i) => {
        if (!slot.imageId || !positive(slot.quantity)) {
          throw new Error('「' + name + '」的' + side + '第 ' + (i + 1) + ' 格需要圖片，且數量必須大於 0。');
        }
      });
    }
    const edges = new Map();
    graph.set(card.id, edges);
    for (const input of card.inputs) {
      const link = feeds.get(input.id);
      if (!link) continue;
      const supplier = index.get(link.supplier);
      const output = supplier?.outputs.find(slot => slot.id === link.output);
      if (link.consumer !== card.id || !output || output.imageId !== input.imageId) throw new Error('連線的物品不一致，請重新連線。');
      edges.set(input.id, link);
      remaining.set(supplier.id, (remaining.get(supplier.id) || 0) + 1);
      stack.push(supplier);
    }
  }
  // 等所有下游送來需求才處理上游。同批的不同產物取最大加工次數。
  const queue = [...graph.keys()].filter(id => !remaining.get(id));
  const demands = new Map();
  const raw = new Map();
  const details = [];
  for (let i = 0; i < queue.length; i++) {
    const card = index.get(queue[i]);
    const demand = demands.get(card.id);
    const runs = checkedRate(card === root ? fullSpeedRuns(card.seconds) :
      card.outputs.reduce((max, slot) => Math.max(max, (demand.get(slot.id) || 0) / Number(slot.quantity)), 0));
    const inputs = [];
    for (const slot of card.inputs) {
      const rate = checkedRate(runs * Number(slot.quantity));
      const link = graph.get(card.id).get(slot.id);
      inputs.push({ imageId: slot.imageId, rate, supplied: !!link });
      if (!link) { accumulate(raw, slot.imageId, rate); continue; }
      if (!demands.has(link.supplier)) demands.set(link.supplier, new Map());
      accumulate(demands.get(link.supplier), link.output, rate);
      remaining.set(link.supplier, remaining.get(link.supplier) - 1);
      if (remaining.get(link.supplier) === 0) queue.push(link.supplier);
    }
    const outputs = card.outputs.map(slot => ({
      ...slot,
      rate: checkedRate(runs * Number(slot.quantity))
    }));
    details.push({ card, runs, inputs, outputs });
  }
  if (queue.length !== graph.size) throw new Error('供應鏈包含循環，請移除其中一條連線。');
  return { raw, products: details[0].outputs, details };
}
export function calculate(model) {
  if (!model.target) return { idle: true };
  try { return solve(model); }
  catch (error) { return { error: error.message }; }
}

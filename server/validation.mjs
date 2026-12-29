const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const isId = value => typeof value === 'string' && uuid.test(value);
export const isText = value => typeof value === 'string' && value.length <= 80;
export function requireValid(ok, message = '配方表格式不正確。', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

// 未填秒數或數量的草稿也能儲存。連線、端點及目標必須仍屬於同一張表。
export function validateCanvas(canvas) {
  requireValid(Array.isArray(canvas?.cards) && Array.isArray(canvas.links));
  const ids = new Set(), inputs = new Map(), outputs = new Map(), graph = new Map();
  function register(id) {
    requireValid(isId(id) && !ids.has(id));
    ids.add(id);
  }
  for (const card of canvas.cards) {
    register(card?.id);
    requireValid(isText(card.name) && isText(card.seconds) &&
      Number.isFinite(card.x) && Number.isFinite(card.y));
    graph.set(card.id, { upstream: [], waiting: 0 });
    for (const [side, index] of [['inputs', inputs], ['outputs', outputs]]) {
      requireValid(Array.isArray(card[side]));
      for (const slot of card[side]) {
        register(slot?.id);
        requireValid(isId(slot.imageId) && isText(slot.quantity));
        index.set(slot.id, { card: card.id, image: slot.imageId });
      }
    }
  }
  const target = canvas.target;
  requireValid(target === null || (isId(target?.card) && outputs.get(target.slot)?.card === target.card));
  for (const link of canvas.links) {
    const input = inputs.get(link?.input), output = outputs.get(link?.output);
    requireValid(input && output && input.card === link.consumer &&
      output.card === link.supplier && input.image === output.image, '配方連線不正確。');
    inputs.delete(link.input);
    graph.get(link.consumer).upstream.push(link.supplier);
    graph.get(link.supplier).waiting++;
  }
  const queue = [...graph.values()].filter(node => !node.waiting);
  for (const node of queue) {
    for (const id of node.upstream) {
      const next = graph.get(id);
      if (--next.waiting === 0) queue.push(next);
    }
  }
  requireValid(queue.length === graph.size, '配方連線不能形成循環。');
}

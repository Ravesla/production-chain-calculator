import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, fullSpeedOutput } from '../web/calculate.mjs';

function card(id, seconds, materials, products) {
  const makeSlots = (side, items) => Object.entries(items).map(([imageId, quantity]) => ({
    id: [id, side, imageId].join('-'), imageId, quantity
  }));
  return { id, name: id, seconds, inputs: makeSlots('in', materials), outputs: makeSlots('out', products) };
}
function link(consumer, supplier, item) {
  return { consumer: consumer.id, input: consumer.inputs.find(x => x.imageId === item).id,
    supplier: supplier.id, output: supplier.outputs.find(x => x.imageId === item).id };
}
function chain(cards, links = []) {
  return { cards, links, target: { card: cards[0].id, slot: cards[0].outputs[0].id } };
}

test('單機每分鐘產出可在設定目標前計算，缺值或溢位時留白', () => {
  assert.equal(fullSpeedOutput('8', '0.5'), 3.75);
  for (const [seconds, quantity] of [['', 1], [0, 1], [5, ''], [5, -1], [1e-308, 10]]) {
    assert.equal(fullSpeedOutput(seconds, quantity), null);
  }
});

test('最終機器滿速時，材料與所有同批產物按相同比率計算', () => {
  const root = card('最終', 10, { A: 10, B: 10 }, { C: 5, D: 2 });
  const result = calculate(chain([root]));
  assert.deepEqual(Object.fromEntries(result.raw), { A: 60, B: 60 });
  assert.deepEqual(result.products.map(x => x.rate), [30, 12]);
});

test('只拆解有供應的材料，各分支同一鐵板合併；拔線後齒輪成為末端原料', () => {
  const motor = card('馬達', 10, { 齒輪: 2, 鐵板: 1 }, { 馬達: 1 });
  const gears = card('齒輪', 7, { 鐵板: 3 }, { 齒輪: 4 });
  const model = chain([motor, gears], [link(motor, gears, '齒輪')]);
  assert.deepEqual(Object.fromEntries(calculate(model).raw), { 鐵板: 15 });
  model.links = [];
  assert.deepEqual(Object.fromEntries(calculate(model).raw), { 齒輪: 12, 鐵板: 6 });
});

test('共用上游等深淺分支都到齊後，合計同產物需求、取不同產物所需加工次數的最大值', () => {
  const root = card('最終', 10, { A: 1, C: 1 }, { E: 1 });
  const middle = card('中間', 8, { A: 2, B: 3 }, { C: 2 });
  const source = card('共用上游', 5, { D: 7 }, { A: 4, B: 2 });
  const model = chain([root, middle, source], [link(root, source, 'A'), link(root, middle, 'C'), link(middle, source, 'A')]);
  assert.deepEqual(Object.fromEntries(calculate(model).raw), { D: 21, B: 9 });
  model.links.push(link(middle, source, 'B'));
  const result = calculate(model);
  assert.deepEqual(Object.fromEntries(result.raw), { D: 31.5 });
  const upstream = result.details.find(row => row.card.id === source.id);
  assert.equal(upstream.runs, 4.5);
  assert.deepEqual(upstream.outputs.map(item => [item.imageId, item.rate]), [['A', 18], ['B', 9]]);
  assert.deepEqual(upstream.inputs.map(item => [item.imageId, item.rate]), [['D', 31.5]]);
});

test('允許孤立草稿，阻止可達循環、空白、負數、零與溢位產生部分總量', () => {
  const a = card('甲', 2, { X: 1 }, { Y: 1 });
  const b = card('乙', '', { Y: 1 }, { X: 2 });
  const model = chain([a, b]);
  assert.deepEqual(Object.fromEntries(calculate(model).raw), { X: 30 });
  model.links.push(link(a, b, 'X'));
  assert.match(calculate(model).error, /乙.*秒數/);
  b.seconds = 1;
  model.links.push(link(b, a, 'Y'));
  assert.match(calculate(model).error, /循環/);
  model.links = [];
  for (const value of ['', 0, -1, 'foo', Infinity, 1e308]) {
    a.inputs[0].quantity = value;
    const result = calculate(model);
    assert.ok(result.error);
    assert.equal(result.raw, undefined);
  }
});

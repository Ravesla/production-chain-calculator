import { model, byId, newCard, connect } from './model.mjs';
import { renderCard } from './card.mjs';

const viewport = document.querySelector('#viewport'), world = document.querySelector('#world');
const board = document.querySelector('#cards'), wires = document.querySelector('#wires');
const ns = 'http://www.w3.org/2000/svg';
const visible = document.createElementNS(ns,'svg');
visible.id = 'visible-wires'; visible.setAttribute('aria-hidden','true'); world.append(visible);
const bar = document.querySelector('#link-action'), unlink = document.querySelector('#unlink');
const camera = { x:0, y:0, zoom:1 };
let pending, selected, gesture, pointer, frame, actions, notify;
const portFor = id => board.querySelector('.port[data-slot="' + id + '"]');
const nodeFor = id => board.querySelector('.recipe-card[data-id="' + id + '"]');

function local(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return { x:(clientX-rect.left-camera.x)/camera.zoom, y:(clientY-rect.top-camera.y)/camera.zoom };
}
function centerOf(port) {
  const rect = port.getBoundingClientRect();
  return local(rect.left + rect.width/2, rect.top + rect.height/2);
}
function pathBetween(a,b) {
  const bend = Math.max(30, Math.min(150, Math.abs(b.y-a.y)*.48 + Math.abs(a.x-b.x)*.14));
  return 'M ' + a.x + ' ' + a.y + ' C ' + a.x + ' ' + (a.y+bend) + ', ' + b.x + ' ' + (b.y-bend) + ', ' + b.x + ' ' + b.y;
}
function pathNode(parent,d,cls) {
  const path = document.createElementNS(ns,'path');
  path.setAttribute('d',d); path.setAttribute('class',cls); parent.append(path); return path;
}
function drawLines() {
  frame = null; wires.replaceChildren(); visible.replaceChildren();
  board.querySelectorAll('.port.linked').forEach(port => port.classList.remove('linked'));
  for (const link of model.links) {
    const a = portFor(link.input), b = portFor(link.output);
    if (!a || !b) continue;
    a.classList.add('linked'); b.classList.add('linked');
    const d = pathBetween(centerOf(a),centerOf(b));
    pathNode(visible,d,'wire' + (selected === link.input ? ' active' : ''));
    const hit = pathNode(wires,d,'wire-hit');
    hit.dataset.input = link.input;
  }
  if (pending && pointer) {
    const port = portFor(pending.slot);
    if (!port) return;
    const a = centerOf(port), b = pointer;
    pathNode(visible,pending.side === 'inputs' ? pathBetween(a,b) : pathBetween(b,a),'wire pending');
  }
}
function schedule() { if (frame == null) frame = requestAnimationFrame(drawLines); }
function transform() {
  world.style.transform = 'translate(' + camera.x + 'px,' + camera.y + 'px) scale(' + camera.zoom + ')';
  viewport.style.backgroundSize = (20*camera.zoom) + 'px ' + (20*camera.zoom) + 'px';
  viewport.style.backgroundPosition = camera.x + 'px ' + camera.y + 'px';
  document.querySelector('#zoom').textContent = Math.round(camera.zoom*100) + '%';
  schedule();
}
function zoomTo(factor, x, y) {
  const z = Math.max(.25, Math.min(2, camera.zoom*factor));
  camera.x = x-(x-camera.x)*z/camera.zoom; camera.y = y-(y-camera.y)*z/camera.zoom;
  camera.zoom = z; transform();
}
export function fitAll() {
  if (!model.cards.length) { Object.assign(camera,{x:0,y:0,zoom:1}); transform(); return; }
  const boxes = model.cards.map(c => ({x:c.x,y:c.y,w:nodeFor(c.id).offsetWidth,h:nodeFor(c.id).offsetHeight}));
  const x = Math.min(...boxes.map(b=>b.x)), y = Math.min(...boxes.map(b=>b.y));
  const w = Math.max(...boxes.map(b=>b.x+b.w))-x, h = Math.max(...boxes.map(b=>b.y+b.h))-y;
  const z = Math.min(1,(viewport.clientWidth-40)/w,(viewport.clientHeight-80)/h);
  camera.zoom = Math.max(.025,z);
  camera.x = (viewport.clientWidth-w*camera.zoom)/2-x*camera.zoom;
  camera.y = (viewport.clientHeight-30-h*camera.zoom)/2-y*camera.zoom; transform();
}
function selectEndpoint(port) {
  if (!pending) {
    pending = {...port.dataset}; selected = pending.side === 'inputs' ? pending.slot : null;
    pointer = null; refreshSelection(); return;
  }
  if (pending.slot === port.dataset.slot) { clearSelection(); return; }
  const error = connect(pending,port.dataset);
  clearSelection();
  if (error) notify(error);
  else { actions.update(); refreshCounts(); }
}
function refreshSelection() {
  board.querySelectorAll('.port.armed').forEach(p=>p.classList.remove('armed'));
  if (pending) portFor(pending.slot)?.classList.add('armed');
  bar.hidden = !pending && !selected;
  document.querySelector('#link-hint').textContent = pending ? '請選擇相同物品的另一端' : '已選取供應連線';
  unlink.hidden = !model.links.some(link=>link.input === selected);
  schedule();
}
export function clearSelection() { pending = null; selected = null; pointer = null; refreshSelection(); }
export function refreshCounts() {
  document.querySelector('#card-count').textContent = model.cards.length + ' 張配方';
  document.querySelector('#link-count').textContent = model.links.length + ' 條連線';
  document.querySelector('#empty-canvas').hidden = !!model.cards.length;
}
export function refreshTarget() {
  board.querySelectorAll('.is-target').forEach(n=>n.classList.remove('is-target'));
  if (!model.target) return;
  nodeFor(model.target.card)?.classList.add('is-target');
  portFor(model.target.slot)?.closest('.item-slot').classList.add('is-target');
}
const observer = new ResizeObserver(schedule);
export function redraw(card) {
  const old = nodeFor(card.id);
  const node = renderCard(card,actions);
  if (old) { observer.unobserve(old); old.replaceWith(node); } else board.append(node);
  observer.observe(node); refreshTarget(); refreshCounts(); schedule();
}
export function forgetCard(card) {
  const node = nodeFor(card.id); observer.unobserve(node); node.remove();
  clearSelection(); refreshCounts();
}
export function addCard() {
  const last = model.cards.at(-1);
  const width = viewport.clientWidth, height = viewport.clientHeight;
  const y = last ? last.y + nodeFor(last.id).offsetHeight + 86 : Math.max(30,Math.min(84,height*.12));
  const card = newCard(last?.x ?? 0, y); clearSelection(); redraw(card);
  const node = nodeFor(card.id);
  if (!last) {
    card.x = Math.max(16, (width - node.offsetWidth) / 2);
    node.style.left = card.x + 'px';
  }
  const box = node.getBoundingClientRect(), view = viewport.getBoundingClientRect();
  if (box.left < view.left || box.right > view.right || box.bottom > view.bottom-50 || box.top < view.top) fitAll();
  actions.update();
}
export function openCanvas({ cards, links, target }) {
  gesture = null;
  viewport.classList.remove('panning');
  clearSelection();
  observer.disconnect();
  observer.observe(viewport);
  Object.assign(model, { cards, links, target });
  board.replaceChildren(...cards.map(card => renderCard(card, actions)));
  for (const node of board.children) observer.observe(node);
  refreshCounts();
  actions.refresh();
  fitAll();
}
function onDown(e) {
  if (gesture || e.button !== 0 || e.target.closest('.canvas-controls,.link-action,.empty-add')) return;
  const port = e.target.closest('.port');
  if (port) {
    e.preventDefault();
    const previous = pending?.slot;
    if (!pending) selectEndpoint(port);
    gesture = {type:'wire', slot:port.dataset.slot, previous};
  } else if (e.target.closest('.wire-hit')) {
    clearSelection(); selected = e.target.dataset.input; refreshSelection(); return;
  } else {
    if (e.target.closest('button,input')) return;
    const cardNode = e.target.closest('.recipe-card');
    if (cardNode && !e.target.closest('.card-head')) return;
    clearSelection();
    if (cardNode) {
      const card = byId(cardNode.dataset.id);
      board.append(cardNode);
      gesture = {type:'card',card,node:cardNode,x:card.x,y:card.y};
    } else {
      gesture = {type:'pan',x:camera.x,y:camera.y}; viewport.classList.add('panning');
    }
    e.preventDefault();
  }
  Object.assign(gesture,{id:e.pointerId,startX:e.clientX,startY:e.clientY});
  viewport.setPointerCapture(e.pointerId);
}
function onMove(e) {
  if (pending && (!gesture || gesture.type === 'wire')) { pointer = local(e.clientX,e.clientY); schedule(); }
  if (!gesture || e.pointerId !== gesture.id) return;
  const dx = e.clientX-gesture.startX, dy = e.clientY-gesture.startY;
  if (gesture.type === 'pan') { camera.x = gesture.x+dx; camera.y = gesture.y+dy; transform(); }
  if (gesture.type === 'card') {
    const {card,node} = gesture;
    card.x = gesture.x+dx/camera.zoom; card.y = gesture.y+dy/camera.zoom;
    node.style.left = card.x+'px'; node.style.top = card.y+'px'; schedule();
    actions.dirty();
  }
}
function onUp(e) {
  if (!gesture || gesture.id !== e.pointerId) return;
  if (gesture.type === 'wire') {
    const end = document.elementFromPoint(e.clientX,e.clientY)?.closest('.port');
    if (end && (end.dataset.slot !== gesture.slot || gesture.previous)) selectEndpoint(end);
    else if (!end) clearSelection();
    else { pointer = null; schedule(); }
  }
  gesture = null; viewport.classList.remove('panning');
}
export function initializeCanvas(handlers,toast) {
  actions = handlers; notify = toast; observer.observe(viewport);
  viewport.onpointerdown = onDown; viewport.onpointermove = onMove; viewport.onpointerup = onUp;
  viewport.onpointercancel = () => { gesture = null; viewport.classList.remove('panning'); clearSelection(); };
  viewport.addEventListener('click',e => { const port = e.target.closest('.port'); if (port && e.detail === 0) selectEndpoint(port); });
  viewport.addEventListener('wheel',e => {
    if (e.target.closest('input')) { e.preventDefault(); return; }
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    zoomTo(e.deltaY < 0 ? 1.12 : 1/1.12,e.clientX-r.left,e.clientY-r.top);
  },{passive:false});
  document.querySelector('#zoom-in').onclick = () => zoomTo(1.2,viewport.clientWidth/2,viewport.clientHeight/2);
  document.querySelector('#zoom-out').onclick = () => zoomTo(1/1.2,viewport.clientWidth/2,viewport.clientHeight/2);
  document.querySelector('#fit').onclick = fitAll;
  document.querySelector('#cancel-link').onclick = clearSelection;
  unlink.onclick = () => {
    model.links = model.links.filter(link=>link.input !== selected);
    clearSelection(); refreshCounts(); actions.update();
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && !document.querySelector('dialog[open]')) clearSelection();
  });
  transform();
}

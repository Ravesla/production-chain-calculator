import http from 'node:http';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createImageStore, imageName, maxImageBytes } from './server/image-store.mjs';
import { createSheetStore } from './server/sheet-store.mjs';
import { openDatabase } from './server/database.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(root, 'web');
let db, store, sheets;
const port = Number(process.env.FACTORY_PORT || 8765);
const host = '127.0.0.1';
const address = 'http://' + host + ':' + port + '/';
const autoOpen = process.platform === 'win32' && process.argv.includes('--open');
const mime = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };

function openBrowser() {
  // Windows 的 start 會用預設瀏覽器開啟網址，空字串是視窗標題。
  execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '', address], { windowsHide: true }, error => {
    if (error) {
      console.error('無法自動開啟預設瀏覽器，請手動開啟 ' + address);
      process.exitCode = 1;
    }
  });
}

async function isCanvasRunning() {
  try {
    const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(2500) });
    // 連接埠也可能被其他程式使用，確認首頁符合才開啟。
    return response.ok && await response.text() === await readFile(path.join(web, 'index.html'), 'utf8');
  } catch { return false; }
}

function reply(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store' });
  res.end(body);
}
function json(res, status, value) {
  reply(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
}
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
async function readBody(req, limit, message) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, message);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(req, limit = 4096) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, '請使用 JSON 格式。');
  const bytes = await readBody(req, limit, '資料超過可接受的大小。');
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { fail(400, '無法讀取 JSON 資料。'); }
}
const server = http.createServer(async (req, res) => {
  try {
    const authority = req.headers.host;
    if (![host + ':' + port, 'localhost:' + port].includes(authority)) fail(403, '請使用本機網址。');
    const url = new URL(req.url, 'http://' + authority);
    const route = url.pathname;
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== 'http://' + authority) {
      fail(403, '請從本機畫布儲存。');
    }
    if (route === '/api/sheets' && req.method === 'GET') return json(res, 200, await sheets.list());
    if (route.startsWith('/api/sheets/') && req.method === 'GET') {
      return json(res, 200, await sheets.get(route.slice('/api/sheets/'.length)));
    }
    if (route === '/api/sheets' && req.method === 'POST') {
      return json(res, 200, await sheets.update(await readJson(req, 8 * 1024 * 1024)));
    }
    if (route === '/api/image-library' && req.method === 'GET') return json(res, 200, store.catalog());
    if (route === '/api/image-categories' && req.method === 'POST') {
      return json(res, 201, store.createCategory((await readJson(req))?.name));
    }
    if (route === '/api/image-library/selection' && req.method === 'POST') {
      return json(res, 200, store.select((await readJson(req))?.categoryId));
    }
    if (route === '/api/image-library/move' && req.method === 'POST') {
      const body = await readJson(req);
      return json(res, 200, store.move(body?.id, body?.categoryId));
    }
    if (route === '/api/images' && req.method === 'GET') return json(res, 200, await store.list());
    if (route === '/api/images' && req.method === 'POST') {
      if (req.headers['content-type'] !== 'image/png') fail(415, '請貼上圖片後再儲存。');
      const bytes = await readBody(req, maxImageBytes, '圖片超過 24 MB，請縮小擷取範圍。');
      return json(res, 201, store.save(bytes, url.searchParams.get('category')));
    }
    if (req.method !== 'GET') fail(405, '不支援這個操作。');
    if (route.startsWith('/images/') && imageName.test(route.slice(8))) {
      return reply(res, 200, 'image/png', await store.read(route.slice(8)));
    }
    const name = route === '/' ? 'index.html' : route.slice(1);
    if (!/^(?:[a-z\d-]+\/)*[a-z\d-]+\.(?:html|css|mjs|svg)$/.test(name)) fail(404, '找不到頁面。');
    const content = await readFile(path.join(web, name));
    reply(res, 200, mime[path.extname(name)] + '; charset=utf-8', content);
  } catch (error) {
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error(error.message);
    json(res, status, { error: error.status ? error.message : status === 404 ? '找不到檔案。' :
      '無法讀寫檔案，請檢查「資料」的資料夾權限與磁碟空間。' });
  }
});
try {
  server.on('error', async error => {
    if (error.code === 'EADDRINUSE' && autoOpen && await isCanvasRunning()) {
      console.log('畫布已啟動，正在開啟 ' + address);
      openBrowser();
      return;
    }
    console.error(error.code === 'EADDRINUSE' ? '連接埠 ' + port + ' 已被使用，請確認是否已啟動畫布。' : error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    try {
      db = openDatabase(root);
      sheets = createSheetStore(db);
      store = createImageStore(root, db);
      store.initialize();
    } catch (error) {
      console.error('無法開啟本機資料。', error.message);
      server.close();
      process.exitCode = 1;
      return;
    }
    console.log('圖形化計算工具\n' + address + '\n圖片庫：' + store.folder + '\n按 Ctrl+C 關閉服務。');
    if (autoOpen) openBrowser();
  });
  server.on('close', () => db?.close());
} catch (error) {
  console.error('無法建立圖片庫，請確認專案資料夾可寫入。', error.message);
  process.exitCode = 1;
}

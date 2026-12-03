import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createImageStore, imageName, maxImageBytes } from './server/image-store.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(root, 'web');
const store = createImageStore(root);
const port = Number(process.env.FACTORY_PORT || 8765);
const host = '127.0.0.1';
const mime = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };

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
async function readPng(req) {
  const chunks = [];
  let size = 0;
  if (req.headers['content-type'] !== 'image/png') fail(415, '請貼上圖片後再儲存。');
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxImageBytes) fail(413, '圖片超過 24 MB，請縮小擷取範圍。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const server = http.createServer(async (req, res) => {
  try {
    const authority = req.headers.host;
    if (![host + ':' + port, 'localhost:' + port].includes(authority)) fail(403, '請使用本機網址。');
    const url = new URL(req.url, 'http://' + authority);
    const route = url.pathname;
    if (route === '/api/images' && req.method === 'GET') return json(res, 200, await store.list());
    if (route === '/api/images' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== 'http://' + authority) fail(403, '請從本機畫布儲存圖片。');
      return json(res, 201, await store.save(await readPng(req)));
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
      '無法讀寫檔案，請檢查「資料／圖片庫」的資料夾權限與磁碟空間。' });
  }
});
try {
  await store.initialize();
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '連接埠已被使用，請查看是否已啟動畫布。' : error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => console.log('圖形化計算工具\nhttp://' + host + ':' + port + '/\n圖片庫：' + store.folder + '\n按 Ctrl+C 關閉服務。'));
} catch (error) {
  console.error('無法建立圖片庫，請確認專案資料夾可寫入。', error.message);
  process.exitCode = 1;
}

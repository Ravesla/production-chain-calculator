import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const imageName = /^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.png$/;
export const maxImageBytes = 24 * 1024 * 1024;

function describe(filename) {
  const id = filename.slice(0, -4);
  return { id, url: '/images/' + filename, label: '物品 ' + id.slice(0, 6).toUpperCase() };
}

export function createImageStore(projectRoot) {
  const folder = path.join(projectRoot, '資料', '圖片庫');
  return {
    folder,
    initialize: () => mkdir(folder, { recursive: true }),
    async list() {
      const names = await readdir(folder, { withFileTypes: true });
      return names.filter(entry => entry.isFile() && imageName.test(entry.name))
        .map(entry => entry.name).sort().map(describe);
    },
    read(filename) {
      if (!imageName.test(filename)) throw new Error('圖片識別碼錯誤');
      return readFile(path.join(folder, filename));
    },
    async save(bytes) {
      if (bytes.length < 45 || !bytes.subarray(0, 8).equals(pngSignature)
          || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR'
          || !bytes.readUInt32BE(16) || !bytes.readUInt32BE(20)
          || bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND') {
        throw Object.assign(new Error('圖片格式不完整，請重新擷取並貼上。'), { status: 400 });
      }
      const filename = randomUUID() + '.png';
      const pending = path.join(folder, filename + '.part');
      try {
        await writeFile(pending, bytes, { flag: 'wx', flush: true });
        await rename(pending, path.join(folder, filename));
      } finally {
        await rm(pending, { force: true }).catch(() => {});
      }
      return describe(filename);
    }
  };
}

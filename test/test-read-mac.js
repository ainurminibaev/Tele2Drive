'use strict';
// Reading a big file back through the real macOS mount must not download it many times over.
// macOS asks the NFS server for blocks out of order; when rclone answers each jump with a new
// request, most of what comes from Telegram is thrown away. No Telegram here: the chunks are
// fake and slow, everything else (readRange, WebDAV, rclone, NFS, cp) is real.
if (process.platform !== 'darwin') { console.log('skipped: macOS only'); process.exit(0); }
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { IndexStore } = require('../src/index-store');
const { DriveServer } = require('../src/webdav');
const { TelegramStorage } = require('../src/telegram');
const { Mounter } = require('../src/mount-mac');

const MB = 1048576;
const SIZE = Number(process.env.T2D_READ_MB || 48) * MB + 12345;
const DELAY = 120;                       // ms per 1 MiB chunk
const LIMIT = Number(process.env.T2D_READ_LIMIT || 1.6); // downloaded / file size
const cp = (a, b, ms) => new Promise((r) => execFile('cp', ['-X', a, b], { timeout: ms }, (e) => r(!e)));

(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tdread-'));
  const data = crypto.randomBytes(SIZE);
  let fetched = 0;
  const storage = Object.create(TelegramStorage.prototype);
  storage.previas = null; storage._regioes = new Map(); storage.preaquecer = () => {};
  storage._getChunk = async (part, offset) => {
    await new Promise((r) => setTimeout(r, DELAY));
    const b = data.subarray(offset, offset + MB); fetched += b.length; return b;
  };
  const index = new IndexStore(path.join(base, 'indice.json'));
  index.putFile('/big.bin', { size: SIZE, parts: [{ msgId: 1, size: SIZE }] });
  const token = 'tok' + Date.now();
  const server = new DriveServer({ index, storage, tmpDir: path.join(base, 'temp'), token, log: () => {} });
  const port = await server.listen(0);
  const mounter = new Mounter({ rclonePath: path.join(__dirname, '..', 'vendor', 'rclone'), cacheDir: path.join(base, 'cache'), log: () => {} });
  if (process.env.T2D_READ_FLAGS) mounter.extraArgs = process.env.T2D_READ_FLAGS.split(' ');
  const mnt = path.join(base, 'mnt');
  let ok = false;
  try {
    await mounter.mount({ mountPoint: mnt, port, token, label: 'tdread' });
    const t = Date.now();
    const done = await cp(path.join(mnt, 'big.bin'), path.join(base, 'back.bin'), 60000);
    const s = (Date.now() - t) / 1000, ratio = fetched / SIZE;
    const same = done && fs.readFileSync(path.join(base, 'back.bin')).equals(data);
    console.log(`read ${done ? 'done' : 'NOT finished'} in ${s.toFixed(1)} s, ${(SIZE / MB / s).toFixed(1)} MB/s, downloaded ${ratio.toFixed(2)}x the file, same=${same}`);
    ok = same && ratio <= LIMIT;
  } finally {
    await mounter.unmount();
    await server.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
  console.log(ok ? 'OK' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED:', e); process.exit(1); });

'use strict';
// Channels the user already had never become folders, and an old link to one is undone
// without touching Telegram. Groups upgraded to supergroups are read from the beginning.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { IndexStore, keyOf } = require('../src/index-store');
const { Pastas } = require('../src/pastas');
const { importarConversas } = require('../src/sync');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tdalheio-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

(async () => {
  const mexidos = [];
  const tg = {
    canais: [{ id: '1', hash: 'h', title: 'Family' }, { id: '2', hash: 'h', title: 'Drive folder' }, { id: '3', hash: 'h', title: 'Unknown' }],
    meusCanais: async () => tg.canais,
    canalDoDrive: async (r) => ({ 1: false, 2: true, 3: null })[r.id],
    canalExiste: async () => true,
    criarCanal: async () => ({ type: 'channel', id: '9', hash: 'h' }),
    renomearCanal: async () => mexidos.push('rename'),
    deleteMessages: async () => mexidos.push('delete'),
  };
  const index = new IndexStore(path.join(tmp, 'i.json'));
  const pa = new Pastas({ index, tg, log: () => {} });
  pa._agendar = () => {};

  await pa.detectar();
  assert.ok(!index.get('/Family'), 'a channel the user already had must not become a folder');
  assert.ok(index.get('/Drive folder'), 'a channel made by the drive does become a folder');
  assert.ok(!index.get('/Unknown'), 'no answer from Telegram: do nothing');

  // linked by an older version
  index.mkdirp('/Family', true);
  index.putFile('/Family/a.jpg', { size: 1, parts: [{ msgId: 5, size: 1, chat: { type: 'channel', id: '1' }, dono: true }] });
  pa.mapa()[keyOf('/Family')] = { path: '/Family', title: 'Family', ref: { type: 'channel', id: '1', hash: 'h' }, lastId: 5, at: 1 };
  await pa.detectar();
  await pa.detectar();
  assert.ok(!index.get('/Family') && !index.get('/Family/a.jpg'), 'the old link is gone from the drive');
  assert.ok(!pa.lista().some((x) => x.title === 'Family'), 'and it is not offered as a removed folder');
  assert.deepStrictEqual(mexidos, [], 'nothing was renamed or deleted on Telegram');

  // a new folder with the same name gets its own channel, not the user's
  index.mkdirp('/Family', true);
  const e = await pa._criar('/Family');
  assert.strictEqual(e.ref.id, '9');

  // supergroup with an older chat behind it
  const msgs = { g77: [3, 2], c50: [2, 1] };
  const lidos = [];
  const tg2 = {
    chatAntigo: async () => ({ type: 'chat', id: '77' }),
    async *varrerMidia(ref, min, { curtos } = {}) {
      if (curtos) { if (ref.type === 'chat' && min < 1) yield { msg: { id: 1, date: 1000 }, info: { name: 'round.mp4', size: 9, mime: 'video/mp4' } }; return; }
      const k = (ref.type === 'chat' ? 'g' : 'c') + ref.id; lidos.push(k + '>' + min);
      for (const id of msgs[k]) if (id > min) yield { msg: { id, date: 1000 }, info: { name: `${k}_${id}.jpg`, size: 10, mime: 'image/jpeg' } };
    },
  };
  const c = { title: 'Archive', kind: 'grupo', ref: { type: 'channel', id: '50', hash: 'h' }, lastId: 1 };
  assert.strictEqual(await importarConversas(tg2, index, [c]), 3, 'one new message plus two from the older chat');
  assert.ok(index.get('/Telegram/Archive/Photos/g77_2.jpg') && !index.get('/Telegram/Archive/Photos/g77_2.jpg').parts[0].dono);
  assert.strictEqual(await importarConversas(tg2, index, [c]), 0, 'a second run adds nothing');
  assert.deepStrictEqual(lidos, ['g77>0', 'c50>1', 'g77>3', 'c50>2']);
  assert.ok(!index.get('/Telegram/Archive/Videos/round.mp4'), 'voice notes and round videos stay out by default');
  assert.strictEqual(await importarConversas(tg2, index, [c], { curtos: true }), 1, 'turned on later: past ones come too');
  assert.ok(index.get('/Telegram/Archive/Videos/round.mp4'));
  assert.strictEqual(await importarConversas(tg2, index, [c], { curtos: true }), 0);
  console.log('OK');
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e); process.exit(1); });

'use strict';
// Zip sans compression (les vidéos le sont déjà), envoyé au fil de l'eau : un seul fichier en mémoire à la fois.
const fs = require('fs'), path = require('path');
const TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

async function sendZip(res, name, files) {
  const list = files.map((f) => ({ f, n: Buffer.from(path.basename(f)), size: fs.statSync(f).size }));
  const total = list.reduce((s, x) => s + 30 + 46 + 2 * x.n.length + x.size, 22);
  if (total > 0xFFFFFFF0) throw new Error('Sélection trop lourde : prends moins de clips');
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': total, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
  const put = (b) => new Promise((ok, ko) => { if (res.destroyed) return ko(new Error('annulé')); res.write(b, (e) => (e ? ko(e) : ok())); });
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const dir = []; let at = 0;
  for (const x of list) {
    const data = await fs.promises.readFile(x.f); if (data.length !== x.size) throw new Error('fichier modifié pendant l’envoi');
    const h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(x.size, 14); h.writeUInt32LE(x.size, 18); h.writeUInt16LE(x.n.length, 22);
    await put(Buffer.concat([Buffer.from('PK\x03\x04'), h, x.n])); await put(data);
    const c = Buffer.alloc(14); c.writeUInt32LE(at, 10);
    dir.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), h, c, x.n); at += 30 + x.n.length + x.size;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(18); e.writeUInt16LE(list.length, 4); e.writeUInt16LE(list.length, 6); e.writeUInt32LE(cd.length, 8); e.writeUInt32LE(at, 12);
  await put(Buffer.concat([cd, Buffer.from('PK\x05\x06'), e])); res.end();
}
module.exports = { sendZip, crc32 };

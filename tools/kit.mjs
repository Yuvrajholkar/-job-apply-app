// Private writer kit for the daily run: candidate background, writing style, example letters and the Q&A library,
// encrypted with the same PACK_KEY. Not served by the app (lives outside docs/).
//   Read:  PACK_KEY=... node tools/kit.mjs open > /tmp/kit.json      (keep it outside the repo, never commit)
//   Write: PACK_KEY=... node tools/kit.mjs seal /path/kit.json
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const key = Buffer.from(process.env.PACK_KEY || '', 'base64url');
if (key.length !== 32) { console.error('PACK_KEY must be 32 bytes, base64url'); process.exit(1); }
const file = join(dirname(fileURLToPath(import.meta.url)), 'kit.enc.json');
if (process.argv[2] === 'seal') {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(readFileSync(process.argv[3])), c.final(), c.getAuthTag()]);
  writeFileSync(file, JSON.stringify({ v: 1, iv: iv.toString('base64url'), ct: ct.toString('base64url') })); console.error('kit sealed');
} else {
  const o = JSON.parse(readFileSync(file, 'utf8')); const ct = Buffer.from(o.ct, 'base64url');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(o.iv, 'base64url')); d.setAuthTag(ct.subarray(-16));
  process.stdout.write(Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]));
}

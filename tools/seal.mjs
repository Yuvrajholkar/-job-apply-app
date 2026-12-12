// Encrypts private apply packs so they can live in this public repo.
// Usage: PACK_KEY=<base64url 32 bytes> node tools/seal.mjs /path/outside/repo/packs.json
// Input JSON: { "library": [{q,a}], "packs": { "<job id>": { "letter": "...", "answers": [{q,a}] } } }
// Writes docs/packs/<job id>.json and docs/packs/library.json as {v,iv,ct} (AES-256-GCM, WebCrypto layout).
// Only the phone (key from the private setup link) can read them. Never commit the input file or the key.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes, createCipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const b64u = b => Buffer.from(b).toString('base64url');
const key = Buffer.from(process.env.PACK_KEY || '', 'base64url');
if (key.length !== 32) { console.error('PACK_KEY must be 32 bytes, base64url'); process.exit(1); }
const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'packs');
mkdirSync(out, { recursive: true });
const seal = obj => {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  return JSON.stringify({ v: 1, iv: b64u(iv), ct: b64u(ct) });
};
let n = 0;
if (Array.isArray(src.library)) { writeFileSync(join(out, 'library.json'), seal({ library: src.library })); n++; }
for (const [id, p] of Object.entries(src.packs || {})) {
  if (!/^[a-z0-9-]+$/.test(id)) { console.error('bad id', id); process.exit(1); }
  writeFileSync(join(out, id + '.json'), seal(p)); n++;
}
console.log('sealed', n, 'files');

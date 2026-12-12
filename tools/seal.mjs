// Encrypts private apply packs so they can live in this public repo.
// Uses the phone's PUBLIC key (tools/pack-public-key.txt): anyone can seal, only the phone can open.
// Usage: node tools/seal.mjs /path/outside/repo/packs.json
// Input JSON: { "library"?: [{q,a}], "packs": { "<job id>": { "letter": "...", "answers": [{q,a}] } } }
// Writes docs/packs/<job id>.json (and docs/packs/library.json if library is given).
// Format v2: ECDH P-256 with a fresh key per file, AES-256-GCM key = SHA-256(shared secret).
// Never commit the input file: it holds personal text.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes, createCipheriv, createECDH, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const pub = Buffer.from(readFileSync(join(here, 'pack-public-key.txt'), 'utf8').trim(), 'base64url');
const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = join(here, '..', 'docs', 'packs');
mkdirSync(out, { recursive: true });
const seal = obj => {
  const e = createECDH('prime256v1'); const epk = e.generateKeys();
  const key = createHash('sha256').update(e.computeSecret(pub)).digest();
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  return JSON.stringify({ v: 2, epk: epk.toString('base64url'), iv: iv.toString('base64url'), ct: ct.toString('base64url') });
};
let n = 0;
if (Array.isArray(src.library)) { writeFileSync(join(out, 'library.json'), seal({ library: src.library })); n++; }
for (const [id, p] of Object.entries(src.packs || {})) {
  if (!/^[a-z0-9-]+$/.test(id)) { console.error('bad id', id); process.exit(1); }
  if (!p.letter || !Array.isArray(p.answers)) { console.error('pack needs letter and answers', id); process.exit(1); }
  writeFileSync(join(out, id + '.json'), seal(p)); n++;
}
console.log('sealed', n, 'files');

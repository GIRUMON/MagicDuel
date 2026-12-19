import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('assets/manifest.json', root), 'utf8'));
assert.ok(manifest.assets.length >= 10);
for (const asset of manifest.assets) {
  const path = new URL(asset.local_path, root); await access(path);
  const data = await readFile(path); assert.equal(data.length, asset.bytes); assert.equal(createHash('sha256').update(data).digest('hex'), asset.sha256);
  await access(new URL(asset.license_file, new URL('assets/', root)));
  if (asset.local_path.endsWith('.png')) assert.equal(data.subarray(1, 4).toString(), 'PNG');
  if (asset.local_path.endsWith('.ogg')) assert.equal(data.subarray(0, 4).toString(), 'OggS');
  if (asset.local_path.endsWith('.wav')) assert.equal(data.subarray(0, 4).toString(), 'RIFF');
  if (asset.local_path.endsWith('.webm')) assert.equal(data.subarray(0, 4).toString('hex'), '1a45dfa3');
  assert.ok(asset.purpose || asset.modification);
}
console.log(JSON.stringify({ ok: true, assets: manifest.assets.length, bytes: manifest.assets.reduce((n, a) => n + a.bytes, 0), offline: true }));

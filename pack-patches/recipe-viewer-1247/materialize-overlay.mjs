// Build the two-file overlay from exact accepted source bytes, not a copied/rewritten pack.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const spec = JSON.parse(readFileSync(join(here, 'candidate.json'), 'utf8'));
const sha = (x) => createHash('sha256').update(x).digest('hex');
export const transform = (source, name) => {
  const pair = spec.overlayFiles[name];
  if (!pair || sha(source) !== pair.before) throw new Error(`unexpected source SHA: ${name}`);
  const before = 'itemReg.forEach(item => {\n        var key = String(itemReg.getKey(item))';
  const after = 'itemReg.keySet().forEach(id => {\n        var key = String(id)';
  const text = source.toString('utf8');
  if (text.split(before).length !== 2) throw new Error(`expected a single exact replacement in ${name}`);
  const result = Buffer.from(text.replace(before, after), 'utf8');
  if (sha(result) !== pair.after) throw new Error(`unexpected patched SHA: ${name}`);
  return result;
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, destination] = process.argv.slice(2);
  if (!base || !destination || existsSync(destination))
    throw new Error('usage: node materialize-overlay.mjs exact-6dff-game new-absent-output-dir');
  // Validate both exact files before creating any output.
  const files = Object.keys(spec.overlayFiles).map((name) => [name, transform(readFileSync(join(base, name)), name)]);
  mkdirSync(destination, { recursive: false });
  for (const [name, bytes] of files) {
    const path = join(destination, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes, { flag: 'wx' });
    console.log(`${sha(bytes)}  ${name}`);
  }
}

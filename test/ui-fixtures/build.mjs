import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const src = fileURLToPath(new URL('../../src', import.meta.url));
if (process.argv.length !== 3 || !path.isAbsolute(process.argv[2]))
  throw Error('Укажите один новый абсолютный каталог.');
const outDir = process.argv[2];
await mkdir(outDir, { mode: 0o700 });
const routes = [
  { id: 'freellmapi-mobile', path: '/dev/freellmapi', page: 'dev/freellmapi/index.html', width: 390, height: 844 },
  {
    id: 'freellmapi-mobile-loading',
    path: '/dev/freellmapi/loading',
    page: 'dev/freellmapi/loading/index.html',
    width: 390,
    height: 844,
  },
  { id: 'worker-dashboard', path: '/dev', page: 'dev/index.html', width: 1440, height: 900 },
];
const replacements = new Map([
  [
    'useWorkerSnapshot.ts',
    `import { snapshot } from ${JSON.stringify(path.join(root, 'fixture-data.ts'))};
    const loading = location.pathname === '/dev/freellmapi/loading';
    export const useWorkerSnapshot = () => ({snapshot:loading ? null : snapshot,loaded:!loading,error:null});
    export const controlWorker = async () => { throw new Error('Фикстура не изменяет данные'); };
    export const workerStale = () => false;`,
  ],
  ['useFreellmapiAdminConfig.ts', 'export const useFreellmapiAdminConfig = () => null;'],
  [
    'api.ts',
    `const denied = () => Promise.reject(new Error('Фикстура не изменяет данные'));
    export const currentUserRole = async () => null;
    export const devApi = {workerPause:denied,workerResume:denied,workerMaintenance:denied,workerOpencodeUpdate:denied};`,
  ],
]);
const fixtureOnly = {
  name: 'trusted-offline-ui-fixture',
  enforce: 'pre',
  async resolveId(id, importer) {
    if (!importer || id.startsWith('\0')) return null;
    const resolved = await this.resolve(id, importer, { skipSelf: true });
    if (!resolved) return null;
    if (/(?:node_modules\/firebase|node_modules\/@firebase|\/src\/shared\/api\/)/.test(resolved.id))
      throw Error('Фикстура не может импортировать live API или Firebase.');
    for (const [file] of replacements)
      if (resolved.id === path.join(src, 'pages/dev/model', file)) return '\0ocw-fixture:' + file;
    return null;
  },
  load(id) {
    return id.startsWith('\0ocw-fixture:') ? replacements.get(id.slice('\0ocw-fixture:'.length)) : null;
  },
};
await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  root,
  plugins: [fixtureOnly, react()],
  resolve: { alias: { '@': src } },
  css: { modules: { localsConvention: 'camelCaseOnly' } },
  build: { outDir, emptyOutDir: false, assetsInlineLimit: 0, sourcemap: false },
});
const html = await readFile(path.join(outDir, 'index.html'));
for (const { page } of routes) {
  await mkdir(path.dirname(path.join(outDir, page)), { recursive: true });
  await writeFile(path.join(outDir, page), html);
}
await rm(path.join(outDir, 'index.html'));
const files = [];
async function walk(dir = '') {
  for (const entry of await readdir(path.join(outDir, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) await walk(rel);
    else {
      if (!entry.isFile() || !/^(?:assets\/[A-Za-z0-9._-]+|dev\/(?:freellmapi\/(?:loading\/)?)?index\.html)$/.test(rel))
        throw Error('Неожиданный файл в сборке.');
      const bytes = await readFile(path.join(outDir, rel));
      files.push({ path: rel, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  }
}
await walk();
files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
await writeFile(
  path.join(outDir, 'fixture-manifest.json'),
  JSON.stringify({ schema: 1, routes, files }, null, 2) + '\n',
);

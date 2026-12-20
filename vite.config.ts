import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

// В рабочем дереве своего node_modules нет: пакеты (и шрифты) лежат в основной папке, находим её как Node
const nodeModules = dirname(dirname(createRequire(import.meta.url).resolve('vite/package.json')));

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const acceptance = mode === 'acceptance';
  if (acceptance && command !== 'serve') throw new Error('Режим приёмки не предназначен для публикации');
  return {
    envDir: acceptance ? false : undefined,
    plugins: [react()],
    resolve: {
      // '@/…' = src/…; тот же алиас в tsconfig.app.json (paths)
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // @tfc/core — внешний пакет (архив релиза tfc-core, dev #895): разрешается через node_modules
        // Как exports пакета; без псевдонима файл брался бы через node_modules, то есть из основной папки
        '@tfc/pack-server': fileURLToPath(new URL('./server/pack-server/lib', import.meta.url)),
      },
    },
    server: {
      ...(acceptance
        ? {
            host: '127.0.0.1',
            port: 5176,
            strictPort: true,
            headers: {
              'Content-Security-Policy':
                "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' http://127.0.0.1:19099 http://127.0.0.1:18080 ws://127.0.0.1:5176; frame-src 'none'; object-src 'none'; form-action 'self'; base-uri 'self'",
            },
          }
        : {}),
      // Явный allow заменяет значение по умолчанию, поэтому корень проекта перечисляем сами
      fs: { allow: [searchForWorkspaceRoot(process.cwd()), nodeModules] },
    },
    css: {
      // В .module.css классы в kebab-case, в коде — styles.taskRow (скил css-modules)
      modules: { localsConvention: 'camelCaseOnly' },
    },
    build: {
      // Firebase SDK сам по себе ~800KB; дробить его дальше смысла мало
      chunkSizeWarningLimit: 1400,
    },
  };
});

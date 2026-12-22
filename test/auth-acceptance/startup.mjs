import assert from 'node:assert/strict';

export function commandTimeout(method) {
  return method === 'Browser.getVersion' ? 45_000 : 12_000;
}

// Событие может прийти до ответа Page.navigate, в том числе от предыдущей страницы.
export function documentReady() {
  const loaded = new Set();
  return {
    observe({ method, params }) {
      if (method === 'Page.lifecycleEvent' && params.name === 'DOMContentLoaded') loaded.add(params.loaderId);
    },
    async navigate(call, url) {
      await call('Page.enable');
      await call('Page.setLifecycleEventsEnabled', { enabled: true });
      const { loaderId, errorText } = await call('Page.navigate', { url });
      assert.ok(!errorText && loaderId, errorText || 'Переход не создал новый документ');
      try {
        for (let i = 0; i < 300; i++) {
          if (loaded.has(loaderId)) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw new Error('Документ не готов за 30 с: ' + url);
      } finally {
        await call('Page.setLifecycleEventsEnabled', { enabled: false });
      }
    },
  };
}

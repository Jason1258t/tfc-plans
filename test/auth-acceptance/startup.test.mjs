import { afterEach, expect, test, vi } from 'vitest';
import { commandTimeout, documentReady } from './startup.mjs';

afterEach(() => vi.useRealTimers());

test('увеличенный срок действует только при запуске', () => {
  expect(commandTimeout('Browser.getVersion')).toBe(45000);
  expect(commandTimeout('Runtime.evaluate')).toBe(12000);
});

const loaded = (loaderId) => ({ method: 'Page.lifecycleEvent', params: { name: 'DOMContentLoaded', loaderId } });
const call = async () => ({ loaderId: 'new' });

test('готовность нового документа учитывается до ответа навигации', async () => {
  const page = documentReady();
  page.observe(loaded('new'));
  await page.navigate(call, 'site');
});

test('предыдущий документ не открывает проверку до нового события', async () => {
  vi.useFakeTimers();
  const page = documentReady();
  page.observe(loaded('blank'));
  const ready = vi.fn();
  const wait = page.navigate(call, 'site').then(ready);
  await vi.advanceTimersByTimeAsync(500);
  expect(ready).not.toHaveBeenCalled();
  page.observe(loaded('new'));
  await vi.advanceTimersByTimeAsync(100);
  await wait;
  expect(ready).toHaveBeenCalledOnce();
});

test('отсутствие события и ошибка перехода завершают проверку ошибкой', async () => {
  vi.useFakeTimers();
  const page = documentReady();
  await expect(page.navigate(async () => ({ errorText: 'blocked' }), 'site')).rejects.toThrow('blocked');
  const wait = expect(page.navigate(call, 'site')).rejects.toThrow('Документ не готов');
  await vi.advanceTimersByTimeAsync(30000);
  await wait;
});

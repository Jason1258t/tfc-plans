import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('single published file-access client', () => {
  it.each([
    ['production', 'local'],
    ['development', 'local'],
    ['file-cloud-canary', ''],
  ])('does not reintroduce a legacy client in %s with stale flag %s', async (mode, oldFlag) => {
    vi.stubEnv('MODE', mode);
    vi.stubEnv('VITE_FILE_CLOUD_CLIENT', oldFlag);
    const selected = await import('../../src/entities/file/fileStorage/implementation');
    const release = await import('tfc-file-cloud/fileAccess');
    expect(selected.createFileAccess).toBe(release.createFileAccess);
    expect(selected.sha256Hex).toBe(release.sha256Hex);
  });
});

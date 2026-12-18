import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('released file-access leaf staging selector', () => {
  it.each([
    ['production', 'registry'],
    ['development', 'registry'],
    ['file-cloud-canary', ''],
  ])('stays on local transport helper in mode %s with flag %s', async (mode, flag) => {
    vi.stubEnv('MODE', mode);
    vi.stubEnv('VITE_FILE_CLOUD_CLIENT', flag);
    const selected = await import('../../src/entities/file/fileStorage/implementation');
    const local = await import('@tfc/core/fileAccess');
    expect(selected.createFileAccess).toBe(local.createFileAccess);
    expect(selected.sha256Hex).toBe(local.sha256Hex);
  });

  it('uses the pinned released leaf only when the staging mode and flag agree', async () => {
    vi.stubEnv('MODE', 'file-cloud-canary');
    vi.stubEnv('VITE_FILE_CLOUD_CLIENT', 'registry');
    const selected = await import('../../src/entities/file/fileStorage/implementation');
    const release = await import('tfc-file-cloud/fileAccess');
    expect(selected.createFileAccess).toBe(release.createFileAccess);
    expect(selected.sha256Hex).toBe(release.sha256Hex);
  });
});

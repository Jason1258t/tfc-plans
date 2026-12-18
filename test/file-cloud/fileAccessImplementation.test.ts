import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('released file-access leaf build selector', () => {
  it.each([
    ['production', true, undefined, 'registry'],
    ['production', true, 'registry', 'registry'],
    ['production', true, 'local', 'local'],
    ['production', false, undefined, 'local'],
    ['development', false, 'registry', 'local'],
    ['test', true, 'registry', 'local'],
    ['file-cloud-canary', true, undefined, 'local'],
    ['file-cloud-canary', true, 'registry', 'registry'],
    ['file-cloud-canary', true, 'local', 'local'],
  ] as const)('mode %s, PROD=%s, flag %s selects %s', async (mode, prod, flag, expected) => {
    vi.stubEnv('MODE', mode);
    vi.stubEnv('PROD', prod);
    vi.stubEnv('VITE_FILE_CLOUD_CLIENT', flag);
    const selected = await import('../../src/entities/file/fileStorage/implementation');
    const implementation =
      expected === 'registry' ? await import('tfc-file-cloud/fileAccess') : await import('@tfc/core/fileAccess');
    expect(selected.createFileAccess).toBe(implementation.createFileAccess);
    expect(selected.sha256Hex).toBe(implementation.sha256Hex);
  });
});

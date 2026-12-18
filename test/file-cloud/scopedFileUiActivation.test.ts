import { describe, expect, it } from 'vitest';
import { shouldEnableScopedFileUi } from '../../src/entities/file/fileStorage/scopedUi';

describe('scoped UI activation', () => {
  it('keeps ordinary builds and stale production registry overrides off', () => {
    expect(shouldEnableScopedFileUi('production', 'registry')).toBe(false);
    expect(shouldEnableScopedFileUi('production', undefined, '1')).toBe(false);
    expect(shouldEnableScopedFileUi('development', 'registry', '1')).toBe(false);
  });

  it('supports opt-in hosted production and the established canary', () => {
    expect(shouldEnableScopedFileUi('production', 'registry', '1')).toBe(true);
    expect(shouldEnableScopedFileUi('file-cloud-canary', 'registry')).toBe(true);
  });

  it('rolls back both scope and registry leaf with the local client switch', () => {
    expect(shouldEnableScopedFileUi('production', 'local', '1')).toBe(false);
    expect(shouldEnableScopedFileUi('file-cloud-canary', 'local', '1')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { isNativeAttachmentPreview, previewFor, previewTooLarge } from '../../src/features/file-viewer/preview';

describe('native task attachment preview', () => {
  it('reuses the existing text, PDF, DOCX and ordinary ZIP viewer kinds', () => {
    for (const [name, kind] of [
      ['notes.TXT', 'text'],
      ['report.pdf', 'pdf'],
      ['report.docx', 'docx'],
      ['evidence.zip', 'archive'],
    ]) {
      const file = { name, size: 12 };
      expect(previewFor(file)).toBe(kind);
      expect(isNativeAttachmentPreview(file)).toBe(true);
    }
  });

  it('leaves Markdown and images to their existing components and never opts into active or other archive formats', () => {
    for (const name of ['preview.md', 'image.png', 'page.html', 'picture.svg', 'box.7z', 'unknown.dat']) {
      expect(isNativeAttachmentPreview({ name, size: 12 })).toBe(false);
    }
  });

  it('retains the shared byte limits for native previews', () => {
    expect(previewTooLarge('text', 2 * 1024 * 1024)).toBe(false);
    expect(previewTooLarge('text', 2 * 1024 * 1024 + 1)).toBe(true);
    expect(previewTooLarge('docx', 2 * 1024 * 1024 + 1)).toBe(true);
  });
});

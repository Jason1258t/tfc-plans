import { PreviewEditor, type PreviewEditorProps } from 'cm-live-markdown/preview';
import type { LiveMarkdownHandle } from 'cm-live-markdown/react';
import { forwardRef } from 'react';
import { isImage } from '../../lib/uploads';
import { cx } from '@/shared/lib';
import styles from './LiveMarkdown.module.css';
import { markdownPreview } from '../Markdown';

export type { LiveMarkdownHandle };

type Props = Omit<PreviewEditorProps, 'preview' | 'acceptImage' | 'options' | 'extensions' | 'lang'>;

const preview = {
  ...markdownPreview,
  components: {
    ...markdownPreview.components,
    table: ({ children }: { children?: React.ReactNode }) => (
      <div className="md">
        <table>{children}</table>
      </div>
    ),
  },
};

export const LiveMarkdown = forwardRef<LiveMarkdownHandle, Props>(function LiveMarkdown(props, ref) {
  return (
    <PreviewEditor
      ref={ref}
      {...props}
      className={cx(styles.editor, props.className)}
      lang="ru"
      preview={preview}
      acceptImage={isImage}
    />
  );
});

export default LiveMarkdown;

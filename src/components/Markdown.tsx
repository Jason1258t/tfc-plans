import type { ReactNode } from 'react';
import { StaticMarkdown, defaultUrlTransform, type PreviewOptions } from 'cm-live-markdown/static';
import { itemName, useItems, ItemIcon } from '@/shared/pack-data';
import { FILE_SCHEME, imageSrc, UPLOADING_SCHEME } from '../lib/planImages';

export { toggleTaskLine } from 'cm-live-markdown/static';

export const itemToken = (id: string, qty?: number) => `[[${id}${qty ? `|${qty}` : ''}]]`;

function ItemChip({ id, qty }: { id: string; qty?: string }) {
  const items = useItems();
  if (qty === 'icon') return <ItemIcon id={id} size={20} />;
  return (
    <span className="item-chip">
      <ItemIcon id={id} size={18} />
      {itemName(items?.byId.get(id), id)}
      {qty && <span className="qty">×{qty}</span>}
    </span>
  );
}

interface Props {
  source: string;
  className?: string;
  /** Клик по чекбоксу списка задач; без него чекбоксы только показываются */
  onToggleTask?: (line: number) => void;
  /** Своя обработка ссылки (гайды: живые значения, ссылки на статьи); null — обычная ссылка */
  link?: (href: string, children: ReactNode) => ReactNode | null;
  /** Свой показ блока кода по языку (гайды: calc, widget); null — обычный блок */
  block?: (lang: string, text: string) => ReactNode | null;
  /** Ссылки с этими схемами не вырезать (item:, file: — всегда) */
  schemes?: string[];
  /** Строчный вид: без обёртки-абзаца (ячейки таблиц, подписи) */
  inline?: boolean;
}

interface HastNode {
  tagName?: string;
  value?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

const hastText = (n: HastNode): string => n.value ?? (n.children ?? []).map(hastText).join('');

function renderLink(link?: Props['link']): NonNullable<PreviewOptions['components']>['a'] {
  return ({ href, children }) => {
    if (href?.startsWith('item:')) {
      const [id, qty] = href.slice(5).split('?');
      return <ItemChip id={id} qty={qty} />;
    }
    const custom = href && link ? link(href, children) : null;
    return (
      custom ?? (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      )
    );
  };
}

function transform(schemes: string[] = []) {
  const keep = ['item:', FILE_SCHEME, UPLOADING_SCHEME, ...schemes];
  return (url: string) => (keep.some((k) => url.startsWith(k)) ? url : defaultUrlTransform(url));
}

/** Одни правила предметов, изображений и ссылок для просмотра и таблиц редактора. */
export const markdownPreview: PreviewOptions = {
  lists: true,
  skipHtml: false,
  tokens: [
    {
      pattern: /\[\[([a-z0-9_.-]+:[a-z0-9_/.-]+)(?:\|(\d+|icon))?\]\]/g,
      sourceClass: 'lmd-item-src',
      render: ([, id, qty]) => <ItemChip id={id} qty={qty} />,
    },
  ],
  images: { resolve: imageSrc, pending: (src) => src.startsWith(UPLOADING_SCHEME) },
  phrases: {
    imageLoading: 'Загрузка картинки…',
    imageNotFound: 'Картинка не найдена',
    tableHint: 'Нажмите, чтобы править таблицу',
  },
  components: { a: renderLink(), table: ({ children }) => <table>{children}</table> },
  urlTransform: transform(),
};

export function Markdown({ source, className, onToggleTask, link, block, schemes, inline }: Props) {
  const Wrap = inline ? 'span' : 'div';
  return (
    <Wrap className={'md ' + (className ?? '')}>
      <StaticMarkdown
        {...markdownPreview}
        value={source}
        inline={inline}
        onToggleTask={onToggleTask}
        urlTransform={transform(schemes)}
        components={{
          ...markdownPreview.components,
          a: renderLink(link),
          pre: ({ node, children, ...rest }) => {
            const code = (node as HastNode | undefined)?.children?.find((c) => c.tagName === 'code');
            const cls = code?.properties?.className;
            const lang = Array.isArray(cls) ? String(cls.find((c) => String(c).startsWith('language-')) ?? '') : '';
            const custom = block && code && lang ? block(lang.slice('language-'.length), hastText(code)) : null;
            return custom ?? <pre {...rest}>{children}</pre>;
          },
        }}
      />
    </Wrap>
  );
}

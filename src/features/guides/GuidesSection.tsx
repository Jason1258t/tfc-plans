import { NICK_REQUIRED } from './guideMeta';
import { toast } from '@/shared/ui';
import { ArrowLeft, BookOpen, Eye, EyeOff, History, Pencil, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { guidesEnabled, subscribeGuides } from '@/data/guides';
import { readNick } from '@/shared/lib/nick';
import { cx } from '@/shared/lib';
import { Button, Card, contentStyles as content } from '@/shared/ui';
import type { Guide, GuideChecked } from '@/entities/guide';
import { CHECKED } from './guideMeta';
import { ItemIcon } from '@/shared/pack-data';
import { GuideBody, type GuideKit } from './GuideBody';
import { GuideEditor } from './GuideEditor';
import { GuideHistory } from './GuideHistory';
import { expand } from './guideText';
import styles from './Guides.module.css';

/**
 * Гайды раздела справочника: список карточками, статья, правка на сайте. Статьи — Firestore guides (правят все,
 * у каждой история версий), формулы и виджеты раздела — kit. Адрес статьи — ?…&g=<id>.
 */

const date = (t: number) =>
  new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });

/** Текст без разметки — для карточки в списке */
const plain = (md: string) =>
  md
    .replace(/\[\[[^\]]+\]\]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .trim();

export function GuidesSection({
  section,
  kit,
  guide,
  onGuide,
  intro,
  checks = true,
}: {
  section: string;
  kit: GuideKit;
  guide: string | null;
  onGuide: (id: string | null) => void;
  intro?: string;
  /** Значок «проверено в игре / по коду»; разделу про сам сайт он ни к чему */
  checks?: boolean;
}) {
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeGuides(section, setGuides, (e) => {
        setError(e.message);
        setGuides([]);
      }),
    [section],
  );

  return (
    <GuideScreens
      all={guides}
      list={guides}
      error={error}
      section={section}
      kit={kit}
      guide={guide}
      onGuide={onGuide}
      intro={intro}
      checks={() => checks}
    />
  );
}

/**
 * Экраны гайдов: список по группам, статья, правка. all — где искать статью по ?g= (ссылки guide: ведут и в другие
 * разделы), list — что показать списком.
 */
export function GuideScreens({
  all: guides,
  list,
  error,
  section,
  sections,
  kit,
  guide,
  onGuide,
  title = 'Гайды',
  intro,
  checks,
  groupOf = (g) => g.group || 'Разное',
}: {
  all: Guide[] | null;
  list: Guide[] | null;
  error: string | null;
  /** Раздел нового гайда */
  section: string;
  /** Разделы на выбор в редакторе; без них раздел гайда не меняется */
  sections?: { id: string; label: string }[];
  kit: GuideKit;
  guide: string | null;
  onGuide: (id: string | null) => void;
  title?: string;
  intro?: string;
  checks: (g: Guide) => boolean;
  /** Заголовок группы в списке (поиск группирует по разделам) */
  groupOf?: (g: Guide) => string;
}) {
  const [editing, setEditing] = useState<Guide | 'new' | null>(null);
  const [history, setHistory] = useState<Guide | null>(null);
  const [restore, setRestore] = useState<Pick<Guide, 'title' | 'summary' | 'body'> | null>(null);

  if (!guidesEnabled) return <div className="empty">Гайды хранятся в Firestore — без Firebase их негде взять</div>;
  if (guides === null || list === null) return <div className="empty">Загружаю гайды…</div>;

  const startEdit = (g: Guide | 'new') => {
    if (!readNick()) {
      toast.warning(NICK_REQUIRED);
      return;
    }
    setRestore(null);
    setEditing(g);
  };

  if (editing) {
    const g = editing === 'new' ? null : (guides.find((x) => x.id === editing.id) ?? editing);
    return (
      <GuideEditor
        section={g?.section ?? section}
        sections={sections}
        kit={kit}
        guide={g}
        started={editing === 'new' ? null : editing}
        restore={restore}
        nextOrder={Math.max(0, ...list.map((x) => x.order)) + 10}
        groups={(s) => [
          ...new Set(
            guides
              .filter((x) => x.section === s)
              .map((x) => x.group)
              .filter(Boolean),
          ),
        ]}
        onClose={(id) => {
          setEditing(null);
          if (id) onGuide(id);
        }}
        onGuide={() => {}}
      />
    );
  }

  const current = guide ? guides.find((x) => x.id === guide) : null;
  if (guide)
    return (
      <>
        <Button variant="ghost" className={cx('small', content.back)} onClick={() => onGuide(null)}>
          <ArrowLeft size={14} /> Все гайды
        </Button>
        {!current ? (
          error ? (
            <div className={cx(styles.guideErrors, 'small')}>Не удалось загрузить гайды: {error}</div>
          ) : (
            <div className="empty">Гайд не найден — возможно, ссылка устарела</div>
          )
        ) : (
          <Card as="article" className={styles.guideArticle}>
            <header className={styles.guideHead}>
              <span className={styles.guideHeadIcon}>
                {current.icon ? <ItemIcon id={current.icon} size={32} /> : <BookOpen size={24} />}
              </span>
              <div className="grow">
                <h2 className={content.heading}>{current.title}</h2>
                <div className={cx('faint small', styles.guideMeta)}>
                  {checks(current) && <CheckedBadge c={current.checked} />}
                  {current.hidden && (
                    <span className={styles.guideBadge} data-kind="hidden">
                      снят с публикации
                    </span>
                  )}
                  <span>
                    правил {current.updatedBy}, {date(current.updatedAt)}
                  </span>
                </div>
              </div>
              <div className={styles.guideHeadActions}>
                <Button variant="ghost" className="small" onClick={() => setHistory(current)} title="Прошлые версии">
                  <History size={14} /> История
                </Button>
                <Button className="small" aria-label="Править гайд" onClick={() => startEdit(current)}>
                  <Pencil size={14} /> Править
                </Button>
              </div>
            </header>
            {current.summary && (
              <div className={cx(content.note, styles.guideSummary)}>
                <GuideBody source={`**Коротко.** ${current.summary}`} kit={kit} onGuide={onGuide} />
              </div>
            )}
            <GuideBody source={current.body} kit={kit} onGuide={onGuide} />
          </Card>
        )}
        {history && (
          <GuideHistory
            guide={history}
            kit={kit}
            onClose={() => setHistory(null)}
            onRestore={(r) => {
              setHistory(null);
              setRestore(r);
              setEditing(history);
            }}
          />
        )}
      </>
    );

  const visible = list.filter((g) => !g.hidden);
  const hidden = list.filter((g) => g.hidden);
  const byOrder = (a: Guide, b: Guide) => a.order - b.order || a.title.localeCompare(b.title, 'ru');
  const groups = new Map<string, Guide[]>();
  for (const g of [...visible].sort(byOrder)) {
    const k = groupOf(g);
    groups.set(k, [...(groups.get(k) ?? []), g]);
  }

  return (
    <section className={styles.guideList}>
      <header className={styles.guideListHead} aria-label="Список гайдов">
        <div>
          <h2 className={content.heading}>{title}</h2>
          {intro && <p className="faint small">{intro}</p>}
        </div>
        <Button className="small" aria-label="Новый гайд" onClick={() => startEdit('new')}>
          <Plus size={14} /> Новый гайд
        </Button>
      </header>
      {error && <div className={cx(styles.guideErrors, 'small')}>Не удалось загрузить: {error}</div>}
      {visible.length === 0 && (
        <div className="empty">{list.length ? 'Ничего не найдено' : 'Гайдов пока нет — напишите первый'}</div>
      )}
      {[...groups].map(([name, list]) => (
        <div key={name} className={styles.guideGroup} data-group={name}>
          {groups.size > 1 && <h3 className={styles.guideGroupTitle}>{name}</h3>}
          <div className={styles.guideCards}>
            {list.map((g) => (
              <GuideCard key={g.id} g={g} kit={kit} checks={checks(g)} onOpen={() => onGuide(g.id)} />
            ))}
          </div>
        </div>
      ))}
      {hidden.length > 0 && (
        <details className={styles.guideHidden}>
          <summary className="faint small">
            <EyeOff size={13} /> Снятые с публикации ({hidden.length})
          </summary>
          <div className={styles.guideCards}>
            {hidden.sort(byOrder).map((g) => (
              <GuideCard key={g.id} g={g} kit={kit} checks={checks(g)} onOpen={() => onGuide(g.id)} />
            ))}
          </div>
        </details>
      )}
      <GuideEditorHint checks={list.some(checks)} />
    </section>
  );
}

function GuideCard({ g, kit, checks, onOpen }: { g: Guide; kit: GuideKit; checks: boolean; onOpen: () => void }) {
  // Живые значения в «Коротко» — числами, как в статье
  const summary = useMemo(() => plain(expand(g.summary, [kit.scope.values])), [g.summary, kit.scope.values]);
  return (
    <button className={cx(styles.guideCard, g.hidden && styles.isHidden)} onClick={onOpen}>
      <span className={styles.guideCardIcon}>
        {g.icon ? <ItemIcon id={g.icon} size={32} /> : <BookOpen size={22} />}
      </span>
      <span className={styles.guideCardText}>
        <b className={styles.guideCardTitle}>{g.title}</b>
        {summary && <span className={cx(styles.guideCardSummary, 'small')}>{summary}</span>}
        <span className={cx(styles.guideCardMeta, 'faint small')}>
          {checks && <CheckedBadge c={g.checked} />}
          <span>{date(g.updatedAt)}</span>
        </span>
      </span>
    </button>
  );
}

export function CheckedBadge({ c }: { c: GuideChecked }) {
  const v = CHECKED[c] ?? CHECKED.none;
  return (
    <span className={styles.guideBadge} data-checked={c} title={v.title}>
      {v.label}
    </span>
  );
}

function GuideEditorHint({ checks }: { checks: boolean }) {
  return (
    <p className={cx('faint small', styles.guideFoot)}>
      <Eye size={12} /> Гайды правят все игроки: кнопка «Править» в статье, каждая правка сохраняется в истории, и любую
      прошлую версию можно вернуть.
      {checks &&
        ' Числа в статьях — по коду модов и настройкам сервера; в игре схемы не проверялись, если на карточке не сказано обратное.'}
    </p>
  );
}

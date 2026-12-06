import { Boxes, Grid3x3, HelpCircle, X } from 'lucide-react';
import { lazy, Suspense, useDeferredValue, useRef, useState } from 'react';
import { saveGuide, type GuideDraft } from '@/data/guides';
import { readNick } from '@/shared/lib/nick';
import { cx } from '@/shared/lib';
import { Button, Input, Select, Textarea, Card, confirmDialog, contentStyles as content } from '@/shared/ui';
import type { Guide, GuideChecked } from '@/entities/guide';
import { ItemIcon, ItemPicker } from '@/shared/pack-data';
import type { LiveMarkdownHandle } from '@/components/LiveMarkdown';
import { MarkdownField } from '@/components/MarkdownField';
import { GuideBody, type GuideKit } from './GuideBody';
import { GuideHelp } from './GuideHelp';
import { GuideEditingContext } from './guideLinks';
import { CHECKED } from './guideMeta';
import styles from './Guides.module.css';

// Подбор рецепта и схемы тянет каталог и библиотеку — грузим по кнопке
const RecipeInsertPicker = lazy(() => import('./GuideInsertPickers').then((m) => ({ default: m.RecipeInsertPicker })));
const SchematicInsertPicker = lazy(() =>
  import('./GuideInsertPickers').then((m) => ({ default: m.SchematicInsertPicker })),
);

const NEW_BODY = `## Что понадобится

- [[electroenergetics:stator]] …

## Как собрать

1. …

## Калькулятор

\`\`\`calc
title: Калькулятор
inputs:
  rpm: { label: Обороты вала, default: 64, min: 1, max: 256, unit: об/мин }
let:
  g: alternator(4, rpm)
outputs:
  - { label: Напряжение, value: g.emf, fmt: 1 В }
\`\`\`

## Почему так

…

## Что проверено

- По коду мода: …
- Не проверено: в игре — ничего.
`;

/** Правка гайда: поля, текст со вставками и живой предпросмотр */
export function GuideEditor({
  section: initialSection,
  sections,
  id,
  kit,
  guide,
  started,
  restore,
  nextOrder,
  groups,
  onClose,
  onGuide,
}: {
  section: string;
  /** Разделы на выбор (каталог справочника); без них раздел не меняется */
  sections?: { id: string; label: string }[];
  /** Id новой статьи (статья аддона — addon-<мод>); без него id выдаст Firestore */
  id?: string;
  kit: GuideKit;
  /** Актуальная версия из базы (null — новый гайд) */
  guide: Guide | null;
  /** Какой статья была, когда начали править, — чтобы заметить чужую правку */
  started: Guide | null;
  /** Версия из истории, которую возвращают */
  restore: Pick<Guide, 'title' | 'summary' | 'body'> | null;
  nextOrder: number;
  /** Группы, уже заведённые в разделе, — подсказки поля «Группа» */
  groups: (section: string) => string[];
  onClose: (savedId: string | null) => void;
  onGuide: (id: string) => void;
}) {
  const base = started ?? guide;
  const [title, setTitle] = useState(restore?.title ?? base?.title ?? '');
  const [summary, setSummary] = useState(restore?.summary ?? base?.summary ?? '');
  const [body, setBody] = useState(restore?.body ?? base?.body ?? NEW_BODY);
  const [icon, setIcon] = useState<string | null>(base?.icon ?? null);
  const [section, setSection] = useState(initialSection);
  const [group, setGroup] = useState(base?.group ?? '');
  const [order, setOrder] = useState(base?.order ?? nextOrder);
  const [checked, setChecked] = useState<GuideChecked>(base?.checked ?? 'none');
  const [hidden, setHidden] = useState(base?.hidden ?? false);
  const [help, setHelp] = useState(false);
  const [picker, setPicker] = useState<'recipe' | 'schematic' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<LiveMarkdownHandle>(null);
  const selection = useRef<[number, number]>([0, 0]);
  const preview = useDeferredValue(body);
  const previewSummary = useDeferredValue(summary);

  const changed =
    !base ||
    section !== base.section ||
    title !== base.title ||
    summary !== base.summary ||
    body !== base.body ||
    icon !== base.icon ||
    group !== base.group ||
    order !== base.order ||
    checked !== base.checked ||
    hidden !== base.hidden;

  const insert = (text: string) => {
    const el = area.current;
    if (!el) return setBody((b) => b + text);
    const [a, b] = selection.current;
    setBody(body.slice(0, a) + text + body.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.select(a + text.length);
    });
  };

  /** Виджет — отдельной строкой: «::имя» работает только в начале строки */
  const insertWidget = (line: string) => {
    setPicker(null);
    const [a] = selection.current;
    const before = body.slice(0, a);
    insert(`${before && !before.endsWith('\n') ? '\n' : ''}${line}\n`);
  };

  const save = async () => {
    const nick = readNick();
    if (!nick) return setError('Нет ника — укажите его вверху справа');
    if (!title.trim()) return setError('Нужен заголовок');
    if (started && guide && guide.updatedAt !== started.updatedAt) {
      const overwrite = await confirmDialog({
        title: 'Статью уже сохранили',
        text: `Пока вы правили, статью сохранил ${guide.updatedBy}. Сохранить вашу версию поверх? Его правка останется в истории.`,
        confirmText: 'Сохранить поверх',
      });
      if (!overwrite) return;
    }
    const draft: GuideDraft = {
      section,
      title: title.trim(),
      summary: summary.trim(),
      body,
      icon,
      group: group.trim(),
      order,
      checked,
      hidden,
      updatedBy: nick,
    };
    setSaving(true);
    setError(null);
    try {
      onClose(await saveGuide(guide?.id ?? id ?? null, draft, guide?.createdAt));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <section className={styles.guideEditor}>
      <header className={styles.guideListHead} aria-label="Редактор гайда">
        <h2 className={content.heading}>{guide ? `Правка: ${guide.title}` : 'Новый гайд'}</h2>
        <div className={styles.guideHeadActions}>
          <Button variant="ghost" className="small" onClick={() => setHelp(!help)}>
            <HelpCircle size={14} /> Справка
          </Button>
          <Button
            variant="ghost"
            className="small"
            onClick={() => {
              if (!changed) return onClose(null);
              void confirmDialog({
                title: 'Выйти без сохранения?',
                text: 'Правки гайда не сохранятся.',
                confirmText: 'Выйти',
                danger: true,
              }).then((ok) => {
                if (ok) onClose(null);
              });
            }}
            disabled={saving}
          >
            Отмена
          </Button>
          <Button className="small" aria-label="Сохранить гайд" onClick={save} disabled={saving || !changed}>
            {saving ? 'Сохраняю…' : 'Сохранить'}
          </Button>
        </div>
      </header>
      {restore && <div className={cx(content.note, 'small')}>Это версия из истории — сохраните, чтобы вернуть её.</div>}
      {error && <div className={cx(styles.guideErrors, 'small')}>{error}</div>}
      {help && <GuideHelp kit={kit} onClose={() => setHelp(false)} />}
      <Suspense fallback={null}>
        {picker === 'recipe' && <RecipeInsertPicker onInsert={insertWidget} onClose={() => setPicker(null)} />}
        {picker === 'schematic' && <SchematicInsertPicker onInsert={insertWidget} onClose={() => setPicker(null)} />}
      </Suspense>

      <div className={styles.guideFields}>
        <label className={cx(styles.guideField, styles.guideFieldWide)}>
          <span className="faint small">Заголовок</span>
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className={cx(styles.guideField, styles.guideFieldWide)}>
          <span className="faint small">Коротко — 1–3 предложения: в списке и плашкой наверху; можно {'{{…}}'}</span>
          <Textarea rows={2} value={summary} maxLength={1000} onChange={(e) => setSummary(e.target.value)} />
        </label>
        <div className={styles.guideField}>
          <span className="faint small">Значок</span>
          <span className={styles.guideIconField}>
            {icon ? (
              <>
                <ItemIcon id={icon} size={24} />
                <Button variant="ghost" className="small" onClick={() => setIcon(null)} title="Убрать значок">
                  <X size={12} />
                </Button>
              </>
            ) : (
              <ItemPicker small onPick={(it) => setIcon(it.i)} placeholder="Предмет…" />
            )}
          </span>
        </div>
        {sections && (
          <label className={styles.guideField}>
            <span className="faint small">Раздел</span>
            <Select value={section} onChange={(e) => setSection(e.target.value)}>
              {(sections.some((s) => s.id === section) ? sections : [...sections, { id: section, label: section }]).map(
                (s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ),
              )}
            </Select>
          </label>
        )}
        <label className={styles.guideField}>
          <span className="faint small">Группа в списке</span>
          <Input list="guide-groups" value={group} maxLength={80} onChange={(e) => setGroup(e.target.value)} />
          <datalist id="guide-groups">
            {groups(section).map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <label className={styles.guideField}>
          <span className="faint small">Порядок</span>
          <Input
            className={styles.guideOrder}
            type="number"
            value={order}
            onChange={(e) => Number.isFinite(Number(e.target.value)) && setOrder(Number(e.target.value))}
          />
        </label>
        <label className={styles.guideField}>
          <span className="faint small">Насколько проверено</span>
          <Select value={checked} onChange={(e) => setChecked(e.target.value as GuideChecked)}>
            {Object.entries(CHECKED).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </label>
        <label className={cx(styles.guideField, styles.guideCheck)}>
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          <span className="small">снят с публикации</span>
        </label>
      </div>

      <div className={styles.guideSplit}>
        <div className={styles.guideSource}>
          <div className={styles.guideSourceBar}>
            <span className="faint small">Текст (Markdown)</span>
            <span className={styles.guideInsertBtns}>
              <Button variant="ghost" className="small" onClick={() => setPicker('recipe')}>
                <Grid3x3 size={14} /> Рецепт…
              </Button>
              <Button variant="ghost" className="small" onClick={() => setPicker('schematic')}>
                <Boxes size={14} /> Схема…
              </Button>
              <ItemPicker small dropUp={false} onPick={(it) => insert(`[[${it.i}]]`)} placeholder="Вставить предмет…" />
            </span>
          </div>
          <MarkdownField
            ref={area}
            wrapperClassName={styles.guideMdField}
            rows={30}
            maxRows={60}
            value={body}
            onChange={setBody}
            onSelect={(range) => (selection.current = range)}
          />
        </div>
        <GuideEditingContext.Provider value>
          <div className={styles.guidePreview}>
            <span className="faint small">Предпросмотр — калькуляторы работают</span>
            <Card as="article" className={styles.guideArticle}>
              <h2 className={content.heading}>{title || 'Без заголовка'}</h2>
              {previewSummary && (
                <div className={cx(content.note, styles.guideSummary)}>
                  <GuideBody source={`**Коротко.** ${previewSummary}`} kit={kit} onGuide={onGuide} />
                </div>
              )}
              <GuideBody source={preview} kit={kit} onGuide={onGuide} />
            </Card>
          </div>
        </GuideEditingContext.Provider>
      </div>
    </section>
  );
}

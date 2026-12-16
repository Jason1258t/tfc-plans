import { Link2, Sparkles, Undo2 } from 'lucide-react';
import { useState } from 'react';
import {
  draftDevTask,
  geminiEnabled,
  geminiErrorText,
  searchDevLinks,
  type DevDraftFile,
  type DevLinkSuggestion,
} from '@/shared/api';
import { Button, ErrorBox } from '@/shared/ui';
import { areaLabel, KINDS, PRIORITY_LABEL, type DevCheck } from '../../model/api';
import styles from './DevSmartDraft.module.css';

/** Поля, которые заполняет разбор: их применяет окно задачи, проверяя вид и важность */
export interface DraftPatch {
  title: string;
  body: string;
  kind: string;
  area: string;
  priority: number;
  checklist: DevCheck[];
}

/** Черновик, к которому применяется разбор: нужен, чтобы можно было отменить заполнение */
export interface DraftSnapshot {
  title: string;
  body: string;
  kind: string;
  area: string | null;
  priority: number;
  checklist: DevCheck[];
}

interface Props {
  draft: DraftSnapshot;
  /** Файлы черновика: текст читаем, картинки отправляем модели */
  files: File[];
  /** Известные области — подсказка модели; свою она тоже может предложить */
  areas: string[];
  onApply: (patch: DraftPatch) => void;
  /** Сообщение над карточкой — общее для окна задачи */
  onNotice: (text: string) => void;
}

/** Текст, который читаем целиком; бинарное и архивы модели не нужны */
const TEXT_EXT =
  /\.(md|markdown|txt|log|json|jsonc|ya?ml|toml|cfg|conf|ini|csv|tsv|ts|tsx|js|mjs|cjs|java|kt|gradle|sh|css|html|xml)$/i;
const MAX_FILE_TEXT = 60_000;
const MAX_IMAGE_BYTES = 4_000_000;
const MAX_FILES = 10;

const isText = (f: File) =>
  f.type.startsWith('text/') ||
  /json|xml|javascript|typescript|yaml|toml|sh|gradle|x-sh/i.test(f.type) ||
  TEXT_EXT.test(f.name);

const asBase64 = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error(`Не удалось прочитать «${f.name}»`));
    reader.readAsDataURL(f);
  });

/** Вложения черновика в виде, который понимает модель: текст целиком, картинка — как изображение */
async function collectFiles(files: File[]): Promise<DevDraftFile[]> {
  const out: DevDraftFile[] = [];
  for (const f of files.slice(0, MAX_FILES)) {
    if (f.type.startsWith('image/')) {
      if (f.size > MAX_IMAGE_BYTES) continue;
      out.push({ name: f.name, mime: f.type, data: await asBase64(f) });
    } else if (isText(f)) {
      const text = await f.text().catch(() => '');
      if (text.trim()) out.push({ name: f.name, mime: f.type || 'text/plain', text: text.slice(0, MAX_FILE_TEXT) });
    }
  }
  return out;
}

const linkMarkdown = (links: DevLinkSuggestion[]) =>
  `## Полезные ссылки\n${links.map((l) => `- [${l.title}](${l.url})`).join('\n')}`;

/**
 * Умное заполнение новой задачи: человек пишет как есть и прикладывает файлы, Gemini разбирает это в карточку —
 * название, структурированное описание, вид, область, важность и чек-лист. Всё остальное человек проверяет.
 */
export function DevSmartDraft({ draft, files, areas, onApply, onNotice }: Props) {
  const [busy, setBusy] = useState<'draft' | 'links' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: string; questions: string } | null>(null);
  const [prev, setPrev] = useState<DraftSnapshot | null>(null);
  const [links, setLinks] = useState<DevLinkSuggestion[] | null>(null);

  if (!geminiEnabled) return null;

  const run = async () => {
    const text = [draft.title, draft.body]
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n\n');
    if (!text && !files.length) {
      setError('Опишите задачу словами или приложите файл — разбирать пока нечего.');
      return;
    }
    setBusy('draft');
    setError(null);
    setLinks(null);
    try {
      const answer = await draftDevTask({
        text,
        files: await collectFiles(files),
        kinds: KINDS.map((k) => k.value),
        areas,
      });
      const kind = KINDS.some((k) => k.value === answer.kind) ? answer.kind : draft.kind;
      const checklist = answer.checklist.length
        ? answer.checklist.map((t) => ({ text: t.slice(0, 500), done: false }))
        : draft.checklist;
      setPrev(draft);
      onApply({
        title: (answer.title || draft.title).slice(0, 300),
        body: (answer.body || draft.body).slice(0, 2400),
        kind,
        area: (answer.area || draft.area || '').slice(0, 40),
        priority: answer.priority,
        checklist,
      });
      const filled = [
        answer.title && 'название',
        answer.body && 'описание',
        'вид',
        answer.area && `область «${areaLabel(answer.area)}»`,
        `важность «${PRIORITY_LABEL[answer.priority]}»`,
        checklist.length && `чек-лист (${checklist.length})`,
      ].filter(Boolean);
      setResult({ summary: filled.join(', '), questions: answer.questions });
      onNotice(`Gemini заполнил: ${filled.join(', ')}. Проверьте поля и создайте задачу — файлы уйдут после создания.`);
    } catch (e) {
      setError(geminiErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const findLinks = async () => {
    const text = [draft.title, draft.body]
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n\n');
    if (!text) {
      setError('Сначала опишите задачу — искать ссылки не по чему.');
      return;
    }
    setBusy('links');
    setError(null);
    try {
      setLinks(await searchDevLinks(text.slice(0, 1500)));
    } catch (e) {
      setError(geminiErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const undo = () => {
    if (!prev) return;
    onApply({
      title: prev.title,
      body: prev.body,
      kind: prev.kind,
      area: prev.area ?? '',
      priority: prev.priority,
      checklist: prev.checklist,
    });
    setPrev(null);
    setResult(null);
    setLinks(null);
    onNotice('Разбор отменён: поля вернулись к тому, что было до Gemini.');
  };

  return (
    <div className={styles.panel}>
      <div className={styles.head}>
        <Sparkles size={15} className={styles.icon} />
        <span className={styles.title}>Разобрать с Gemini</span>
        <span className="grow" />
        <Button size="sm" variant="ghost" onClick={findLinks} disabled={!!busy}>
          <Link2 size={14} /> Найти ссылки
        </Button>
        <Button size="sm" onClick={run} disabled={!!busy}>
          {busy === 'draft' ? 'Gemini читает…' : busy === 'links' ? 'Ищу ссылки…' : 'Разобрать'}
        </Button>
      </div>
      <p className={styles.hint}>
        Опишите как есть — парой слов или длинным текстом, можно приложить скриншот или лог. Gemini предложит компактное
        название, структурированное описание, вид, область, важность и чек-лист; остальное — на ваш суд.
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {result && (
        <div className={styles.result}>
          <span className={styles.resultText}>Заполнено: {result.summary}.</span>
          <Button size="sm" variant="ghost" onClick={undo} disabled={!!busy}>
            <Undo2 size={14} /> Отменить разбор
          </Button>
          {result.questions && <p className={styles.questions}>Уточнить: {result.questions}</p>}
        </div>
      )}
      {links && (
        <div className={styles.links}>
          <div className={styles.head}>
            <span className={styles.resultText}>Найденные ссылки:</span>
            <span className="grow" />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onApply({
                  title: draft.title,
                  body: `${draft.body.trimEnd()}\n\n${linkMarkdown(links)}`.slice(0, 2400),
                  kind: draft.kind,
                  area: draft.area ?? '',
                  priority: draft.priority,
                  checklist: draft.checklist,
                });
                setLinks(null);
                onNotice('Ссылки добавлены в конец описания.');
              }}
            >
              Вставить в описание
            </Button>
            <Button size="sm" variant="ghost" icon aria-label="Скрыть ссылки" onClick={() => setLinks(null)}>
              ×
            </Button>
          </div>
          <ul>
            {links.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noreferrer noopener">
                  {l.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

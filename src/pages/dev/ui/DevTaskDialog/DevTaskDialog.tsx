import { Ban, Bot, FileText, Plus, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useState, type ClipboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { toggleTaskLine } from '@/components/Markdown';
import { MarkdownField } from '@/components/MarkdownField';
import { FilePreview, TaskFiles, type TaskFile } from '@/features/task-files';
import { AttachmentPreview, isNativeAttachmentPreview } from '@/features/file-viewer';
import { useNick } from '@/entities/user';
import { cx, timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Input, Modal, Select, Textarea, confirmDialog } from '@/shared/ui';
import {
  KINDS,
  PRIORITY_LABEL,
  STATUSES,
  areaLabel,
  label,
  predecessorsNotReady,
  type DevArea,
  type DevCheck,
  type DevKind,
  type DevNote,
  type DevStatus,
  type DevTask,
  type WorkerSnapshot,
} from '../../model/api';
import {
  fmtCount,
  fmtDuration,
  fmtSince,
  fmtTokens,
  latestWorkerAttempt,
  workerAttemptPresentation,
} from '../../model/workerFormat';
import { isDevReport, reportTitle } from '../../model/reportArchive';
import { useDevTaskDialog } from '../../model/useDevTaskDialog';
import { useDevTaskFiles } from '../../model/useDevTaskFiles';
import { useWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import { DevPriority } from '../DevPriority';
import { DevProgress } from '../DevProgress';
import { DevSessions } from '../DevSessions';
import { CopyRef } from '../CopyRef';
import { DevLinks, brokenRefs } from '../DevLinks';
import { DevMarkdown } from '../DevMarkdown';
import { DevSmartDraft, type DraftPatch } from '../DevSmartDraft';
import styles from './DevTaskDialog.module.css';

interface Props {
  /** null — новая задача */
  id: number | null;
  /** Куда прокрутить после загрузки: data-dev-focus («note-881», «item-3») */
  focus?: string | null;
  /** Области для подсказки: известные и уже встречавшиеся в задачах */
  areaOptions: string[];
  /** Открыть ссылку #175, #175.3, doc:12, note:881 */
  onOpenRef: (ref: string) => void;
  onClose: () => void;
  onSaved: (t: DevTask, created: boolean) => void;
  onDeleted: (id: number) => void;
}

const BODY_LIMIT = 2400;
const INPUT_LIMIT = 60_000;
/** Вставленный текст от этой длины уходит .md-файлом, а не в описание */
const PASTE_FILE_MIN = 800;

const NOTE_KIND = { note: '', status: 'статус', report: 'отчёт' } as const;
const NOTE_CLASS: Record<DevNote['kind'], string | undefined> = {
  note: undefined,
  status: styles.status,
  report: styles.report,
};

export function DevTaskDialog({ id, focus, areaOptions, onOpenRef, onClose, onSaved, onDeleted }: Props) {
  const nick = useNick();
  const [editBody, setEditBody] = useState(id === null);
  const [note, setNote] = useState('');
  const [input, setInput] = useState('');
  const [smartBusy, setSmartBusy] = useState(false);
  const [newItem, setNewItem] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  /** Сообщение о том, что большой текст ушёл .md-файлом */
  const [notice, setNotice] = useState<string | null>(null);
  /** Файл вложения, открытый в превью (Markdown в оверлее) */
  const [previewFile, setPreviewFile] = useState<TaskFile | null>(null);

  const task = useDevTaskDialog(id, nick, editBody || !!note.trim());
  const files = useDevTaskFiles({
    id,
    nick,
    ownerLoaded: id !== null && task.full?.task.id === id,
    files: task.full?.files,
    onFiles: task.patchFiles,
  });
  const { snapshot } = useWorkerSnapshot();

  /** Инстансы из живого снимка воркера — варианты адресации задачи исполнителю (§3, #680). */
  const executorOptions = (snapshot?.instances ?? []).map((inst) => ({
    value: String(inst?.name ?? ''),
    label: String(inst?.name ?? '') + (inst?.role === 'test' ? ' (тестовый)' : ' (основной)'),
  }));

  const isNew = id === null;
  const t = task.full?.task;
  const draft = task.draft;
  const items = isNew ? draft.checklist : (t?.checklist ?? []);
  const legacy = !!t?.checklistLegacy;

  /** Несохранённое: правки полей, файлы черновика, запись в журнал */
  const unsaved = !!input.trim() || smartBusy || task.dirty || files.pending.length > 0 || !!note.trim();

  /** Насколько описание длиннее лимита — только при создании: сервер проверяет лимит там же */
  const overLimit = id === null ? draft.body.length - BODY_LIMIT : 0;

  /** Текст → .md-файл вложением: описание остаётся коротким, подробности — файлом */
  const attachMarkdown = (text: string, prefix: string) => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
    const name = `${prefix}-${stamp}.md`;
    files.add([new File([text], name, { type: 'text/markdown' })]);
    return name;
  };

  /** Вставка большого текста в описание: он сразу уходит .md-файлом, о чём сообщаем */
  const pasteBody = (e: ClipboardEvent<HTMLDivElement>) => {
    // Картинки — не наше дело: их принимает общий обработчик вложений
    if (e.clipboardData.files.length) return;
    const text = e.clipboardData.getData('text/plain');
    // Лимит действует только при создании задачи — как и на сервере
    const fits = id === null ? draft.body.length + text.length <= BODY_LIMIT : true;
    if (!text || (text.length < PASTE_FILE_MIN && fits)) return;
    e.preventDefault();
    const name = attachMarkdown(text, 'подробности');
    setNotice(
      `Вставленный текст (${text.length} симв.) сохранён .md-файлом «${name}» — он в разделе «Вложения».` +
        (id === null ? ` Описание ограничено ${BODY_LIMIT} символами.` : ''),
    );
  };

  /** Описание целиком → .md-файл: так задачу можно создать, а подробности остаются во вложении */
  const moveBodyToFile = () => {
    if (!draft.body.trim()) return;
    const name = attachMarkdown(draft.body, 'описание');
    task.set('body', '');
    setNotice(
      `Описание сохранено .md-файлом «${name}» — оно в разделе «Вложения». ` +
        `Напишите короткое описание до ${BODY_LIMIT} символов.`,
    );
  };

  const save = async () => {
    if (smartBusy) return;
    const text = input.trim();
    const initial =
      isNew && !draft.title.trim() && text
        ? {
            ...draft,
            title: text
              .split('\n')
              .find((line) => line.trim())!
              .trim()
              .slice(0, 300),
            body: text.slice(0, BODY_LIMIT),
          }
        : undefined;
    const res = await task.save(undefined, initial);
    if (!res) return;
    setEditBody(false);
    if (res.created)
      files.uploadPending(
        res.task.id,
        text ? [new File([input], 'исходный-запрос.md', { type: 'text/markdown' })] : [],
      );
    onSaved(res.task, res.created);
  };

  const submitNote = async () => {
    if (await task.addNote(note)) setNote('');
  };

  const remove = async () => {
    if (!t) return;
    if (
      !(await confirmDialog({
        title: 'Удалить задачу?',
        text: `#${t.id} уйдёт вместе с журналом. Это не отменить.`,
        confirmText: 'Удалить',
        danger: true,
      }))
    )
      return;
    const gone = await task.remove(() =>
      files.uploads.length ? 'Дождитесь завершения отправки вложений перед удалением.' : null,
    );
    if (gone) onDeleted(t.id);
  };

  /** Сервер отказал в «готово» из-за остатка: закрываем явно, причина — в журнал */
  const closeWithWaiver = async () => {
    if (!t) return;
    const gaps = task.closureGaps ?? [];
    if (
      !(await confirmDialog({
        title: 'Закрыть с оговоркой?',
        text:
          `#${t.id} станет «Готово», хотя остаток не выполнен:` +
          `${gaps.length ? `\n${gaps.join('; ')}.` : ''}\nВ журнал уйдёт запись о причине, остаток останется в карточке.`,
        confirmText: 'Закрыть с оговоркой',
        danger: true,
      }))
    )
      return;
    const res = await task.closeWithWaiver();
    if (res) onSaved(res.task, false);
  };

  /** Отмена задачи — статус «Отменена»: задача остаётся в закрытых, её можно вернуть в работу */
  const cancel = async () => {
    if (!t) return;
    const lost = task.dirty ? '\nНесохранённые изменения полей будут потеряны.' : '';
    if (
      !(await confirmDialog({
        title: 'Отменить задачу?',
        text: `#${t.id} перейдёт в «Отменена» и останется в списке закрытых.${lost}`,
        confirmText: 'Отменить задачу',
        danger: true,
      }))
    )
      return;
    const saved = await task.cancel();
    if (saved) onSaved(saved, false);
  };

  /** В очередь воркера и обратно; правки полей черновика при этом не пропадают */
  const queue = async () => {
    if (!t) return;
    const toQueued = t.status !== 'queued';
    if (toQueued && task.full) {
      const notReady = await predecessorsNotReady(task.full);
      if (notReady.length > 0) {
        const list = notReady.map((p) => `#${p.id} ${p.title}`).join(', ');
        const agreed = await confirmDialog({
          title: 'Добавить ветку зависимостей?',
          text: `Задача #${t.id} зависит от ${list}. Добавить всю ветку зависимостей в очередь перед ней?`,
          confirmText: 'Добавить и поставить в очередь',
          cancelText: 'Только эту задачу',
        });
        if (agreed) {
          await task.prepareDeps();
        }
      }
    }
    const saved = await task.queue(t.status === 'queued' ? 'todo' : 'queued');
    if (saved) onSaved(saved, false);
  };
  const queueAvailable =
    t && (t.workerMayTake !== false || t.status === 'queued') && ['backlog', 'todo', 'queued'].includes(t.status);

  const newDoc = async () => {
    const docId = await task.newDoc();
    if (docId) onOpenRef(`doc:${docId}`);
  };

  const toggle = (c: DevCheck, i: number) => {
    if (isNew)
      task.set(
        'checklist',
        draft.checklist.map((x, j): DevCheck => (j === i ? { ...x, done: !x.done } : x)),
      );
    else if (c.num) void task.checkOp(c.done ? { undone: [c.num] } : { done: [c.num] });
  };

  /** Поля от Gemini: вид и важность проверяем — модель не должна подсунуть значение вне списка */
  const applyDraft = (d: DraftPatch) => {
    task.set('title', d.title.slice(0, 300));
    task.set('body', d.body);
    if (KINDS.some((k) => k.value === d.kind)) task.set('kind', d.kind as DevKind);
    task.set('area', (d.area || null) as DevArea | null);
    if (Number.isInteger(d.priority) && d.priority >= 0 && d.priority <= 3) task.set('priority', d.priority);
    task.set('checklist', d.checklist);
  };

  const loaded = !!task.full;
  useEffect(() => {
    if (!loaded || !focus) return;
    const item = /^item-(\d+)$/.exec(focus)?.[1];
    const el = item
      ? document.querySelector<HTMLElement>(`input[aria-label="Пункт ${item}"]`)?.closest('li')
      : document.querySelector<HTMLElement>(`[data-dev-focus="${CSS.escape(focus)}"]`);
    el?.scrollIntoView({ block: 'center' });
    el?.animate([{ outline: '2px solid var(--accent)' }, { outline: '2px solid transparent' }], { duration: 1800 });
  }, [loaded, focus]);

  // Уход на другую задачу теряет несохранённое; документ открывается поверх, он ничего не теряет
  const openRef = (ref: string) => {
    if (ref.startsWith('doc:') || !unsaved) return onOpenRef(ref);
    void confirmDialog({
      title: 'Перейти без сохранения?',
      text: 'Несохранённые изменения полей будут потеряны.',
      confirmText: 'Перейти',
      danger: true,
    }).then((ok) => {
      if (ok) onOpenRef(ref);
    });
  };
  const broken = task.full ? brokenRefs(task.full.links) : undefined;

  /**
   * Поля карточки. У новой задачи они свёрнуты: человек вводит свободный текст, а вид, область и важность
   * приходят из разбора или остаются по умолчанию; у существующей задачи — на виду, как раньше.
   */
  const fieldRows = (
    <>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span className={styles.fieldName}>Статус</span>
          <Select value={draft.status} onChange={(e) => task.set('status', e.target.value as DevStatus)}>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
        <label className={styles.field}>
          <span className={styles.fieldName}>Вид</span>
          <Select value={draft.kind} onChange={(e) => task.set('kind', e.target.value as DevKind)}>
            {KINDS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
        <label className={styles.field}>
          <span className={styles.fieldName}>Область</span>
          {/* Область — свободный ярлык: список только подсказывает частые значения */}
          <Input
            value={draft.area ?? ''}
            onChange={(e) => task.set('area', (e.target.value || null) as DevArea | null)}
            placeholder="сайт, mcp…"
            maxLength={40}
            list="dev-area-options"
            aria-label="Область"
          />
          <datalist id="dev-area-options">
            {areaOptions.map((a) => (
              <option key={a} value={a}>
                {areaLabel(a)}
              </option>
            ))}
          </datalist>
        </label>
        <label className={styles.field}>
          <span className={styles.fieldName}>
            Важность
            <DevPriority value={draft.priority} />
          </span>
          <Select value={draft.priority} onChange={(e) => task.set('priority', Number(e.target.value))}>
            {PRIORITY_LABEL.map((p, i) => (
              <option key={p} value={i}>
                {p}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className={styles.fieldsBottom}>
        <label className={styles.field}>
          <span className={styles.fieldName}>Исполнитель воркера</span>
          {executorOptions.length ? (
            <Select value={draft.assignee ?? ''} onChange={(e) => task.set('assignee', e.target.value || null)}>
              <option value="">— не адресовано (берёт основной) —</option>
              {executorOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              value={draft.assignee ?? ''}
              onChange={(e) => task.set('assignee', e.target.value || null)}
              placeholder="ник или агент"
              maxLength={40}
            />
          )}
          {snapshot?.instances === undefined && (
            <span className={styles.muted}>Список инстансов недоступен — снимок без реестра.</span>
          )}
        </label>
        <label className={styles.field}>
          <span className={styles.fieldName}>Ветка</span>
          <Input
            value={draft.branch ?? ''}
            onChange={(e) => task.set('branch', e.target.value || null)}
            placeholder="feat/…"
            maxLength={120}
          />
        </label>
      </div>

      <label className={styles.field}>
        <span>
          <input
            type="checkbox"
            checked={draft.workerMayTake}
            disabled={t?.status === 'queued'}
            onChange={(e) => task.set('workerMayTake', e.target.checked)}
          />{' '}
          Воркеру разрешено брать задачу
        </span>
        <span className={styles.muted}>
          Разрешает добавлять задачу в очередь, в том числе как зависимость. Чтобы запретить, сначала снимите её с
          очереди.
        </span>
      </label>
    </>
  );

  const title = id === null ? 'Новая задача разработки' : t ? `#${t.id}` : `#${id}`;

  const attachmentSection = (
    <section>
      <h3>Вложения и скриншоты</h3>
      <TaskFiles
        taskId={files.taskId}
        source={files.source}
        pending={files.pending}
        onRemovePending={files.removePending}
        onAdd={files.add}
        error={files.error}
        renderFileLink={(file) => {
          if (id !== null && isDevReport(file.name)) {
            return (
              <Link to={`/dev/tasks/${id}/reports/${encodeURIComponent(file.id)}`}>
                Отчёт · {reportTitle(file.name)}
              </Link>
            );
          }
          if (/\.(md|markdown)$/i.test(file.name) || isNativeAttachmentPreview(file)) {
            return (
              <span
                className={styles.mdLink}
                onClick={() => setPreviewFile(file)}
                title="Открыть в просмотре"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setPreviewFile(file)}
              >
                {file.name}
              </span>
            );
          }
          return null;
        }}
      />
      <p className={styles.muted}>
        Скриншот можно вставить через Ctrl+V.{' '}
        {id === null ? 'Файлы загрузятся после создания задачи.' : 'Вложения сохраняются сразу.'}
        По клику на имя поддерживаемого файла открывается просмотр. Кнопка «Скачать» сохраняет оригинал.
      </p>
    </section>
  );

  return (
    <Modal
      wide
      onClose={() => {
        if (task.busy) return;
        if (!unsaved) return onClose();
        void confirmDialog({
          title: 'Закрыть без сохранения?',
          text: 'Несохранённые изменения полей будут потеряны.',
          confirmText: 'Закрыть',
          danger: true,
        }).then((ok) => {
          if (ok) onClose();
        });
      }}
      title={title}
      actions={
        t && (
          <>
            {queueAvailable && (
              <Button size="sm" variant="ghost" onClick={queue} disabled={task.busy || task.stale}>
                {t.status === 'queued' ? (
                  <>
                    <Undo2 size={14} /> Снять с очереди
                  </>
                ) : (
                  <>
                    <Bot size={14} /> Передать воркеру
                  </>
                )}
              </Button>
            )}
            <CopyRef task={t} label />
          </>
        )
      }
      footer={
        <>
          {t && (
            <span className={styles.dangerZone}>
              <Button variant="danger" size="sm" onClick={remove} disabled={task.busy}>
                <Trash2 size={14} /> Удалить
              </Button>
              {t.status !== 'dropped' && (
                <Button variant="ghost" size="sm" onClick={cancel} disabled={task.busy}>
                  <Ban size={14} /> Отменить задачу
                </Button>
              )}
            </span>
          )}
          <span className={styles.footerSpacer} />
          {t && (
            <span className={styles.byline}>
              {t.author} · создана {timeAgo(t.createdAt)} · rev {t.rev}
            </span>
          )}
          <Button
            variant="primary"
            onClick={save}
            disabled={
              task.busy ||
              smartBusy ||
              (!task.dirty && !input.trim()) ||
              task.stale ||
              (!draft.title.trim() && (!isNew || !input.trim())) ||
              (id === null && draft.body.length > BODY_LIMIT) ||
              draft.checklist.some((c) => !c.text.trim())
            }
          >
            {task.busy ? 'Отправляю…' : id === null ? 'Создать' : 'Сохранить'}
          </Button>
        </>
      }
    >
      {task.error && (
        <ErrorBox>
          {task.error}
          {task.stale && (
            <>
              {' '}
              <Button size="sm" variant="ghost" onClick={task.reload}>
                Перечитать (ваши правки пропадут)
              </Button>
            </>
          )}
        </ErrorBox>
      )}
      {id !== null && !task.full && !task.error && <p className={styles.muted}>Загружаю…</p>}
      {(id === null || task.full) && (
        <div className={styles.body}>
          {notice && (
            <div className={styles.notice} role="status">
              <span>{notice}</span>
              <Button size="sm" variant="ghost" icon aria-label="Скрыть сообщение" onClick={() => setNotice(null)}>
                ×
              </Button>
            </div>
          )}
          {t?.blockedReason && (
            <div className={styles.blocked} role="alert">
              <span>Задача заблокирована: {t.blockedReason}</span>
            </div>
          )}
          {task.closureGaps?.length ? (
            <div className={styles.blocked} role="alert">
              <span>
                Закрыть молча нельзя: остаток не выполнен. Оставьте задачу открытой, вынесите остаток отдельной задачей
                — или закройте с оговоркой.
              </span>
              <Button
                className={styles.blockedAction}
                size="sm"
                variant="ghost"
                onClick={closeWithWaiver}
                disabled={task.busy}
              >
                Закрыть с оговоркой
              </Button>
            </div>
          ) : null}
          {isNew && (
            <section>
              <h3>
                <label htmlFor="dev-task-input">Что нужно сделать?</label>
              </h3>
              <Textarea
                id="dev-task-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (draft.title) {
                    task.set('title', '');
                    task.set('body', '');
                    task.set('checklist', []);
                    setNotice('Исходный текст изменён. Разберите его ещё раз или создайте задачу без разбора.');
                  }
                }}
                rows={12}
                maxLength={INPUT_LIMIT}
                autoFocus
                disabled={smartBusy || task.busy}
                placeholder="Опишите задачу как есть: что произошло, что нужно изменить, какой результат ожидаете. Можно вставить длинный текст."
                aria-describedby="dev-task-input-hint"
              />
              <p id="dev-task-input-hint" className={styles.muted}>
                {input.length.toLocaleString('ru-RU')} / {INPUT_LIMIT.toLocaleString('ru-RU')} символов. Полный исходный
                текст сохранится вложением. Можно создать задачу сразу или сначала разобрать с Gemini.
              </p>
            </section>
          )}
          {isNew && attachmentSection}
          {isNew && (
            <DevSmartDraft
              text={input}
              onBusy={setSmartBusy}
              draft={{
                title: draft.title,
                body: draft.body,
                kind: draft.kind,
                area: draft.area,
                priority: draft.priority,
                checklist: draft.checklist,
              }}
              files={files.pending}
              areas={areaOptions}
              onApply={applyDraft}
              onNotice={setNotice}
            />
          )}

          {(!isNew || !!draft.title) && (
            <Input
              className={styles.title}
              value={draft.title}
              onChange={(e) => task.set('title', e.target.value)}
              placeholder="Что сделать"
              maxLength={300}
              aria-label="Название"
            />
          )}

          {isNew ? (
            <details className={styles.metaFields}>
              <summary>
                Остальные поля: {label(KINDS, draft.kind)} · {areaLabel(draft.area)} · {PRIORITY_LABEL[draft.priority]}
              </summary>
              {fieldRows}
              {!draft.title && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const text = input.trim();
                    task.set(
                      'title',
                      text
                        .split('\n')
                        .find((line) => line.trim())
                        ?.trim()
                        .slice(0, 300) || 'Новая задача',
                    );
                    task.set('body', text.slice(0, BODY_LIMIT));
                  }}
                >
                  Заполнить поля вручную
                </Button>
              )}
            </details>
          ) : (
            fieldRows
          )}

          {id !== null && snapshot && t && <WorkerStateLine snapshot={snapshot} taskId={id} task={t} />}

          {id !== null && <DevSessions taskId={id} task={t} history={snapshot?.history} />}

          {(!isNew || !!draft.title) && (
            <section>
              {id === null && overLimit <= 0 && (
                <p className={styles.muted}>
                  Кратко: цель и результат, примерно один экран (до {BODY_LIMIT} символов). Подробный план прикрепите
                  документом после создания задачи. {draft.body.length}/{BODY_LIMIT}
                </p>
              )}
              {overLimit > 0 && (
                <div className={styles.overLimit} role="alert">
                  <span>
                    Описание длиннее лимита на {overLimit} симв. ({draft.body.length} из {BODY_LIMIT}) — создать задачу
                    не получится. Сократите описание или вынесите подробности .md-файлом.
                  </span>
                  <Button size="sm" onClick={moveBodyToFile} disabled={task.busy}>
                    Вынести описание в .md-файл
                  </Button>
                </div>
              )}
              {!draft.body && (
                <div className={styles.templates}>
                  <span className={styles.muted}>Заготовка описания:</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      task.set('kind', 'fix');
                      task.set(
                        'body',
                        '## Что произошло\n\n\n## Как повторить\n\n1. \n\n## Ожидаемое поведение\n\n\n## Версия сборки и условия\n\n\n## Как проверить исправление\n\n',
                      );
                      setEditBody(true);
                    }}
                  >
                    Баг
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      task.set('area', 'addon');
                      task.set(
                        'body',
                        '## Назначение аддона\n\n\n## Что добавить\n\n\n## Совместимость с модами сборки\n\n\n## Как проверить\n\n',
                      );
                      setEditBody(true);
                    }}
                  >
                    Аддон
                  </Button>
                </div>
              )}
              <div className={styles.sectionHead}>
                <h3>Описание</h3>
                <Button size="sm" variant="ghost" onClick={() => setEditBody(!editBody)}>
                  {editBody ? 'Просмотр' : 'Изменить'}
                </Button>
              </div>
              {editBody ? (
                <>
                  <div onPasteCapture={isNew ? undefined : pasteBody}>
                    <MarkdownField
                      value={draft.body}
                      onChange={(value) => task.set('body', value)}
                      rows={8}
                      maxRows={16}
                      placeholder="Markdown: зачем, что сделать, как проверить"
                    />
                  </div>
                  {!isNew && (
                    <p className={styles.muted}>
                      Большой текст (от {PASTE_FILE_MIN} символов) при вставке сохраняется .md-файлом в «Вложениях» —
                      так описание остаётся коротким.
                    </p>
                  )}
                </>
              ) : draft.body ? (
                <DevMarkdown
                  source={draft.body}
                  onOpenRef={openRef}
                  broken={broken}
                  onToggleTask={(line) => {
                    const next = toggleTaskLine(draft.body, line);
                    if (next !== null) task.set('body', next);
                  }}
                />
              ) : (
                <p className={styles.muted}>Без описания.</p>
              )}
            </section>
          )}

          {!isNew && attachmentSection}

          {previewFile &&
            (isNativeAttachmentPreview(previewFile) ? (
              <AttachmentPreview
                file={previewFile}
                url={files.source.url}
                download={files.source.download}
                onClose={() => setPreviewFile(null)}
              />
            ) : (
              <FilePreview
                file={previewFile}
                source={files.source}
                onClose={() => setPreviewFile(null)}
                renderNative={(linked, onBack) =>
                  isNativeAttachmentPreview(linked) ? (
                    <AttachmentPreview
                      file={linked}
                      url={files.source.url}
                      download={files.source.download}
                      onClose={onBack}
                    />
                  ) : null
                }
              />
            ))}

          <details open>
            <summary>
              Чек-лист <DevProgress done={items.filter((c) => c.done).length} total={items.length} />
            </summary>
            {legacy && (
              <p className={styles.muted}>
                Старый формат закрытой задачи: только чтение. Переоткройте задачу, чтобы править пункты.
              </p>
            )}
            {items.filter((c) => c.done).length > 5 && (
              <Button size="sm" variant="ghost" onClick={() => setShowCompleted(!showCompleted)}>
                {showCompleted ? 'Скрыть старые выполненные' : 'Показать все выполненные'}
              </Button>
            )}
            <ul className={styles.checklist}>
              {items.map((c, i) =>
                !showCompleted && c.done && items.slice(i + 1).filter((item) => item.done).length >= 5 ? null : (
                  <li key={c.num ?? i}>
                    <label className={cx(c.done && styles.checked)}>
                      <input
                        type="checkbox"
                        aria-label={`Выполнен пункт ${c.num ?? i + 1}`}
                        checked={c.done}
                        disabled={legacy}
                        title={c.doneBy ? `Отметил ${c.doneBy}` : undefined}
                        onChange={() => toggle(c, i)}
                      />
                    </label>
                    {isNew ? (
                      <Input
                        aria-label={`Пункт ${i + 1}`}
                        className={cx(styles.checkText, c.done && styles.checked)}
                        value={c.text}
                        maxLength={500}
                        onChange={(e) =>
                          task.set(
                            'checklist',
                            draft.checklist.map((item, j) => (j === i ? { ...item, text: e.target.value } : item)),
                          )
                        }
                      />
                    ) : (
                      // Свой текст до потери фокуса: обновление раз в 10 секунд не сбивает ввод
                      <Input
                        key={c.text}
                        aria-label={`Пункт ${c.num ?? i + 1}`}
                        className={cx(styles.checkText, c.done && styles.checked)}
                        defaultValue={c.text}
                        maxLength={500}
                        readOnly={legacy}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        onBlur={(e) => {
                          const text = e.target.value.trim();
                          if (c.num && text && text !== c.text) void task.checkOp({ edit: [{ num: c.num, text }] });
                          else e.target.value = c.text;
                        }}
                      />
                    )}
                    {!legacy && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon
                        aria-label="Убрать пункт"
                        onClick={() =>
                          isNew
                            ? task.set(
                                'checklist',
                                draft.checklist.filter((_, j) => j !== i),
                              )
                            : c.num && void task.checkOp({ remove: [c.num] })
                        }
                      >
                        ×
                      </Button>
                    )}
                  </li>
                ),
              )}
            </ul>
            <form
              className={styles.inline}
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItem.trim()) return;
                if (isNew) task.set('checklist', [...draft.checklist, { text: newItem.trim(), done: false }]);
                else void task.checkOp({ add: [newItem.trim()] });
                setNewItem('');
              }}
            >
              <Input
                disabled={legacy}
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                placeholder="Новый пункт"
                maxLength={500}
              />
              <Button size="sm" type="submit" disabled={legacy || !newItem.trim()}>
                <Plus size={14} /> Пункт
              </Button>
            </form>
          </details>

          {task.full && (
            <>
              <section>
                <div className={styles.sectionHead}>
                  <h3>Планы</h3>
                  <Button size="sm" variant="ghost" onClick={newDoc} disabled={task.busy}>
                    <Plus size={14} /> Новый план
                  </Button>
                </div>
                {task.full.docs.length ? (
                  <ul className={styles.docs}>
                    {task.full.docs.map((d) => (
                      <li key={d.id}>
                        <button onClick={() => openRef(`doc:${d.id}`)}>
                          <FileText size={14} /> {d.title}
                        </button>
                        <span className={styles.muted}>
                          {d.author} · {timeAgo(d.updatedAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.muted}>Планов нет.</p>
                )}
              </section>

              <DevLinks
                taskId={task.full.task.id}
                links={task.full.links}
                onOpenRef={openRef}
                onChanged={task.reloadLinks}
              />

              <details open>
                <summary>
                  Журнал{' '}
                  {task.full.noteCount > task.full.notes.length && (
                    <span className={styles.muted}>
                      (последние {task.full.notes.length} из {task.full.noteCount})
                    </span>
                  )}
                </summary>
                <ol className={styles.log} tabIndex={0} aria-label="Журнал задачи">
                  {task.full.notes.map((n) => (
                    <li key={n.id} className={NOTE_CLASS[n.kind]} data-dev-focus={`note-${n.id}`}>
                      <div className={styles.logHead}>
                        <b>{n.author}</b>
                        {NOTE_KIND[n.kind] && <span className={styles.logKind}>{NOTE_KIND[n.kind]}</span>}
                        <span className={styles.muted}>{new Date(n.createdAt).toLocaleString('ru-RU')}</span>
                        <span className={styles.muted}>note:{n.id}</span>
                      </div>
                      {n.kind === 'status' ? (
                        <span>{statusText(n.text)}</span>
                      ) : (
                        <DevMarkdown source={n.text} onOpenRef={openRef} broken={broken} />
                      )}
                    </li>
                  ))}
                </ol>
                <div className={styles.noteForm}>
                  <MarkdownField
                    value={note}
                    onChange={setNote}
                    maxRows={10}
                    rows={2}
                    placeholder="Запись в журнал: что сделано, что проверено"
                  />
                  <Button size="sm" onClick={submitNote} disabled={task.busy || !note.trim()}>
                    {task.busy ? 'Отправляю…' : 'Добавить запись'}
                  </Button>
                </div>
              </details>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** «todo → doing» → «Надо → В работе» */
function statusText(s: string): string {
  return s
    .split(' → ')
    .map((v) => STATUSES.find((x) => x.value === v)?.label ?? v)
    .join(' → ');
}

/**
 * Состояние задачи у воркера — по живому снимку (воркер публикует его на сервер сборки раз в несколько секунд).
 * Показывается, только если снимок упоминает задачу или задача стоит в очереди: остальным карточкам блок
 * не загромождает. Устаревший снимок — с пометкой «нет связи».
 */
function WorkerStateLine({ snapshot, taskId, task }: { snapshot: WorkerSnapshot; taskId: number; task: DevTask }) {
  const status = task.status;
  const mentioned =
    snapshot.current?.devId === taskId ||
    snapshot.waiting?.some((w) => w.devId === taskId) ||
    snapshot.history?.some((h) => h.devId === taskId);
  if (status !== 'queued' && !mentioned) return null;
  const stale = workerStale(snapshot);
  const parts: string[] = [];
  const current = snapshot.current?.devId === taskId ? snapshot.current : null;
  if (current) {
    parts.push(`выполняет, попытка ${current.attempt?.number ?? '?'}`);
    const dur = current.attempt?.activeMs ? fmtDuration(current.attempt.activeMs) : fmtSince(current.startedAt);
    if (dur) parts.push(dur);
    const tokens = fmtTokens(current.progress?.tokens);
    if (tokens) parts.push(`токены ${tokens}`);
    const tools = fmtCount(current.progress?.toolCalls);
    if (tools) parts.push(`вызовы инструментов: ${tools}`);
  } else if (snapshot.waiting?.some((w) => w.devId === taskId)) {
    parts.push('ждёт в очереди воркера');
  } else {
    const last = latestWorkerAttempt(snapshot.history?.filter((h) => h.devId === taskId) ?? []);
    if (last) {
      const presentation = workerAttemptPresentation(last, task);
      parts.push(`последняя попытка ${last.number} — ${presentation.label}`);
      if (last.error && presentation.outcome === 'failed') parts.push(last.error.slice(0, 80));
      else if (last.finishedAt) parts.push(timeAgo(last.finishedAt));
    } else if (status === 'queued') {
      parts.push('ещё не забрал задачу из очереди');
    }
  }
  if (!parts.length) return null;
  return (
    <p className={cx(styles.workerState, stale && styles.workerStale)}>
      Воркер: {parts.join(' · ')}
      {stale && ` (нет связи с воркером, снимок ${timeAgo(snapshot.publishedAt)})`}
    </p>
  );
}

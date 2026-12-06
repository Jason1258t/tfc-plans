import { docHeadings, matchSection } from '@tfc/pack-server/dev-refs';
import { useEffect, useRef, useState } from 'react';
import { MarkdownField } from '@/components/MarkdownField';
import { useNick } from '@/entities/user';
import { timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Input, Modal, confirmDialog } from '@/shared/ui';
import { DevError, devApi, type DevDoc } from '../model/api';
import { DevMarkdown } from './DevMarkdown';
import styles from './DevTaskDialog/DevTaskDialog.module.css';

/** План задачи разработки: просмотр markdown и правка целиком (последняя запись не затирает чужую — rev) */
export function DevDocDialog({
  id,
  section,
  onOpenRef,
  onClose,
}: {
  id: number;
  /** Раздел из ссылки doc:12#Раздел: прокрутить к нему */
  section?: string | null;
  onOpenRef: (ref: string) => void;
  onClose: () => void;
}) {
  const nick = useNick();
  const [doc, setDoc] = useState<DevDoc | null>(null);
  const [edit, setEdit] = useState<{ title: string; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    devApi.doc(id).then(
      (d) => {
        setDoc(d);
        if (!d.content) setEdit({ title: d.title, content: '' });
      },
      (e) => setError((e as Error).message),
    );
  }, [id]);

  const save = async () => {
    if (!doc || !edit) return;
    setBusy(true);
    setError(null);
    try {
      setDoc(await devApi.saveDoc(doc.id, doc.rev, edit, nick));
      setEdit(null);
    } catch (e) {
      setError(
        e instanceof DevError && e.status === 409
          ? 'План изменили, пока вы его правили. Скопируйте свой текст и откройте план заново.'
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  const view = useRef<HTMLDivElement>(null);
  const content = doc?.content;
  useEffect(() => {
    if (!section || !content) return;
    const headings = docHeadings(content);
    const hit = matchSection(headings, section)?.heading;
    if (hit) view.current?.querySelectorAll('h1, h2, h3, h4, h5, h6')[headings.indexOf(hit)]?.scrollIntoView();
  }, [section, content]);

  const dirty = !!doc && !!edit && (edit.title !== doc.title || edit.content !== (doc.content ?? ''));

  return (
    <Modal
      wide
      onClose={() => {
        if (!dirty) return onClose();
        void confirmDialog({
          title: 'Закрыть без сохранения?',
          text: 'Правки плана не сохранятся.',
          confirmText: 'Закрыть',
          danger: true,
        }).then((ok) => {
          if (ok) onClose();
        });
      }}
      title={doc ? (edit ? 'План' : doc.title) : 'План'}
      actions={
        doc &&
        !edit && (
          <Button size="sm" variant="ghost" onClick={() => setEdit({ title: doc.title, content: doc.content ?? '' })}>
            Изменить
          </Button>
        )
      }
      footer={
        doc && (
          <>
            <span className={styles.byline}>
              {doc.author} · изменён {timeAgo(doc.updatedAt)} · rev {doc.rev}
            </span>
            <span className="grow" />
            {edit && (
              <>
                <Button variant="ghost" onClick={() => setEdit(null)} disabled={busy}>
                  Отмена
                </Button>
                <Button variant="primary" onClick={save} disabled={busy || !dirty || !edit.title.trim()}>
                  {busy ? 'Сохраняю…' : 'Сохранить'}
                </Button>
              </>
            )}
          </>
        )
      }
    >
      {error && <ErrorBox>{error}</ErrorBox>}
      {!doc && !error && <p className={styles.muted}>Загружаю…</p>}
      {doc && edit && (
        <div className={styles.body}>
          <Input
            value={edit.title}
            onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            maxLength={300}
            aria-label="Название плана"
          />
          <MarkdownField
            rows={22}
            value={edit.content}
            onChange={(content) => setEdit({ ...edit, content })}
            placeholder="Markdown"
          />
        </div>
      )}
      {doc && !edit && (
        <div ref={view}>
          <DevMarkdown source={doc.content ?? ''} onOpenRef={onOpenRef} />
        </div>
      )}
    </Modal>
  );
}

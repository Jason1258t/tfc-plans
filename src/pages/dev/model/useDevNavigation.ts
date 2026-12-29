import { parseRef } from '@tfc/core/dev-refs';
import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { devApi } from './api';

type DevSection = 'tasks' | 'log' | 'crash' | 'stand' | 'daily-reports';

function devSection(params: URLSearchParams): DevSection {
  const section = params.get('section');
  if (section === 'log' || section === 'stand' || section === 'daily-reports') return section;
  return section === 'crash' || params.has('report') ? 'crash' : 'tasks';
}

/** Задача, документ и ссылки на пункты или журнал открываются по адресу, в том числе из MCP. */
export function useDevNavigation() {
  const [params, setParams] = useSearchParams();
  const section = devSection(params);
  const open = params.get('task');
  const setOpen = (id: number | 'new' | null) =>
    setParams(
      (p) => {
        p.delete('focus');
        if (id === null) p.delete('task');
        else p.set('task', String(id));
        return p;
      },
      { replace: id === null },
    );

  const openRef = (ref: string) =>
    setParams((p) => {
      p.set('ref', ref);
      return p;
    });
  const ref = params.get('ref');
  // Ошибка относится к текущему переходу и не должна оставаться при открытии другой задачи.
  const { state } = useLocation();
  const refError = typeof state?.refError === 'string' ? state.refError : null;
  useEffect(() => {
    if (!ref) return;
    const go = (target: string | ((p: URLSearchParams) => void)) =>
      setParams(
        (p) => {
          p.delete('ref');
          if (typeof target === 'function') target(p);
          return p;
        },
        { replace: true, state: typeof target === 'string' ? { refError: target } : null },
      );
    const leaveDoc = (p: URLSearchParams) => {
      p.delete('doc');
      p.delete('section');
    };
    const r = parseRef(ref);
    if (r?.type === 'task' || r?.type === 'check')
      go((p) => {
        leaveDoc(p);
        p.set('task', String(r.task));
        if (r.type === 'check') p.set('focus', `item-${r.num}`);
        else p.delete('focus');
      });
    else if (r?.type === 'doc')
      go((p) => {
        p.set('doc', String(r.doc));
        if (r.section) p.set('section', r.section);
        else p.delete('section');
      });
    else if (r?.type === 'note') {
      // Не открываем запоздавший ответ, если пользователь уже перешёл по другой ссылке.
      let active = true;
      devApi.noteTask(ref).then(
        (task) =>
          active &&
          go((p) => {
            leaveDoc(p);
            p.set('task', String(task));
            p.set('focus', `note-${r.note}`);
          }),
        (e: Error) => {
          if (active) go(`${ref}: ${e.message}`);
        },
      );
      return () => {
        active = false;
      };
    } else {
      go(`Не понял ссылку «${ref}»`);
    }
  }, [ref, setParams]);
  const docId = Number(params.get('doc')) || null;

  const closeDoc = () =>
    setParams(
      (p) => {
        p.delete('doc');
        p.delete('section');
        return p;
      },
      { replace: true },
    );
  const selectSection = (value: DevSection) => setParams(value === 'tasks' ? {} : { section: value });
  const selectReportKind = (kind: 'crash' | 'log' | 'stand') =>
    setParams(
      (p) => {
        p.set('section', kind);
        return p;
      },
      { replace: true },
    );

  return {
    section,
    selectSection,
    selectReportKind,
    open,
    setOpen,
    openRef,
    refError,
    docId,
    closeDoc,
    focus: params.get('focus'),
    docSection: params.get('section'),
    reportId: params.get('report'),
    dailyId: params.get('daily'),
  };
}

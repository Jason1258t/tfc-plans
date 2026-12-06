import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';

interface Point {
  x: number;
  y: number;
}
const POSITION_KEY = 'tfc:worker-card-position';
const desktop = () => window.matchMedia('(min-width: 1280px)');
const subscribe = (changed: () => void) => {
  const media = desktop();
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};

/** Перемещение только плавающей карточки; координаты сохраняются локально, в пределах окна. */
export function useWorkerCardDrag() {
  const floating = useSyncExternalStore(
    subscribe,
    () => desktop().matches,
    () => false,
  );
  const cardRef = useRef<HTMLElement>(null);
  const position = useRef<Point | null>(null);
  const userPlaced = useRef(false);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);

  const place = (point: Point) => {
    const card = cardRef.current;
    if (!card) return;
    const header = parseFloat(getComputedStyle(card).getPropertyValue('--header-h')) || 56;
    const x = Math.max(12, Math.min(point.x, window.innerWidth - card.offsetWidth - 12));
    const y = Math.max(header + 12, Math.min(point.y, window.innerHeight - card.offsetHeight - 12));
    position.current = { x, y };
    card.style.setProperty('--worker-left', `${x}px`);
    card.style.setProperty('--worker-top', `${y}px`);
  };
  const dock = () => {
    const card = cardRef.current;
    if (!card?.parentElement) return;
    const studio = card.parentElement.getBoundingClientRect();
    const style = getComputedStyle(card);
    const rail = parseFloat(style.getPropertyValue('--worker-rail'));
    const gap = parseFloat(style.getPropertyValue('--worker-gap'));
    place({ x: studio.left - rail - gap, y: studio.top });
  };
  const reset = () => {
    if (!floating) return;
    userPlaced.current = false;
    position.current = null;
    dock();
    try {
      localStorage.removeItem(POSITION_KEY);
    } catch {
      // Возврат на место работает и без доступа к хранилищу.
    }
  };
  const save = () => {
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(position.current));
    } catch {
      // При недоступном хранилище карточка всё равно перемещается в текущей вкладке.
    }
  };

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!floating || !card) return;
    if (!position.current) {
      try {
        const saved = JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null');
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
          position.current = saved;
          userPlaced.current = true;
        }
      } catch {
        // Повреждённые или недоступные настройки не мешают открыть карточку.
      }
    }
    const fit = () => {
      if (userPlaced.current && position.current) place(position.current);
      else dock();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
      drag.current = null;
      delete card.dataset.dragging;
    };
  }, [floating]);

  const finish = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    if (cardRef.current) delete cardRef.current.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (userPlaced.current) save();
  };

  return {
    cardRef,
    handle: {
      tabIndex: floating ? 0 : undefined,
      role: floating ? ('button' as const) : undefined,
      title: floating
        ? 'Перетащите за шапку или переместите стрелками. Двойной щелчок или Home — вернуть на место'
        : undefined,
      onDoubleClick: reset,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (!floating || event.button !== 0 || !event.isPrimary || !cardRef.current) return;
        event.preventDefault();
        const rect = cardRef.current.getBoundingClientRect();
        drag.current = { pointer: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.focus();
        cardRef.current.dataset.dragging = 'true';
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (!floating || drag.current?.pointer !== event.pointerId) return;
        userPlaced.current = true;
        place({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y });
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (!floating || !cardRef.current) return;
        if (['Home', 'Enter', ' '].includes(event.key)) {
          event.preventDefault();
          reset();
          return;
        }
        const delta: Record<string, Point> = {
          ArrowLeft: { x: -1, y: 0 },
          ArrowRight: { x: 1, y: 0 },
          ArrowUp: { x: 0, y: -1 },
          ArrowDown: { x: 0, y: 1 },
        };
        if (!delta[event.key]) return;
        event.preventDefault();
        const rect = cardRef.current.getBoundingClientRect();
        const step = event.shiftKey ? 40 : 10;
        userPlaced.current = true;
        place({ x: rect.left + delta[event.key].x * step, y: rect.top + delta[event.key].y * step });
        save();
      },
    },
  };
}

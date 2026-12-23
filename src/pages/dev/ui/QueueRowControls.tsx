import type { DragEventHandler } from 'react';
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, GripVertical, X } from 'lucide-react';
import { Button } from '@/shared/ui';
import styles from './ServiceQueue.module.css';

interface Props {
  title: string;
  canMove: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canWithdraw: boolean;
  onFirst: () => void;
  onLast: () => void;
  onUp: () => void;
  onDown: () => void;
  onWithdraw: () => void;
  onDragStart: DragEventHandler<HTMLSpanElement>;
  onDragEnd: DragEventHandler<HTMLSpanElement>;
}
export function QueueRowControls(p: Props) {
  return (
    <div className={styles.actions}>
      <span
        className={styles.grip}
        draggable={p.canMove}
        aria-hidden="true"
        onDragStart={p.onDragStart}
        onDragEnd={p.onDragEnd}
      >
        <GripVertical size={18} />
      </span>
      <Button size="sm" disabled={!p.canMove || !p.canMoveUp} aria-label={'В начало: ' + p.title} onClick={p.onFirst}>
        <ArrowUpToLine size={16} />
      </Button>
      <Button size="sm" disabled={!p.canMove || !p.canMoveUp} aria-label={'Выше: ' + p.title} onClick={p.onUp}>
        <ArrowUp size={16} />
      </Button>
      <Button size="sm" disabled={!p.canMove || !p.canMoveDown} aria-label={'Ниже: ' + p.title} onClick={p.onDown}>
        <ArrowDown size={16} />
      </Button>
      <Button size="sm" disabled={!p.canMove || !p.canMoveDown} aria-label={'В конец: ' + p.title} onClick={p.onLast}>
        <ArrowDownToLine size={16} />
      </Button>
      <Button size="sm" disabled={!p.canWithdraw} aria-label={'Снять с очереди: ' + p.title} onClick={p.onWithdraw}>
        <X size={16} /> Снять
      </Button>
    </div>
  );
}

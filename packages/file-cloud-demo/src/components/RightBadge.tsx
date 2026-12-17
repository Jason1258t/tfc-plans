/** Права доступа. */
export type Right = 'read' | 'write' | 'delete';

const RIGHT_LABEL: Record<Right, string> = {
  read: 'Чтение',
  write: 'Запись',
  delete: 'Удаление',
};

const RIGHT_COLOR: Record<Right, string> = {
  read: '#10b981',
  write: '#3b82f6',
  delete: '#ef4444',
};

interface RightBadgeProps {
  right: Right;
  granted: boolean;
}

/** Плоская кнопка-подсказка с правом доступа: зелёное — есть, серое — нет. */
export function RightBadge({ right, granted }: RightBadgeProps) {
  const color = granted ? RIGHT_COLOR[right] : '#9ca3af';
  const label = granted ? RIGHT_LABEL[right] : 'нет ' + RIGHT_LABEL[right];
  return (
    <span
      title={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 10,
        background: granted ? color + '15' : '#e5e7eb',
        color,
        fontSize: 11,
        fontWeight: 600,
        border: granted ? `1px solid ${color}40` : '1px solid transparent',
      }}
    >
      {granted ? '✓' : '✗'} {label}
    </span>
  );
}

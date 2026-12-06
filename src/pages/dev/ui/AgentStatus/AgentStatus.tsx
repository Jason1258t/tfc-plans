import { DotMatrix } from '@/shared/ui/DotMatrix';
import styles from './AgentStatus.module.css';

/** Капсула реального действия агента: анимации Agent status из Dots Engine, без демонстрационного таймера. */
export function AgentStatus({
  active,
  status,
  label,
  tool,
}: {
  active: boolean;
  status?: string;
  label: string;
  tool?: { name?: string; title?: string };
}) {
  const toolKinds = {
    read: 'reading',
    read_file: 'reading',
    cat: 'reading',
    grep: 'searching',
    glob: 'searching',
    find: 'searching',
    search: 'searching',
    websearch: 'searching',
    write: 'writing',
    edit: 'writing',
    apply_patch: 'writing',
  } as const;
  const kind = !active
    ? 'waiting'
    : status === 'tool'
      ? (toolKinds[tool?.name as keyof typeof toolKinds] ?? 'tool')
      : status === 'reasoning'
        ? 'reasoning'
        : status === 'generating'
          ? 'writing'
          : 'thinking';
  const patterns = {
    waiting: 'breathe',
    tool: 'spinner',
    reasoning: 'orbit',
    writing: 'typing',
    thinking: 'metaballs',
    reading: 'scan',
    searching: 'radar',
  } as const;
  const verbs = { reading: 'Читает', searching: 'Ищет', writing: 'Изменяет', tool: 'Выполняет' };
  const shown =
    active && status === 'tool' && tool?.title ? `${verbs[kind as keyof typeof verbs] ?? label}: ${tool.title}` : label;
  return (
    <span className={styles.pill} data-kind={kind} data-active={active}>
      <DotMatrix active={active} pattern={patterns[kind]} lattice="circle" grid={5} />
      <span>{shown}</span>
    </span>
  );
}

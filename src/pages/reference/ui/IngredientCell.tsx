import { ItemIcon, itemName, type ItemIndex } from '@/shared/pack-data';
import shell from '../ReferenceShell.module.css';

export function IngredientCell({
  ids,
  label,
  items,
}: {
  ids: string[];
  label: string | null;
  items: ItemIndex | null;
}) {
  const first = ids[0];
  return (
    <div className={shell.ing}>
      {first ? <ItemIcon id={first} size={24} /> : <span className={shell.ingBlank} />}
      <div className={shell.ingName}>
        <span>{first ? itemName(items?.byId.get(first), first) : (label ?? '?')}</span>
        {ids.length > 1 && (
          <span className="faint small" title={ids.map((i) => itemName(items?.byId.get(i), i)).join(', ')}>
            {label?.startsWith('#') ? `${label} · ` : ''}ещё {ids.length - 1}
          </span>
        )}
      </div>
    </div>
  );
}

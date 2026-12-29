import { Search } from 'lucide-react';
import { cx } from '@/shared/lib';
import shell from '../ReferenceShell.module.css';

export function ReferenceSearch({
  query,
  onChange,
  placeholder,
}: {
  query: string;
  onChange: (query: string) => void;
  placeholder: string;
}) {
  return (
    <label className={cx(shell.search, 'grow')} data-tour="ref-search">
      <Search size={15} className="faint" />
      <input placeholder={placeholder} value={query} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

import { useRef, useState, type ChangeEvent, type DragEventHandler } from 'react';

/** Когда галерея и список вложены в FileZone, файлы принимает только внешнее поле. */
export function useFilePicker(onAdd: (files: File[]) => void, { disabled = false, stopDrop = false } = {}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onDragOver: DragEventHandler<HTMLDivElement> = (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setDragging(true);
  };
  const onDragLeave: DragEventHandler<HTMLDivElement> = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const onDrop: DragEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    if (stopDrop) e.stopPropagation();
    setDragging(false);
    if (e.dataTransfer.files.length) onAdd([...e.dataTransfer.files]);
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) onAdd([...e.target.files]);
    e.target.value = '';
  };
  return {
    dragging: !disabled && dragging,
    dropProps: disabled ? {} : { onDragOver, onDragLeave, onDrop },
    inputProps: { ref: inputRef, type: 'file', multiple: true, hidden: true, onChange },
    choose: () => inputRef.current?.click(),
  };
}

import type { WorkerSnapshot } from './api';

/** Уже принятую задачу не считаем ожидающей: подготовка окружения предшествует статусу doing на сайте. */
export function queuesMatch(snapshot: WorkerSnapshot, queue: number[] | null): boolean {
  if (queue === null) return false;
  const expected = queue.filter((id) => id !== snapshot.current?.devId);
  const waiting = snapshot.waiting ?? [];
  return waiting.length === expected.length && waiting.every((entry, i) => entry.devId === expected[i]);
}

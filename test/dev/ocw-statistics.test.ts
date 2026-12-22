import { it, expect, vi, afterEach } from 'vitest';
import { statisticsReader, type StatisticsFrame } from '../../src/pages/dev/model/workerStatistics';
import type { WorkerSnapshot } from '../../src/pages/dev/model/api';
const snapshot = (workerEpoch = 1) =>
  ({ workerEpoch, statisticsProtocol: 'statistics-v1', stateVersion: 5, publishedAt: 100 }) as WorkerSnapshot;
const frame = (streamId: string, seq: number, workerEpoch = 1) => ({
  workerEpoch,
  cursor: { streamId, seq, eventId: 'id' },
  occurredAt: 200 + seq,
  stats: [],
  qualityCases: [streamId],
});
afterEach(() => {
  vi.useRealTimers();
});
it('сравнивает номера только в одном потоке и не меняет свежесть управления', async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockResolvedValueOnce(frame('a', 4))
    .mockResolvedValueOnce(frame('a', 3))
    .mockResolvedValueOnce(frame('b', 1))
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce({ status: 409 })
    .mockResolvedValueOnce(null);
  const reader = statisticsReader(read, vi.fn());
  const s = snapshot();
  reader.update(s, true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(reader.attach(s)).toMatchObject({ statisticsAt: 204, publishedAt: 100, stateVersion: 5 });
  await vi.advanceTimersByTimeAsync(60000);
  expect(reader.attach(s)).toMatchObject({ qualityCases: ['b'], statisticsAt: 201 });
  await vi.advanceTimersByTimeAsync(60000);
  expect(reader.attach(s)).toMatchObject({ statisticsFailed: true, statisticsAt: 201 });
  await vi.advanceTimersByTimeAsync(10000);
  expect(reader.attach(s)).toMatchObject({ statisticsFailed: true, statisticsAt: undefined });
  await vi.advanceTimersByTimeAsync(10000);
  expect(reader.attach(s)).toMatchObject({ statisticsFailed: false, statisticsAt: undefined, stats: [] });
  reader.stop();
});
it('отменяет зависший запрос при смене эпохи, игнорирует поздний ответ и отключается без маркера', async () => {
  vi.useFakeTimers();
  const pending = Promise.withResolvers<StatisticsFrame>();
  const read = vi
    .fn()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(frame('a', 1, 1))
    .mockResolvedValueOnce(frame('b', 1, 2));
  const reader = statisticsReader(read, vi.fn());
  const inline = { ...snapshot(), statisticsProtocol: undefined };
  reader.update(inline, true);
  expect(reader.attach(inline)).toBe(inline);
  reader.update(snapshot(), true);
  reader.update(snapshot(), true);
  expect(read).toHaveBeenCalledTimes(1);
  reader.update(snapshot(2), true);
  expect(read.mock.calls[0][1].aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(reader.attach(snapshot(2)).statisticsAt).toBeUndefined();
  await vi.advanceTimersByTimeAsync(10000);
  pending.resolve(frame('a', 99));
  await vi.advanceTimersByTimeAsync(0);
  expect(reader.attach(snapshot(2)).qualityCases).toEqual(['b']);
  reader.update(inline, true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(read).toHaveBeenCalledTimes(3);
});

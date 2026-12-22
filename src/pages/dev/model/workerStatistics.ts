import type { WorkerSnapshot } from './api';

export interface StatisticsFrame extends Pick<WorkerSnapshot, 'stats' | 'passiveStats' | 'qualityCases'> {
  workerEpoch: number;
  cursor: { streamId: string; seq: number; eventId: string };
  occurredAt: number | string;
}

type Read = (epoch: number, signal: AbortSignal) => Promise<StatisticsFrame | null>;

/** Свой курсор и таймер. Не публикует снимки управления и не продлевает их свежесть. */
export function statisticsReader(read: Read, notify: () => void) {
  let epoch: number | undefined;
  let frame: StatisticsFrame | undefined;
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failed = false;
  function stop() {
    request?.abort();
    request = undefined;
    clearTimeout(timer);
    timer = undefined;
  }
  async function poll(current: number) {
    const controller = new AbortController();
    request = controller;
    try {
      const next = await read(current, controller.signal);
      if (controller !== request) return;
      if (next) {
        const c = next.cursor;
        if (
          next.workerEpoch !== current ||
          !c?.streamId ||
          !c.eventId ||
          !Number.isSafeInteger(c.seq) ||
          c.seq < 1 ||
          !Array.isArray(next.stats) ||
          next.stats.some((row) => typeof row?.model !== 'string') ||
          (next.passiveStats &&
            (!Array.isArray(next.passiveStats.rows) || !Array.isArray(next.passiveStats.windows))) ||
          (typeof next.occurredAt !== 'number' && typeof next.occurredAt !== 'string') ||
          !Number.isFinite(new Date(next.occurredAt).getTime())
        )
          throw new Error('Некорректная статистика');
        if (!frame || frame.cursor.streamId !== c.streamId || c.seq > frame.cursor.seq) frame = next;
      } else frame = undefined;
      failed = false;
    } catch (error) {
      if (controller !== request) return;
      if ((error as { status?: number })?.status === 409) frame = undefined;
      failed = true;
    }
    request = undefined;
    timer = setTimeout(() => void poll(current), failed || !frame ? 10000 : 60000);
    notify();
  }
  return {
    stop,
    update(snapshot: WorkerSnapshot | null, active: boolean) {
      const next = snapshot?.statisticsProtocol === 'statistics-v1' ? snapshot.workerEpoch : undefined;
      if (next !== epoch) {
        stop();
        epoch = next;
        frame = undefined;
        failed = false;
      }
      if (!active) stop();
      else if (epoch && !request && !timer) void poll(epoch);
    },
    attach(snapshot: WorkerSnapshot): WorkerSnapshot {
      if (!epoch || snapshot.workerEpoch !== epoch || snapshot.statisticsProtocol !== 'statistics-v1') return snapshot;
      return {
        ...snapshot,
        stats: frame?.stats ?? [],
        passiveStats: frame?.passiveStats,
        qualityCases: frame?.qualityCases,
        statisticsAt: frame?.occurredAt,
        statisticsFailed: failed,
      };
    },
  };
}

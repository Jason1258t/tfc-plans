import { describe, expect, it } from 'vitest';
import { speedProbeDisplay } from '../../src/pages/dev/model/speedProbe';

const at = 1_798_000_000_000;
const main = {
  schemaVersion: 1,
  kind: 'speed-probe',
  executorId: 'main',
  provider: 'nvidia',
  requestedModel: 'owner/requested',
  actualModel: 'owner/actual',
  measuredAt: at,
  outcome: 'completed',
  ttftMs: 214,
  firstAnswerMs: 480,
  durationMs: 1600,
  decodeTps: 51.3,
  endToEndTps: 29.8,
  usageSemantics: 'estimated',
};

describe('scope and facts of worker stream speed samples', () => {
  it('distinguishes loading, absent protocol, and explicit not-run without deriving from totals', () => {
    expect(speedProbeDisplay(undefined, { loading: true }).map((slot) => slot.state)).toEqual(['loading', 'loading']);
    expect(speedProbeDisplay({ models: [main], stats: [main] }).map((slot) => slot.state)).toEqual([
      'unavailable',
      'unavailable',
    ]);
    expect(speedProbeDisplay({ latestByExecutor: { main: null } }).map((slot) => slot.state)).toEqual([
      'not-run',
      'unavailable',
    ]);
  });

  it('keeps timing and separate provider/executor even if requested models share an id', () => {
    const [mainSlot, freeSlot] = speedProbeDisplay(
      {
        latestByExecutor: {
          main,
          freellmapi: {
            ...main,
            executorId: 'freellmapi',
            provider: 'freellmapi',
            actualModel: null,
            outcome: 'failed',
            errorClass: 'rate-limited',
            httpStatus: 429,
          },
        },
        byExecutor: { main: { ttlMs: 100 }, freellmapi: { ttlMs: 1000 } },
      },
      { now: at + 200 },
    );
    expect(mainSlot).toMatchObject({
      state: 'measured',
      stale: true,
      sample: {
        requestedModel: 'owner/requested',
        actualModel: 'owner/actual',
        ttftMs: 214,
        firstAnswerMs: 480,
        decodeTps: 51.3,
        endToEndTps: 29.8,
      },
    });
    expect(freeSlot).toMatchObject({
      state: 'failed',
      stale: false,
      sample: { actualModel: null, upstreamGateway: null, httpStatus: 429, decodeTps: null, endToEndTps: null },
    });
  });

  it('rejects crossed, live and quality records; leaves partial speed samples partial', () => {
    for (const data of [
      { ...main, kind: 'benchmark' },
      { ...main, kind: 'live' },
      { ...main, provider: 'freellmapi' },
    ]) {
      expect(
        speedProbeDisplay({ latestByExecutor: { main: data, freellmapi: main } }).map((slot) => slot.state),
      ).toEqual(['unavailable', 'unavailable']);
    }
    const [partial] = speedProbeDisplay({
      latestByExecutor: { main: { ...main, ttftMs: 0, firstAnswerMs: null, decodeTps: 0, endToEndTps: '19' } },
    });
    expect(partial).toMatchObject({
      state: 'incomplete',
      sample: { ttftMs: 0, firstAnswerMs: null, decodeTps: null, endToEndTps: null },
    });
  });
});

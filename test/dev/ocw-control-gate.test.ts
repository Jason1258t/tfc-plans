import { expect, it, vi } from 'vitest';
import { createControlGate } from '../../src/pages/dev/model/controlGate';
it('не блокирует обычный конфликт и не принимает запрет другого канала', () => {
  for (const direct of [true, false]) {
    const gate = createControlGate(direct);
    for (const code of [undefined, 'stale_epoch', 'conflict', direct ? 'OCW_LEGACY_CLOSED' : 'OCW_DIRECT_CLOSED'])
      expect(gate.reject(code)).toBeNull();
    expect(gate.rejection(0, true)).toBeNull();
  }
});
it('после отката отвергает и старый GET, и отложенную отправку', () => {
  const gate = createControlGate(false);
  const start = gate.generation();
  gate.reject('OCW_LEGACY_CLOSED');
  expect(gate.rejection(gate.generation(), true)).toBeTruthy();
  expect(gate.rejection(gate.generation(), false)).toBeNull();
  gate.reject('OCW_LEGACY_NOT_READY');
  gate.acceptSnapshot();
  expect(gate.rejection(start, false)).toBeTruthy();
  expect(gate.rejection(start, true)).toBeTruthy();
  expect(gate.rejection(gate.generation(), true)).toBeNull();
});
it('прямой запрет переживает новые снимки и не рассылается повторно', () => {
  const channel = { postMessage: vi.fn() } as unknown as BroadcastChannel;
  const gate = createControlGate(true, channel);
  gate.reject('OCW_DIRECT_CLOSED');
  gate.acceptSnapshot();
  gate.reject('OCW_DIRECT_CLOSED');
  expect(channel.postMessage).toHaveBeenCalledTimes(1);
  expect(gate.rejection(gate.generation(), true)).toBeTruthy();
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';

/** Used in both browser and Pack processes, prior to enabling any test-only capabilities. */
export async function assertLoopbackOnly() {
  assert.equal(process.platform, 'linux', 'Полная приёмка требует изолированный Linux runner');
  assert.notEqual(process.getuid(), 0, 'Приёмка не должна работать от root');
  const hostNamespace = process.env.TFC_ACCEPTANCE_HOST_NETNS;
  assert.match(hostNamespace ?? '', /^net:\[\d+\]$/, 'Launcher не передал исходный network namespace');
  const networkNamespace = await fs.readlink('/proc/self/ns/net');
  assert.notEqual(networkNamespace, hostNamespace, 'Network namespace не изолирован');
  const interfaces = JSON.parse(execFileSync('ip', ['-j', 'address'], { encoding: 'utf8' }));
  assert.ok(interfaces.length === 1 && interfaces[0].ifname === 'lo', 'Нужен network namespace только с loopback');
  for (const family of ['-4', '-6']) {
    const routes = JSON.parse(
      execFileSync('ip', [family, '-j', 'route', 'show', 'table', 'all'], { encoding: 'utf8' }),
    );
    assert.ok(
      routes.every((route) => route.dev === 'lo' && !route.gateway && route.dst !== 'default'),
      'В изолированном namespace есть внешний маршрут',
    );
  }
  return { hostNamespace, networkNamespace };
}

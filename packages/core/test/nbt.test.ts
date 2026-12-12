import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readNbt, writeNbt, writeNbtRaw, type NbtRoot, type Tag, T } from '../src/nbt.ts';

const compound = (entries: [string, Tag][]): NbtRoot => ({
  name: 'root',
  value: new Map(entries),
});

function tagValue(actual: Tag, expected: Tag) {
  assert.strictEqual(actual.type, expected.type);
  if (
    expected.type === T.Long ||
    expected.type === T.Int ||
    expected.type === T.Byte ||
    expected.type === T.Short ||
    expected.type === T.Float ||
    expected.type === T.Double
  ) {
    assert.strictEqual(actual.value, expected.value);
  } else if (expected.type === T.String) {
    assert.strictEqual(actual.value, expected.value);
  } else if (expected.type === T.ByteArray) {
    assert.deepStrictEqual([...actual.value], [...expected.value]);
  } else if (expected.type === T.IntArray) {
    assert.deepStrictEqual([...actual.value], [...expected.value]);
  } else if (expected.type === T.LongArray) {
    assert.deepStrictEqual([...(actual.value as unknown as bigint[])], [...(expected.value as unknown as bigint[])]);
  } else if (expected.type === T.List) {
    assert.strictEqual(actual.elemType, expected.elemType);
    assert.strictEqual(actual.value.length, expected.value.length);
    for (let i = 0; i < actual.value.length; i++) tagValue(actual.value[i], expected.value[i]);
  } else if (expected.type === T.Compound) {
    assert.strictEqual(actual.value.size, expected.value.size);
    for (const [k, v] of expected.value) tagValue(actual.value.get(k)!, v);
  }
}

describe('readNbt / writeNbtRaw (круговая поездка, без gzip)', () => {
  it('простой compound: строка, int, long, byte, double, float', async () => {
    const root: NbtRoot = compound([
      ['name', { type: T.String, value: 'Тяжёлый литой медный cualquier' }],
      ['count', { type: T.Int, value: 42 }],
      ['big', { type: T.Long, value: 123456789012345n }],
      ['flag', { type: T.Byte, value: 1 }],
      ['weight', { type: T.Double, value: 3.14159265358979 }],
      ['temp', { type: T.Float, value: 2.5 }],
    ]);
    const bytes = writeNbtRaw(root);
    const parsed = await readNbt(bytes);
    assert.strictEqual(parsed.root.name, 'root');
    assert.strictEqual(parsed.gzipped, false);
    tagValue(parsed.root.value.get('name')!, { type: T.String, value: 'Тяжёлый литой медный cualquier' });
    tagValue(parsed.root.value.get('count')!, { type: T.Int, value: 42 });
    tagValue(parsed.root.value.get('big')!, { type: T.Long, value: 123456789012345n });
    tagValue(parsed.root.value.get('flag')!, { type: T.Byte, value: 1 });
    tagValue(parsed.root.value.get('weight')!, { type: T.Double, value: 3.14159265358979 });
    tagValue(parsed.root.value.get('temp')!, { type: T.Float, value: 2.5 });
  });
  it('вложенный compound и список', async () => {
    const root: NbtRoot = compound([
      ['nested', { type: T.Compound, value: new Map([['inner', { type: T.Int, value: 7 }]]) }],
      [
        'list',
        {
          type: T.List,
          elemType: T.Int,
          value: [
            { type: T.Int, value: 1 },
            { type: T.Int, value: 2 },
          ],
        },
      ],
    ]);
    const parsed = await readNbt(writeNbtRaw(root));
    tagValue(parsed.root.value.get('nested')!, {
      type: T.Compound,
      value: new Map([['inner', { type: T.Int, value: 7 }]]),
    });
    tagValue(parsed.root.value.get('list')!, {
      type: T.List,
      elemType: T.Int,
      value: [
        { type: T.Int, value: 1 },
        { type: T.Int, value: 2 },
      ],
    });
  });
  it('массивы байт/интов/лонгов', async () => {
    const root: NbtRoot = compound([
      ['ba', { type: T.ByteArray, value: new Int8Array([1, -2, 3]) }],
      ['ia', { type: T.IntArray, value: new Int32Array([100, -200]) }],
      ['la', { type: T.LongArray, value: new BigInt64Array([1000000000000n, -2000000000000n]) }],
    ]);
    const parsed = await readNbt(writeNbtRaw(root));
    tagValue(parsed.root.value.get('ba')!, { type: T.ByteArray, value: new Int8Array([1, -2, 3]) });
    tagValue(parsed.root.value.get('ia')!, { type: T.IntArray, value: new Int32Array([100, -200]) });
    tagValue(parsed.root.value.get('la')!, {
      type: T.LongArray,
      value: new BigInt64Array([1000000000000n, -2000000000000n]),
    });
  });
});

describe('writeNbt (с gzip) + readNbt', () => {
  it('gzip-развёртка читает то же, что записала', async () => {
    const root: NbtRoot = compound([['data', { type: T.String, value: 'сжатый нобт с кириллицей' }]]);
    const gz = await writeNbt(root, true);
    const parsed = await readNbt(gz);
    assert.strictEqual(parsed.gzipped, true);
    tagValue(parsed.root.value.get('data')!, { type: T.String, value: 'сжатый нобт с кириллицей' });
  });
  it('не-gzip вход не ломается', async () => {
    const root: NbtRoot = compound([['plain', { type: T.Byte, value: 5 }]]);
    const raw = writeNbtRaw(root);
    const parsed = await readNbt(raw);
    assert.strictEqual(parsed.gzipped, false);
    tagValue(parsed.root.value.get('plain')!, { type: T.Byte, value: 5 });
  });
  it('корень не compound — ошибка', async () => {
    const bytes = new Uint8Array([T.String, 0, 0]);
    await assert.rejects(() => readNbt(bytes), /корень не compound/);
  });
});

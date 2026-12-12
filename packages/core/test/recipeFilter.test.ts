import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchFilter, filterKeys, filterToJs, type KjsFilter, type FilterTarget } from '../src/recipeFilter.ts';

const t = (
  id: string,
  type = 'tfc:crafting',
  group?: string,
  inputs: string[] = [],
  outputs: string[] = [],
): FilterTarget =>
  Object.fromEntries([
    ['id', id],
    ['type', type],
    ...(group ? [['group', group]] : []),
    ['inputs', inputs],
    ['outputs', outputs],
  ]) as FilterTarget;

describe('matchFilter', () => {
  it('строка "*" подходит любому рецепту', () => {
    assert.strictEqual(matchFilter('*', t('anything:id')), true);
  });
  it('строка "-" ничему не подходит', () => {
    assert.strictEqual(matchFilter('-', t('anything:id')), false);
  });
  it('точный id совпадает', () => {
    assert.strictEqual(matchFilter('tfc:recipe/x', t('tfc:recipe/x')), true);
    assert.strictEqual(matchFilter('tfc:recipe/y', t('tfc:recipe/x')), false);
  });
  it('id без пробела пространства имён дополняется minecraft:', () => {
    assert.strictEqual(matchFilter('stone', t('minecraft:stone')), true);
    assert.strictEqual(matchFilter('stone', t('tfc:stone')), false);
  });
  it('регулярное выражение по id', () => {
    assert.strictEqual(matchFilter({ $re: '^tfc:', $flags: '' }, t('tfc:foo')), true);
    assert.strictEqual(matchFilter({ $re: '^vanilla:', $flags: '' }, t('tfc:foo')), false);
  });
  it('невалидная регулярка даёт null, а не ошибку', () => {
    assert.strictEqual(matchFilter({ $re: '[', $flags: '' }, t('tfc:foo')), null);
  });
  it('массив — ИЛИ по id', () => {
    assert.strictEqual(matchFilter(['tfc:a', 'tfc:b'], t('tfc:a')), true);
    assert.strictEqual(matchFilter(['tfc:a', 'tfc:b'], t('vanilla:c')), false);
  });
  it('объект — И по ключам id и type', () => {
    assert.strictEqual(matchFilter({ id: 'tfc:x', type: 'tfc:y' }, t('tfc:x', 'tfc:y')), true);
    assert.strictEqual(matchFilter({ id: 'tfc:x', type: 'other' }, t('tfc:x', 'tfc:y')), false);
  });
  it('mod по префиксу id', () => {
    assert.strictEqual(matchFilter({ mod: 'tfc' }, t('tfc:foo')), true);
    assert.strictEqual(matchFilter({ mod: 'vanilla' }, t('tfc:foo')), false);
  });
  it('group совпадает точно', () => {
    assert.strictEqual(matchFilter({ group: 'g' }, t('x', 't', 'g')), true);
    assert.strictEqual(matchFilter({ group: 'g' }, t('x', 't', 'h')), false);
  });
  it('input — точный предмет и тег', () => {
    assert.strictEqual(matchFilter({ input: 'tfc:item' }, t('x', 't', '', ['tfc:item'])), true);
    assert.strictEqual(matchFilter({ input: '#c:tag' }, t('x', 't', '', ['#c:tag'])), true);
    assert.strictEqual(matchFilter({ input: 'tfc:item' }, t('x', 't', '', ['vanilla:other'])), false);
  });
  it('input с количеством "4x" stripping (refсы уже без количества от recipeRefs)', () => {
    assert.strictEqual(matchFilter({ input: '4x tfc:item' }, t('x', 't', '', ['tfc:item'])), true);
    assert.strictEqual(matchFilter({ input: '4x tfc:item' }, t('x', 't', '', ['vanilla:other'])), false);
  });
  it('input по регулярке пропускает теги', () => {
    assert.strictEqual(matchFilter({ input: { $re: 'tfc', $flags: '' } }, t('x', 't', '', ['tfc:item'])), true);
    assert.strictEqual(matchFilter({ input: { $re: 'tfc', $flags: '' } }, t('x', 't', '', ['#c:tfc'])), false);
  });
  it('not инвертирует', () => {
    assert.strictEqual(matchFilter({ not: { id: 'tfc:x' } }, t('tfc:y')), true);
    assert.strictEqual(matchFilter({ not: { id: 'tfc:x' } }, t('tfc:x')), false);
  });
  it('or по массиву фильтров', () => {
    assert.strictEqual(matchFilter({ or: [{ id: 'tfc:a' }, { id: 'tfc:b' }] }, t('tfc:b')), true);
    assert.strictEqual(matchFilter({ or: [{ id: 'tfc:a' }, { id: 'tfc:b' }] }, t('tfc:c')), false);
  });
  it('неизвестное значение $unknown даёт null', () => {
    assert.strictEqual(matchFilter({ $unknown: 'fn' }, t('anything')), null);
    assert.strictEqual(matchFilter({ $fn: true }, t('anything')), null);
  });
  it('неизвестный ключ не сужает фильтр', () => {
    assert.strictEqual(matchFilter({ weird: 'x' } as KjsFilter, t('anything')), true);
  });
});

describe('filterKeys', () => {
  it('строка/регэксп → ключ id', () => {
    assert.deepStrictEqual(filterKeys('*'), ['id']);
    assert.deepStrictEqual(filterKeys({ $re: 'x', $flags: '' }), ['id']);
  });
  it('массив — объединение ключей', () => {
    assert.deepStrictEqual(filterKeys([{ id: 'a' }, { type: 'b' }] as KjsFilter), ['id', 'type']);
  });
  it('объект — его ключи', () => {
    assert.deepStrictEqual(filterKeys({ id: 'a', mod: 'tfc' }), ['id', 'mod']);
  });
  it('$unknown → "?"', () => {
    assert.deepStrictEqual(filterKeys({ $unknown: 'x' }), ['?']);
  });
});

describe('filterToJs', () => {
  it('строка с экранированием', () => {
    assert.strictEqual(filterToJs("it's"), "'it\\'s'");
  });
  it('регулярка с флагами', () => {
    assert.strictEqual(filterToJs({ $re: '^a', $flags: 'i' }), '/^a/i');
  });
  it('массив', () => {
    assert.strictEqual(filterToJs(['a', 'b']), "['a', 'b']");
  });
  it('объект', () => {
    assert.strictEqual(filterToJs({ id: 'x', mod: 'tfc' }), "{ id: 'x', mod: 'tfc' }");
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recipeRefs } from '../src/recipeRefs.ts';

describe('recipeRefs (строках/тегах/количестве)', () => {
  it('один предмет попадает в входы', () => {
    assert.deepStrictEqual(recipeRefs('tfc:copper_ingot'), { inputs: ['tfc:copper_ingot'], outputs: [] });
  });
  it('количество "4x" удаляется', () => {
    assert.deepStrictEqual(recipeRefs('4x tfc:copper_ingot'), { inputs: ['tfc:copper_ingot'], outputs: [] });
  });
  it('тег с "#" сохраняется с решёткой', () => {
    assert.deepStrictEqual(recipeRefs('#c:ores/copper'), { inputs: ['#c:ores/copper'], outputs: [] });
  });
  it('тег с количеством "2x #c:tag"', () => {
    assert.deepStrictEqual(recipeRefs('2x #c:ores/copper'), { inputs: ['#c:ores/copper'], outputs: [] });
  });
  it('массив строк — все в входы', () => {
    assert.deepStrictEqual(recipeRefs(['tfc:a', 'tfc:b']), { inputs: ['tfc:a', 'tfc:b'], outputs: [] });
  });
});

describe('recipeRefs (входы/выходы по ключам)', () => {
  it('result и output — выходы', () => {
    assert.deepStrictEqual(recipeRefs({ result: 'tfc:out', output: 'tfc:out2' }), {
      inputs: [],
      outputs: ['tfc:out', 'tfc:out2'],
    });
  });
  it('transitional — выходы', () => {
    assert.deepStrictEqual(recipeRefs({ transitional: 'tfc:x' }), { inputs: [], outputs: ['tfc:x'] });
  });
  it('ингредиенты — входы', () => {
    assert.deepStrictEqual(recipeRefs({ ingredients: ['tfc:a', 'tfc:b'] }), {
      inputs: ['tfc:a', 'tfc:b'],
      outputs: [],
    });
  });
  it('вложенный объект: входы и выходы вместе', () => {
    assert.deepStrictEqual(recipeRefs({ input: 'tfc:in', result: 'tfc:out' }), {
      inputs: ['tfc:in'],
      outputs: ['tfc:out'],
    });
  });
  it('пустой рецепт — пустые наборы', () => {
    assert.deepStrictEqual(recipeRefs({}), { inputs: [], outputs: [] });
    assert.deepStrictEqual(recipeRefs(null), { inputs: [], outputs: [] });
    assert.deepStrictEqual(recipeRefs(42), { inputs: [], outputs: [] });
  });
});

describe('recipeRefs (служебные ключи и условия)', () => {
  it('NON_ITEM_KEYS не собираются как предметы', () => {
    assert.deepStrictEqual(recipeRefs({ type: 'tfc:crafting', mode: 'mix', group: 'g', sound: 's', texture: 't' }), {
      inputs: [],
      outputs: [],
    });
  });
  it('conditions / rules / operations пропускаются', () => {
    assert.deepStrictEqual(recipeRefs({ conditions: [{ type: 'tfc:temp', item: 'tfc:should_not_appear' }] }), {
      inputs: [],
      outputs: [],
    });
  });
  it('ключ "tag" помечает тег даже без "#" в строке', () => {
    assert.deepStrictEqual(recipeRefs({ tag: 'c:ores/copper' }), { inputs: ['#c:ores/copper'], outputs: [] });
  });
  it('ключ "fluid_tag" помечает тег жидкости', () => {
    assert.deepStrictEqual(recipeRefs({ fluidTag: 'tfc:oil' }), { inputs: ['#tfc:oil'], outputs: [] });
  });
});

describe('регрессия: парсинг с количеством и тегом (fix в 70078eea)', () => {
  it("'4x tfc:copper_ingot» распознаётся как предмет tfc:copper_ingot", () => {
    assert.deepStrictEqual(recipeRefs({ ingredient: '4x tfc:copper_ingot' }), {
      inputs: ['tfc:copper_ingot'],
      outputs: [],
    });
  });
  it("'#c:ores/copper» распознаётся как тег #c:ores/copper", () => {
    assert.deepStrictEqual(recipeRefs({ ingredient: '#c:ores/copper' }), { inputs: ['#c:ores/copper'], outputs: [] });
  });
  it('смешанные входы: предмет, тег, количество', () => {
    assert.deepStrictEqual(recipeRefs({ ingredients: ['4x tfc:a', '#c:t', 'tfc:b'] }), {
      inputs: ['tfc:a', '#c:t', 'tfc:b'],
      outputs: [],
    });
  });
});

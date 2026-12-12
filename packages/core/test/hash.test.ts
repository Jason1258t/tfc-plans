import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fnv1a, recipeHash } from '../src/hash.ts';

describe('fnv1a (FNV-1a 32 бита, как в scripts/mods/manifest.mjs)', () => {
  it('пустая строка — offset basis 0x811c9dc5', () => {
    assert.strictEqual(fnv1a(''), '811c9dc5');
  });
  it('известные значения', () => {
    assert.strictEqual(fnv1a('test'), 'afd071e5');
    assert.strictEqual(fnv1a('hello'), '4f9f2cab');
  });
  it('детерминирован: одинаковый ввод — одинаковый отпечаток', () => {
    const a = fnv1a('tfc:recipe/copper_ingot');
    const b = fnv1a('tfc:recipe/copper_ingot');
    assert.strictEqual(a, b);
    assert.match(a, /^[0-9a-f]{8}$/);
  });
  it('разный ввод — разный отпечаток (ранее коллизий не было)', () => {
    assert.notStrictEqual(fnv1a('a'), fnv1a('b'));
    assert.notStrictEqual(fnv1a('tfc:item/x'), fnv1a('tfc:item/y'));
  });
});

describe('recipeHash (отпечаток JSON рецепта)', () => {
  it('детерминирован и чувствителен к содержимому', () => {
    const json = { type: 'tfc:crafting', ingredients: ['tfc:a'] };
    assert.strictEqual(recipeHash(json), recipeHash(json));
    assert.notStrictEqual(recipeHash(json), recipeHash({ type: 'tfc:crafting', ingredients: ['tfc:b'] }));
  });
  it('порядок ключей важен (JSON.stringify сохраняет порядок при разборе)', () => {
    const a = recipeHash({ x: 1, y: 2 });
    const b = recipeHash({ y: 2, x: 1 });
    assert.notStrictEqual(a, b);
  });
  it('вложенные объекты хешируются', () => {
    assert.strictEqual(recipeHash({ nested: { a: 1 } }), fnv1a(JSON.stringify({ nested: { a: 1 } })));
  });
});

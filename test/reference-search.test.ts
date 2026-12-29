import { describe, expect, it } from 'vitest';
import { ingredientMatcher, lower, referenceMatcher } from '../src/pages/reference/model/referenceSearch';

describe('Поиск в справочнике', () => {
  it('пропускает пустой запрос', () => {
    expect(referenceMatcher('  \t ')).toBeNull();
  });

  it('ищет все слова по основе без учёта регистра, порядка и ё', () => {
    const matches = referenceMatcher('ОЛОВО  черный')!;
    expect(matches(lower('Чёрный оловянный слиток'))).toBe(true);
    expect(matches(lower('Оловянный слиток'))).toBe(false);
  });

  it('сохраняет короткие слова и ищет по идентификатору и тегу до загрузки названий', () => {
    const fuel = {
      id: 'one',
      items: ['test:coal'],
      ingredient: '#test:fuel',
      source: 'test',
      temp: 500,
      duration: 200,
      purity: 1,
    };
    expect(ingredientMatcher('coal fuel', null)(fuel)).toBe(true);
    expect(ingredientMatcher('coat', null)(fuel)).toBe(false);
    expect(ingredientMatcher('  ', null)(fuel)).toBe(true);
  });
});

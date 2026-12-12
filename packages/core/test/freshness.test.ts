import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  versionParts,
  lagLevel,
  fileVersion,
  classify,
  sortMods,
  countStatuses,
  cfFingerprint,
  type ManifestMod,
  type FreshStatus,
} from '../src/freshness.ts';

describe('versionParts (числа версии без МС/лоадера/префикса v)', () => {
  it('мод с полным суффиксом', () => {
    assert.deepStrictEqual(versionParts('1.21.1-8.39-fabric+forge+neo'), [8, 39]);
  });
  it('имя файла мода', () => {
    assert.deepStrictEqual(versionParts('ftb-quests-neoforge-2101.1.30.jar'), [2101, 1, 30]);
    assert.deepStrictEqual(versionParts('tfcr-fixes-1.7.7.jar'), [1, 7, 7]);
  });
  it('без чисел — пустой массив', () => {
    assert.deepStrictEqual(versionParts('no-numbers-here'), []);
  });
});

describe('lagLevel (уровень отставания)', () => {
  it('major при違ии первой цифры', () => {
    assert.strictEqual(lagLevel('1.0.0', '2.0.0'), 'major');
  });
  it('minor при違ии второй', () => {
    assert.strictEqual(lagLevel('1.0.0', '1.1.0'), 'minor');
  });
  it('patch при違ии третьей', () => {
    assert.strictEqual(lagLevel('1.0.0', '1.0.1'), 'patch');
  });
  it('null когда next не новее', () => {
    assert.strictEqual(lagLevel('2.0.0', '1.0.0'), null);
    assert.strictEqual(lagLevel('1.0.0', '1.0.0'), null);
  });
  it('пре — числа те же, файл другой', () => {
    assert.strictEqual(lagLevel('1.0.0-beta', '1.0.0'), 'pre');
  });
  it('null когда чисел нет', () => {
    assert.strictEqual(lagLevel('abc', '1.0.0'), null);
    assert.strictEqual(lagLevel('1.0.0', 'xyz'), null);
  });
});

describe('fileVersion (версия из имени файла CurseForge)', () => {
  it('вытаскивает версию из имени jar', () => {
    assert.strictEqual(fileVersion('ftb-quests-neoforge-2101.1.30.jar'), '2101.1.30');
    assert.strictEqual(fileVersion('tfcr-fixes-1.7.7.jar'), '1.7.7');
    assert.strictEqual(fileVersion('v1.2.3.jar'), 'v1.2.3');
  });
  it('отбрасывает версию майнкрафта если попадается', () => {
    // Первое совпадение — версия мода; вторая (после +) — MC, не возвращается
    assert.strictEqual(fileVersion('forgified-fabric-api-0.116.15+2.3.2+1.21.1.jar'), '0.116.15');
  });
});

describe('classify (статус мода)', () => {
  const mod: ManifestMod = { id: 'tfc', name: 'TFC', jar: 'tfc.jar', version: '1.21.1-1.0.0' };
  it('текущий == новейший по файлу — ok', () => {
    const found = {
      source: 'modrinth' as const,
      current: { version: '1.0.0', file: 'tfc.jar' },
      latest: { version: '1.0.0', file: 'tfc.jar' },
    };
    assert.strictEqual(classify(mod, found).status, 'ok');
  });
  it('новейшая новее — не ok (цвет orange, уровень minor)', () => {
    const found = { source: 'modrinth' as const, current: { version: '1.0.0' }, latest: { version: '1.1.0' } };
    const r = classify(mod, found);
    assert.strictEqual(r.status, 'orange');
    assert.strictEqual(r.level, 'minor');
  });
  it('без находок — missing', () => {
    assert.strictEqual(classify(mod, undefined).status, 'missing');
  });
  it('свой аддон — own', () => {
    assert.strictEqual(classify(mod, undefined, true).status, 'own');
  });
});

describe('sortMods (порядок по статусу)', () => {
  const m = (status: FreshStatus, name: string) => ({ id: name, name, jar: `${name}.jar`, version: '1.0.0', status });
  it('красные перед оранжевыми, затем жёлтыми, по имени внутри', () => {
    const mods = [m('yellow', 'Beta'), m('red', 'Alpha'), m('orange', 'Gamma')];
    const sorted = sortMods(mods);
    assert.deepStrictEqual(
      sorted.map((x) => x.name),
      ['Alpha', 'Gamma', 'Beta'],
    );
  });
});

describe('countStatuses', () => {
  it('считает каждый статус из порядка', () => {
    const mods = [
      { id: 'a', name: 'a', jar: 'a.jar', version: '1', status: 'red' },
      { id: 'b', name: 'b', jar: 'b.jar', version: '1', status: 'red' },
      { id: 'c', name: 'c', jar: 'c.jar', version: '1', status: 'ok' },
    ];
    assert.deepStrictEqual(countStatuses(mods), {
      red: 2,
      orange: 0,
      yellow: 0,
      unknown: 0,
      missing: 0,
      own: 0,
      ok: 1,
    });
  });
});

describe('cfFingerprint (murmur2, seed 1, без пробелов/табов/переводов)', () => {
  it('пустой массив — константа', () => {
    assert.strictEqual(cfFingerprint(new Uint8Array(0)), 1540447798);
  });
  it('известное значение для "abc"', () => {
    assert.strictEqual(cfFingerprint(new TextEncoder().encode('abc')), 1621425345);
  });
  it('пробелы/табы/переносы игнорируются — отпечаток не меняется', () => {
    const enc = new TextEncoder();
    const clean = enc.encode('tfc:item');
    const dirty = enc.encode(' tfc:\titem\n\r ');
    assert.strictEqual(cfFingerprint(clean), cfFingerprint(dirty));
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  readBlazeFuel,
  mergeLiquidFuels,
  burnerHeat,
  burnerMode,
  burnerRate,
  type BlazeFuel,
} from '../src/liquidFuel.ts';

describe('readBlazeFuel (дефолты LiquidBurnerFuelJsonLoader, CLF 2.1.1)', () => {
  it('без superHeat — burnTime 20, perTick 1', () => {
    const f = readBlazeFuel('f1', 'src', { fluid: 'tfc:oil' });
    assert.deepStrictEqual(f, {
      id: 'f1',
      source: 'src',
      fluid: 'tfc:oil',
      superHeat: false,
      burnTime: 20,
      perTick: 1,
    });
  });
  it('superHeat: true — burnTime 32, perTick 10', () => {
    const f = readBlazeFuel('f2', 'src', { fluid: 'tfc:oil', superHeat: true });
    assert.strictEqual(f!.superHeat, true);
    assert.strictEqual(f!.burnTime, 32);
    assert.strictEqual(f!.perTick, 10);
  });
  it('явные burnTime / amountConsumedPerTick перебивают дефолты', () => {
    const f = readBlazeFuel('f3', 'src', { fluid: 'tfc:oil', burnTime: 100, amountConsumedPerTick: 5 });
    assert.strictEqual(f!.burnTime, 100);
    assert.strictEqual(f!.perTick, 5);
    assert.strictEqual(f!.superHeat, false);
  });
  it('нет fluid — null', () => {
    assert.strictEqual(readBlazeFuel('f4', 'src', {}), null);
    assert.strictEqual(readBlazeFuel('f5', 'src', { fluid: 123 }), null);
  });
});

describe('mergeLiquidFuels (поздний слой заменяет ресурс по id)', () => {
  const base = {
    families: [],
    blazeFuels: [],
    namespaces: ['tfc'],
  } as Parameters<typeof mergeLiquidFuels>[0];

  it('добавляет валидное топливо в новую семью по fluid', () => {
    const fuel: BlazeFuel = { id: 'f1', source: 's', fluid: 'tfc:oil', burnTime: 40, perTick: 2, superHeat: false };
    const out = mergeLiquidFuels(base, [fuel]);
    assert.strictEqual(out.blazeFuels.length, 1);
    assert.strictEqual(out.families.length, 1);
    assert.strictEqual(out.families[0].blazeFuels.length, 1);
    assert.strictEqual(out.families[0].tag, 'tfc:oil');
  });
  it('заменяет топливо с тем же id, а не дублирует', () => {
    const oldFuel: BlazeFuel = { id: 'f1', source: 's', fluid: 'tfc:oil', burnTime: 20, perTick: 1, superHeat: false };
    const newFuel: BlazeFuel = { id: 'f1', source: 's2', fluid: 'tfc:oil', burnTime: 99, perTick: 9, superHeat: true };
    const out = mergeLiquidFuels(mergeLiquidFuels(base, [oldFuel]), [newFuel]);
    assert.strictEqual(out.blazeFuels.length, 1);
    assert.strictEqual(out.blazeFuels[0].burnTime, 99);
    assert.strictEqual(out.blazeFuels[0].perTick, 9);
    assert.strictEqual(out.blazeFuels[0].source, 's2');
  });
  it('два разных ресурса с одним fluid — второй перезаписывает первого в семье', () => {
    const a: BlazeFuel = { id: 'a', source: 's', fluid: 'tfc:oil', burnTime: 20, perTick: 1, superHeat: false };
    const b: BlazeFuel = { id: 'b', source: 's', fluid: 'tfc:oil', burnTime: 30, perTick: 2, superHeat: false };
    const out = mergeLiquidFuels(base, [a, b]);
    assert.strictEqual(out.families[0].blazeFuels.length, 1);
    assert.strictEqual(out.families[0].blazeFuels[0].id, 'b');
  });
  it('нецелое / неположительное burnTime или perTick — не попадает в семейство', () => {
    const bad1: BlazeFuel = { id: 'x', source: 's', fluid: 'tfc:oil', burnTime: 0, perTick: 1, superHeat: false };
    const bad2: BlazeFuel = { id: 'y', source: 's', fluid: 'tfc:oil', burnTime: 20, perTick: -1, superHeat: false };
    const bad3: BlazeFuel = { id: 'z', source: 's', fluid: 'tfc:oil', burnTime: 20.5, perTick: 1, superHeat: false };
    const out = mergeLiquidFuels(base, [bad1, bad2, bad3]);
    // переопределения хранятся в blazeFuels, но валидные семьи не создаются
    assert.strictEqual(out.blazeFuels.length, 3);
    assert.strictEqual(out.families.length, 0);
  });
  it('без пространств имён — не фильтрует по неймспейсу', () => {
    const fuel: BlazeFuel = {
      id: 'f1',
      source: 's',
      fluid: 'othermod:oil',
      burnTime: 20,
      perTick: 1,
      superHeat: false,
    };
    const out = mergeLiquidFuels({ ...base, namespaces: undefined }, [fuel]);
    assert.strictEqual(out.blazeFuels.length, 1);
  });
});

describe('burnerHeat / burnerMode / burnerRate (CDG)', () => {
  it('burnerHeat(float) — считается в float-арифметике', () => {
    assert.ok(Number.isFinite(burnerHeat(1, 1)));
    assert.ok(burnerHeat(1, 1) >= 1);
  });
  it('burnerMode границы:', () => {
    assert.strictEqual(burnerMode(2.0), 'перегрев');
    assert.strictEqual(burnerMode(1.8), 'перегрев');
    assert.strictEqual(burnerMode(1.5), 'нагрев');
    assert.strictEqual(burnerMode(1.2), 'нагрев');
    assert.strictEqual(burnerMode(1.1), 'тление');
    assert.strictEqual(burnerMode(1.0), 'тление');
    assert.strictEqual(burnerMode(0.5), 'нет нагрева');
  });
  it('burnerRate: клапан <= 0 — 0', () => {
    assert.strictEqual(burnerRate(0), 0);
    assert.strictEqual(burnerRate(-1), 0);
  });
  it('burnerRate даёт конечное положительное число при клапане > 0', () => {
    const r = burnerRate(1);
    assert.ok(Number.isFinite(r) && r > 0);
  });
});

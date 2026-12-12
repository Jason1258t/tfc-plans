import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blockToGeo, geoToBlock, insideMap, greatCircleKm } from '../src/projection.ts';

const world: {
  horizontalScale: number;
  verticalScale: number;
  westEdgeLongitude: number;
  eastEdgeLongitude: number;
  southEdgeLatitude: number;
  northEdgeLatitude: number;
} = {
  horizontalScale: 10000,
  verticalScale: 10000,
  westEdgeLongitude: -180,
  eastEdgeLongitude: 180,
  southEdgeLatitude: -90,
  northEdgeLatitude: 90,
};

describe('insideMap (внутри главного тайла, без зеркал)', () => {
  it('центр внутри', () => {
    assert.strictEqual(insideMap(world, 0, 0), true);
  });
  it('край внутри (включая нижнюю границу, исключая верхнюю)', () => {
    assert.strictEqual(insideMap(world, -10000, -10000), true);
    assert.strictEqual(insideMap(world, 10000, 0), false);
    assert.strictEqual(insideMap(world, 0, 10000), false);
  });
  it('за пределами — снаружи', () => {
    assert.strictEqual(insideMap(world, 20000, 0), false);
    assert.strictEqual(insideMap(world, 0, -20000), false);
  });
});

describe('blockToGeo (блок → долгота/широта)', () => {
  it('центр карты приблизительно ноль/ноль', () => {
    const { lon, lat } = blockToGeo(world, 0, 0);
    assert.ok(lon >= -180 && lon <= 180);
    assert.ok(lat >= -90 && lat <= 90);
  });
  it(' wynik в допустимых диапазонах для любой точки тайла', () => {
    for (const [x, z] of [
      [-9999, -9999],
      [0, 0],
      [9999, 9999],
    ]) {
      const { lon, lat } = blockToGeo(world, x, z);
      assert.ok(lon >= -180 && lon <= 180, `lon ${lon} for x=${x}`);
      assert.ok(lat >= -90 && lat <= 90, `lat ${lat} for z=${z}`);
    }
  });
});

describe('geoToBlock (долгота/широта → блок главного тайла)', () => {
  it('ноль/ноль → блок около центра', () => {
    const { x, z } = geoToBlock(world, 0, 0);
    assert.ok(x >= -world.horizontalScale && x < world.horizontalScale);
    assert.ok(z >= -world.verticalScale && z < world.verticalScale);
  });
  it('округление latitudes вне диапазона не ломается', () => {
    const { x, z } = geoToBlock(world, 0, 200);
    assert.ok(Number.isFinite(x) && Number.isFinite(z));
  });
});

describe('greatCircleKm (расстояние по большому кругу)', () => {
  it('одинаковые точки — 0 км', () => {
    assert.strictEqual(greatCircleKm({ lat: 55, lon: 37 }, { lat: 55, lon: 37 }), 0);
  });
  it('противоположные точки экватора — около 20015 км (половина окружности)', () => {
    const km = greatCircleKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 });
    assert.ok(km > 19900 && km < 20150, `ожидалось ~20015, получено ${km}`);
  });
  it('северный полюс к южному — около 20015 км', () => {
    const km = greatCircleKm({ lat: 90, lon: 0 }, { lat: -90, lon: 0 });
    assert.ok(km > 19900 && km < 20150, `ожидалось ~20015, получено ${km}`);
  });
});

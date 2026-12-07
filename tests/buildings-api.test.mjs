import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_VERSION,
  BUILDING_CATALOG,
  listBuildings,
  getBuildingSpec,
  getBuildingAsset,
} from '../src/api/buildingsApi.ts';

test('Buildings Delivery API v1 exposes all 40 families with category filtering and specs', () => {
  assert.equal(API_VERSION, '1.0.0');
  assert.equal(BUILDING_CATALOG.length, 40);
  assert.equal(listBuildings().length, 40);
  assert.ok(listBuildings({ category: 'Civic' }).length >= 5);
  assert.ok(listBuildings({ category: 'Urban' }).length >= 5);
  assert.ok(listBuildings({ category: 'Auxiliary' }).length >= 13);

  const towerSpec = getBuildingSpec('tower');
  assert.equal(towerSpec.supportsStorefronts, true);
  assert.equal(towerSpec.category, 'Urban');

  const palaceSpec = getBuildingSpec('palace');
  assert.equal(palaceSpec.supportsInstitutionStyles, true);
  assert.equal(palaceSpec.category, 'Civic');

  assert.throws(() => getBuildingSpec('unknown' ), /Unknown building family/);
});

test('getBuildingAsset returns deterministic models, joinery, LODs and metrics for every category', () => {
  const tower = getBuildingAsset('tower', 3, { floors: 14, form: 'rectangle', yard: true });
  assert.equal(tower.apiVersion, API_VERSION);
  assert.equal(tower.family, 'tower');
  assert.ok(tower.model.parts.some((p) => p.id.startsWith('storefront:')));
  assert.ok(tower.joinery.openings.length > 0);
  assert.ok(tower.lod1.length > 0 && tower.lod2.length > 0);
  assert.ok(tower.metrics.heightM > 40 && tower.metrics.rooms > 10);

  const towerAgain = getBuildingAsset('tower', 3, { floors: 14, form: 'rectangle', yard: true });
  assert.deepEqual(tower.metrics, towerAgain.metrics);

  const palace = getBuildingAsset('palace', 5, { floors: 3, form: 'rectangle', institutionStyle: 'classical', yard: true });
  assert.ok(palace.model.parts.some((p) => p.id.includes(':pediment')));
  assert.ok(palace.model.parts.some((p) => p.id.includes(':balus-rail')));

  const house = getBuildingAsset('house', 1, { floors: 2, attic: true, yard: true });
  assert.equal(house.family, 'house');
  assert.ok(house.metrics.rooms >= 8);
});

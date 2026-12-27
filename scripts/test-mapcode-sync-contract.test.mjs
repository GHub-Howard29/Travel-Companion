import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeItineraryDaysData, sameItineraryDaysData } from '../src/services/itinerarySync.ts';
import { ensureItineraryDaysDataIds } from '../src/utils/itineraryOrder.ts';

const baseCard = {
  id: 'mapcode-contract-card-01',
  time: '09:00',
  title: '金刀比羅宮',
  type: '景點',
  typeColor: 'text-emerald-700',
  desc: '',
  location: '香川縣琴平町',
  place: { placeId: 'google-place-id-01' },
};

test('terminal rejected result and MapCode source merge atomically from cloud with unrelated local edits', () => {
  const base = { '1': [{ ...baseCard, mapCode: undefined, mapCodeSource: undefined }] };
  const local = { '1': [{ ...baseCard, title: '本機修改標題' }] };
  const cloud = { '1': [{
    ...baseCard,
    mapCodeStatus: 'rejected',
  }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].title, '本機修改標題');
  assert.equal(result.daysData['1'][0].mapCodeStatus, 'rejected');
  assert.equal(result.daysData['1'][0].mapCode, undefined);
  assert.equal(result.daysData['1'][0].mapCodeSource, undefined);
  assert.deepEqual(result.conflicts, []);
});

test('rejected is cleared atomically with MapCode when location identity changes locally', () => {
  const base = { '1': [{
    ...baseCard,
    mapCode: 'Obsolete automatic code',
    mapCodeSource: 'automatic',
    mapCodeStatus: 'rejected',
  }] };
  const local = { '1': [{
    ...baseCard,
    location: '新地點',
    place: { placeId: 'google-place-id-02', latitude: 25.1, longitude: 121.5 },
  }] };
  const cloud = { '1': [{
    ...baseCard,
    mapCode: 'Obsolete automatic code',
    mapCodeSource: 'automatic',
    mapCodeStatus: 'rejected',
  }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].location, '新地點');
  assert.equal(result.daysData['1'][0].place.placeId, 'google-place-id-02');
  assert.equal(Object.hasOwn(result.daysData['1'][0], 'mapCode'), false);
  assert.equal(Object.hasOwn(result.daysData['1'][0], 'mapCodeSource'), false);
  assert.equal(Object.hasOwn(result.daysData['1'][0], 'mapCodeStatus'), false);
});

test('conflicting rejected and cleared outcomes resolve as one MapCode field group', () => {
  const base = { '1': [{ ...baseCard, mapCode: 'base', mapCodeSource: 'automatic', mapCodeStatus: undefined }] };
  const local = { '1': [{ ...baseCard, mapCode: 'base', mapCodeSource: 'automatic', mapCodeStatus: 'rejected', title: '本機不同編輯' }] };
  const cloud = { '1': [{ ...baseCard, mapCode: 'base', mapCodeSource: 'automatic', mapCodeStatus: undefined, title: '雲端不同編輯' }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'conflict');
  const fieldConflict = result.conflicts.find(conflict => conflict.cardId === baseCard.id);
  assert.ok(fieldConflict, 'divergent card edits must require conflict resolution');
  assert.equal(result.daysData['1'][0].mapCodeStatus, 'rejected', 'local rejected state remains atomic with the chosen local card snapshot');
});

test('legacy cards remain compatible when mapCodeStatus is absent', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, title: '舊卡片編輯' }] };
  const cloud = { '1': [baseCard] };
  const merged = mergeItineraryDaysData(base, local, cloud);
  assert.equal(merged.status, 'merged');
  assert.equal(Object.hasOwn(merged.daysData['1'][0], 'mapCodeStatus'), false);

  const normalized = ensureItineraryDaysDataIds(
    { '1': [{ ...baseCard, id: undefined }] },
    () => 'legacy-mapcode-status-card',
  );
  assert.equal(Object.hasOwn(normalized['1'][0], 'mapCodeStatus'), false);
});

test('legacy ID normalization preserves rejected when present', () => {
  const normalized = ensureItineraryDaysDataIds(
    { '1': [{ ...baseCard, id: undefined, mapCodeStatus: 'rejected' }] },
    () => 'normalized-rejected-card',
  );
  assert.equal(normalized['1'][0].id, 'normalized-rejected-card');
  assert.equal(normalized['1'][0].mapCodeStatus, 'rejected');
});

test('cloud MapCode result survives a concurrent unrelated local card edit', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, title: '金刀比羅宮（已調整）' }] };
  const cloud = { '1': [{
    ...baseCard,
    mapCode: '60 635 628*37',
  }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].title, '金刀比羅宮（已調整）');
  assert.equal(result.daysData['1'][0].mapCode, '60 635 628*37');
  assert.deepEqual(result.conflicts, []);
});

test('different local and cloud MapCode values create one independent field conflict', () => {
  const base = { '1': [{ ...baseCard, mapCode: '60 635 628*36' }] };
  const local = { '1': [{ ...baseCard, mapCode: '60 635 628*37' }] };
  const cloud = { '1': [{ ...baseCard, mapCode: '60 635 628*38' }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'conflict');
  const mapCodeConflicts = result.conflicts.filter(conflict =>
    conflict.cardId === baseCard.id && conflict.fields.includes('mapCode'),
  );
  assert.equal(mapCodeConflicts.length, 1);
  assert.deepEqual(mapCodeConflicts[0].fields, ['mapCode']);
  assert.equal(result.daysData['1'][0].mapCode, '60 635 628*37');
});

test('legacy card without mapCode receives a concurrent cloud MapCode while retaining local description edits', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, desc: '補充說明' }] };
  const cloud = { '1': [{ ...baseCard, mapCode: 'Mapion value from a newer client' }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].desc, '補充說明');
  assert.equal(result.daysData['1'][0].mapCode, 'Mapion value from a newer client');
});

test('legacy card without mapCode remains without the optional field after unrelated merges and ID normalization', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, title: '修改舊卡片' }] };
  const cloud = { '1': [baseCard] };

  const merged = mergeItineraryDaysData(base, local, cloud);
  assert.equal(merged.status, 'merged');
  assert.equal(Object.hasOwn(merged.daysData['1'][0], 'mapCode'), false);

  const input = { '1': [{ ...baseCard, id: undefined }] };
  const normalized = ensureItineraryDaysDataIds(input, () => 'generated-card-id');
  assert.equal(normalized['1'][0].id, 'generated-card-id');
  assert.equal(Object.hasOwn(normalized['1'][0], 'mapCode'), false);
});

test('legacy ID normalization preserves optional mapCode when present', () => {
  const input = { '1': [{ ...baseCard, id: undefined, mapCode: 'Mapion original value' }] };
  const normalized = ensureItineraryDaysDataIds(input, () => 'generated-card-id');
  assert.equal(normalized['1'][0].id, 'generated-card-id');
  assert.equal(normalized['1'][0].mapCode, 'Mapion original value');
});

test('manual MapCode and source survive cloud merge as one atomic field group', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, title: '本機標題' }] };
  const cloud = { '1': [{ ...baseCard, mapCode: '553 075 767*74', mapCodeSource: 'manual' }] };
  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].mapCode, '553 075 767*74');
  assert.equal(result.daysData['1'][0].mapCodeSource, 'manual');
  assert.equal(result.daysData['1'][0].title, '本機標題');
});

test('full daysData equality detects MapCode addition, modification, and clearing', () => {
  const withoutMapCode = { '1': [baseCard] };
  const withMapCode = { '1': [{ ...baseCard, mapCode: 'Mapion value' }] };
  const changedMapCode = { '1': [{ ...baseCard, mapCode: 'Updated Mapion value' }] };
  assert.equal(sameItineraryDaysData(withoutMapCode, withMapCode), false);
  assert.equal(sameItineraryDaysData(withMapCode, changedMapCode), false);
  assert.equal(sameItineraryDaysData(withMapCode, withoutMapCode), false);
});

test('local location edit and MapCode clearing survive merge against an unchanged cloud card', () => {
  const base = { '1': [{ ...baseCard, mapCode: 'Obsolete Mapion value' }] };
  const local = { '1': [{
    ...baseCard,
    location: '改為純文字地點',
    place: undefined,
    mapCode: undefined,
  }] };
  const cloud = { '1': [{ ...baseCard, mapCode: 'Obsolete Mapion value' }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].location, '改為純文字地點');
  assert.equal(result.daysData['1'][0].place, undefined);
  assert.equal(Object.hasOwn(result.daysData['1'][0], 'mapCode'), false);
});

test('cloud MapCode clearing survives a concurrent local unrelated card edit', () => {
  const base = { '1': [{ ...baseCard, mapCode: 'Obsolete Mapion value' }] };
  const local = { '1': [{ ...baseCard, mapCode: 'Obsolete Mapion value', desc: '更新說明' }] };
  const cloud = { '1': [baseCard] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].desc, '更新說明');
  assert.equal(Object.hasOwn(result.daysData['1'][0], 'mapCode'), false);
});

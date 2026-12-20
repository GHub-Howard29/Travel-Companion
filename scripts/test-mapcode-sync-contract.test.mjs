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
});

test('MapCode value and status are merged atomically as one card field group', () => {
  const base = { '1': [{ ...baseCard, mapCodeStatus: 'pending' }] };
  const local = { '1': [{
    ...baseCard,
    mapCode: '60 635 628*37',
  }] };
  const cloud = { '1': [{
    ...baseCard,
    mapCode: '60 635 628*38',
  }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'conflict');
  assert.ok(result.conflicts.some(conflict =>
    conflict.cardId === baseCard.id && conflict.fields.includes('mapCode'),
  ));
  assert.equal(result.daysData['1'][0].mapCode, '60 635 628*37');
});

test('legacy cards without MapCode fields remain unchanged when another card field is merged', () => {
  const base = { '1': [baseCard] };
  const local = { '1': [{ ...baseCard, desc: '補充說明' }] };
  const cloud = { '1': [{ ...baseCard, mapCode: 'Mapion value from a newer client' }] };

  const result = mergeItineraryDaysData(base, local, cloud);
  assert.equal(result.status, 'merged');
  assert.equal(result.daysData['1'][0].desc, '補充說明');
  assert.equal(result.daysData['1'][0].mapCode, undefined);
});

test('legacy ID normalization preserves optional MapCode fields', () => {
  const input = { '1': [{ ...baseCard, id: undefined, mapCodeStatus: 'pending' }] };
  const normalized = ensureItineraryDaysDataIds(input, () => 'generated-card-id');
  assert.equal(normalized['1'][0].id, 'generated-card-id');
  assert.equal(normalized['1'][0].mapCodeStatus, 'pending');
});

test('full daysData equality detects MapCode status changes', () => {
  const pending = { '1': [{ ...baseCard, mapCodeStatus: 'pending' }] };
  const failed = { '1': [{ ...baseCard, mapCodeStatus: 'failed' }] };
  assert.equal(sameItineraryDaysData(pending, failed), false);
});

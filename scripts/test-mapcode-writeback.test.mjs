import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinatesMatchAtSixDecimals,
  updateCardMapCodeInLatestTrip,
} from '../src/utils/mapCodeConversion.ts';

const trip = (daysData) => ({
  id: 'trip-mapcode-test',
  title: 'MapCode test',
  departureDate: '2027-02-09',
  content: { daysData },
});

const card = (extra = {}) => ({
  id: 'card-01',
  time: '09:00',
  title: '琴平',
  type: '景點',
  typeColor: '',
  desc: '',
  location: '琴平',
  place: { placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4' },
  ...extra,
});

const result = {
  cardId: 'card-01',
  placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
  mapCode: 'Mapion original value',
};

const coords = { latitude: 34.350688, longitude: 134.046934 };

test('writes MapCode to the current card without replacing other latest card edits or days', () => {
  const latest = trip({
    '1': [card({ title: '已更新標題', desc: '新描述' })],
    '2': [card({ id: 'card-02', title: '其他卡片' })],
  });
  const next = updateCardMapCodeInLatestTrip(latest, result, coords, coords);
  assert.ok(next);
  assert.equal(next['1'][0].mapCode, 'Mapion original value');
  assert.equal(next['1'][0].title, '已更新標題');
  assert.equal(next['1'][0].desc, '新描述');
  assert.equal(next['2'][0].id, 'card-02');
  assert.equal(latest.content.daysData['1'][0].mapCode, undefined);
});

test('rejects stale result when card was removed, Place ID changed, or coords changed', () => {
  assert.equal(updateCardMapCodeInLatestTrip(trip({ '1': [] }), result, coords, coords), null);
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card({ place: { placeId: 'ChIJdifferentPlace000' } })] }),
      result,
      coords,
      coords,
    ),
    null,
  );
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card()] }),
      result,
      coords,
      { latitude: 34.350689, longitude: 134.046934 },
    ),
    null,
  );
});

test('rejects ambiguous duplicate card IDs instead of writing to an arbitrary card', () => {
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card()], '2': [card()] }),
      result,
      coords,
      coords,
    ),
    null,
  );
});

test('background Mapion writeback cannot replace a persisted manual MapCode', () => {
  const latest = trip({ '1': [card({ mapCode: '553 075 767*74', mapCodeSource: 'manual' })] });
  assert.equal(updateCardMapCodeInLatestTrip(latest, result, coords, coords), null);
  assert.equal(latest.content.daysData['1'][0].mapCode, '553 075 767*74');
});

test('coordinate comparison uses six decimal rounding for both axes', () => {
  assert.equal(
    coordinatesMatchAtSixDecimals(coords, { latitude: 34.3506884, longitude: 134.0469336 }),
    true,
  );
  assert.equal(
    coordinatesMatchAtSixDecimals(coords, { latitude: 34.350689, longitude: 134.046934 }),
    false,
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinatesMatchAtTwoDecimalTruncation,
  requestMapCodeForCard,
  updateCardMapCodeInLatestTrip,
  markMapCodeRejectedInLatestTrip,
} from '../src/utils/mapCodeConversion.ts';
import { createItineraryCopy } from '../src/utils/itineraryOrder.ts';

const trip = (daysData) => ({
  id: 'trip-mapcode-test',
  title: 'MapCode test',
  departureDate: '2027-02-09',
  content: { daysData },
});

const coords = { latitude: 34.350688, longitude: 134.046934 };
const place = {
  placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
  latitude: coords.latitude,
  longitude: coords.longitude,
};

const card = (extra = {}) => ({
  id: 'card-01',
  time: '09:00',
  title: '琴平',
  type: '景點',
  typeColor: '',
  desc: '',
  location: '琴平',
  place,
  ...extra,
});

const result = {
  cardId: 'card-01',
  placeId: place.placeId,
  mapCode: 'Mapion original value',
  coordinates: coords,
};

test('Mapion receives the exact original WGS84 coordinates saved on the confirmed card', async () => {
  let bridgeInput;
  const converted = await requestMapCodeForCard(card(), 'request-01', async (input) => {
    bridgeInput = input;
    return { ...input, mapcode: 'Mapion original value' };
  });
  assert.deepEqual(bridgeInput, { requestId: 'request-01', ...coords });
  assert.deepEqual(converted.coordinates, coords);
  assert.equal(converted.mapCode, 'Mapion original value');
});

test('legacy cards without saved original coordinates never query Google or invoke Mapion', async () => {
  let bridgeCalled = false;
  await assert.rejects(
    () => requestMapCodeForCard(
      { ...card(), place: { placeId: place.placeId } },
      'request-02',
      async () => {
        bridgeCalled = true;
        return { requestId: 'request-02', ...coords, mapcode: 'incorrect' };
      },
    ),
    error => error.code === 'MAPCODE_ORIGINAL_COORDINATES_MISSING',
  );
  assert.equal(bridgeCalled, false);
});

test('rejects a Mapion result whose returned request coordinates differ from the saved original', async () => {
  await assert.rejects(
    () => requestMapCodeForCard(card(), 'request-03', async input => ({
      ...input,
      latitude: 34.36,
      mapcode: 'mismatched',
    })),
    /原始座標請求不一致/,
  );
});

test('writes MapCode to the current card without replacing other latest card edits or days', () => {
  const latest = trip({
    '1': [card({ title: '已更新標題', desc: '新描述' })],
    '2': [card({ id: 'card-02', title: '其他卡片' })],
  });
  const next = updateCardMapCodeInLatestTrip(latest, result);
  assert.ok(next);
  assert.equal(next['1'][0].mapCode, 'Mapion original value');
  assert.equal(next['1'][0].title, '已更新標題');
  assert.equal(next['1'][0].desc, '新描述');
  assert.equal(next['2'][0].id, 'card-02');
  assert.equal(latest.content.daysData['1'][0].mapCode, undefined);
});

test('rejects stale results when card was removed, Place ID changed, or original coordinates changed', () => {
  assert.equal(updateCardMapCodeInLatestTrip(trip({ '1': [] }), result), null);
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card({ place: { ...place, placeId: 'ChIJdifferentPlace000' } })] }),
      result,
    ),
    null,
  );
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card({ place: { ...place, latitude: 34.350689 } })] }),
      result,
    ),
    null,
  );
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card({ place: { placeId: place.placeId } })] }),
      result,
    ),
    null,
  );
});

test('rejects ambiguous duplicate card IDs instead of writing to an arbitrary card', () => {
  assert.equal(
    updateCardMapCodeInLatestTrip(
      trip({ '1': [card()], '2': [card()] }),
      result,
    ),
    null,
  );
});

test('background Mapion writeback cannot replace a persisted manual MapCode', () => {
  const latest = trip({ '1': [card({ mapCode: '553 075 767*74', mapCodeSource: 'manual' })] });
  assert.equal(updateCardMapCodeInLatestTrip(latest, result), null);
  assert.equal(latest.content.daysData['1'][0].mapCode, '553 075 767*74');
});

test('coordinate comparison truncates both axes to two decimals without rounding', () => {
  assert.equal(
    coordinatesMatchAtTwoDecimalTruncation(coords, { latitude: 34.359999, longitude: 134.049999 }),
    true,
  );
  assert.equal(
    coordinatesMatchAtTwoDecimalTruncation(coords, { latitude: 34.360001, longitude: 134.049999 }),
    false,
  );
  assert.equal(
    coordinatesMatchAtTwoDecimalTruncation(coords, { latitude: -34.350688, longitude: 134.046934 }),
    false,
  );
});

test('automatic writeback preserves legacy MapCodes whose source is missing', () => {
  const legacyMapCode = '553 075 767*74';
  const latest = trip({ '1': [card({ mapCode: legacyMapCode })] });
  assert.equal(updateCardMapCodeInLatestTrip(latest, result), null);
  assert.equal(latest.content.daysData['1'][0].mapCode, legacyMapCode);
  assert.equal(latest.content.daysData['1'][0].mapCodeSource, undefined);
});

test('persists rejected only for a unique latest card with the same Place ID and original WGS84', () => {
  const latest = trip({ '1': [card({ title: 'latest title', desc: 'latest desc' })] });
  const next = markMapCodeRejectedInLatestTrip(latest, {
    cardId: 'card-01',
    placeId: place.placeId,
    coordinates: coords,
  });
  assert.ok(next);
  assert.equal(next['1'][0].mapCodeStatus, 'rejected');
  assert.equal(next['1'][0].mapCode, undefined);
  assert.equal(next['1'][0].mapCodeSource, undefined);
  assert.equal(next['1'][0].title, 'latest title');
  assert.equal(next['1'][0].desc, 'latest desc');
  assert.equal(latest.content.daysData['1'][0].mapCodeStatus, undefined);
});

test('rejected writeback refuses removed, stale-place, stale-coordinate, manual, legacy-code and duplicate targets', () => {
  const target = { cardId: 'card-01', placeId: place.placeId, coordinates: coords };
  assert.equal(markMapCodeRejectedInLatestTrip(trip({ '1': [] }), target), null);
  assert.equal(markMapCodeRejectedInLatestTrip(
    trip({ '1': [card({ place: { ...place, placeId: 'different-place' } })] }), target), null);
  assert.equal(markMapCodeRejectedInLatestTrip(
    trip({ '1': [card({ place: { ...place, latitude: coords.latitude + 0.000001 } })] }), target), null);
  assert.equal(markMapCodeRejectedInLatestTrip(
    trip({ '1': [card({ mapCode: '553 075 767*74', mapCodeSource: 'manual' })] }), target), null);
  const legacyResult = markMapCodeRejectedInLatestTrip(
    trip({ '1': [card({ mapCode: 'legacy-unknown-source' })] }), target);
  assert.equal(legacyResult?.['1'][0].mapCodeStatus, 'rejected');
  assert.equal(legacyResult?.['1'][0].mapCode, 'legacy-unknown-source', 'unknown legacy code remains untouched');
  assert.equal(markMapCodeRejectedInLatestTrip(
    trip({ '1': [card()], '2': [card()] }), target), null);
});

test('rejected writeback is idempotent and clears any stale automatic MapCode together', () => {
  const target = { cardId: 'card-01', placeId: place.placeId, coordinates: coords };
  const latest = trip({ '1': [card({
    mapCode: 'old automatic candidate',
    mapCodeSource: 'automatic',
  })] });
  const next = markMapCodeRejectedInLatestTrip(latest, target);
  assert.equal(next?.['1'][0].mapCodeStatus, 'rejected');
  assert.equal(next?.['1'][0].mapCode, undefined);
  assert.equal(next?.['1'][0].mapCodeSource, undefined);
  const repeated = markMapCodeRejectedInLatestTrip(trip(next), target);
  assert.equal(repeated?.['1'][0].mapCodeStatus, 'rejected');
});

test('copying a rejected card creates a new card without inheriting rejected status', () => {
  const source = card({ mapCodeStatus: 'rejected' });
  const copied = createItineraryCopy(source, '10:00', '10:30', () => 'copied-card');
  assert.equal(copied.id, 'copied-card');
  assert.equal(copied.mapCodeStatus, undefined);
  assert.equal(source.mapCodeStatus, 'rejected');
  assert.equal(copied.mapCode, source.mapCode);
});

test('automatic writeback may replace a known automatic MapCode', () => {
  const latest = trip({ '1': [card({ mapCode: 'old-auto-code', mapCodeSource: 'automatic' })] });
  const next = updateCardMapCodeInLatestTrip(latest, result);
  assert.equal(next?.['1'][0].mapCode, 'Mapion original value');
  assert.equal(next?.['1'][0].mapCodeSource, 'automatic');
});

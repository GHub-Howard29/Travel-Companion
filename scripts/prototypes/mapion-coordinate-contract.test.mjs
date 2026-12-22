import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesMapionRequestedCoordinates,
  parseMapionSelectedCoordinates,
} from '../../tools/mapcode-desktop/host/mapion-coordinate-contract.mjs';

test('parses Mapion context-menu coordinates from its observed lat,lon text format', () => {
  assert.deepEqual(
    parseMapionSelectedCoordinates('34.350688,134.046934'),
    { latitude: 34.350688, longitude: 134.046934 },
  );
  assert.deepEqual(
    parseMapionSelectedCoordinates(' -33.8688 , 151.2093 '),
    { latitude: -33.8688, longitude: 151.2093 },
  );
});

test('rejects malformed, missing and out-of-WGS84 selected coordinate text', () => {
  for (const value of [
    '',
    null,
    '34.350688 134.046934',
    'latitude 34.350688, longitude 134.046934',
    '91,0',
    '0,181',
    'NaN,0',
    '0,Infinity',
  ]) assert.equal(parseMapionSelectedCoordinates(value), null);
});

test('matches selected coordinates after rounding both axes to six decimals', () => {
  const selected = parseMapionSelectedCoordinates('34.3506884,134.0469336');
  assert.equal(matchesMapionRequestedCoordinates(selected, 34.350688, 134.046934), true);
  assert.equal(matchesMapionRequestedCoordinates(selected, 34.350689, 134.046934), false);
  assert.equal(matchesMapionRequestedCoordinates(selected, 34.350688, 134.046935), false);
  assert.equal(matchesMapionRequestedCoordinates(null, 34.350688, 134.046934), false);
});

test('rounds positive and negative decimal midpoints consistently to six decimals', () => {
  assert.equal(
    matchesMapionRequestedCoordinates(
      parseMapionSelectedCoordinates('34.350680,134.046928'),
      34.3506795,
      134.0469275,
    ),
    true,
  );
  assert.equal(
    matchesMapionRequestedCoordinates(
      parseMapionSelectedCoordinates('-34.350680,-134.046928'),
      -34.3506795,
      -134.0469275,
    ),
    true,
  );
});

test('keeps values immediately below and above a six-decimal midpoint on their correct sides', () => {
  assert.equal(
    matchesMapionRequestedCoordinates(
      parseMapionSelectedCoordinates('34.350679,134.046927'),
      34.35067949999999,
      134.04692749999999,
    ),
    true,
  );
  assert.equal(
    matchesMapionRequestedCoordinates(
      parseMapionSelectedCoordinates('34.350680,134.046928'),
      34.35067950000001,
      134.04692750000001,
    ),
    true,
  );
});

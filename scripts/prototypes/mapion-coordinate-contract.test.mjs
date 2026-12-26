import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesMapionRequestedCoordinates,
  matchesMapionRoundTripCoordinates,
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

test('MAPCODE lookup coordinates must independently round-trip to the original request', () => {
  const decoded = parseMapionSelectedCoordinates('35.681233,139.767109');
  assert.equal(matchesMapionRoundTripCoordinates(decoded, 35.681236, 139.767125), true);
  assert.equal(matchesMapionRoundTripCoordinates(decoded, 25.033964, 121.564468), false);
  assert.equal(matchesMapionRoundTripCoordinates(null, 35.681236, 139.767125), false);
});

test('first-pass context-menu coordinates are not accepted as MAPCODE round-trip evidence', () => {
  const encodedAt = parseMapionSelectedCoordinates('35.689320,139.769280');
  assert.equal(matchesMapionRoundTripCoordinates(encodedAt, 35.681045, 139.767058), true);
  // A matching first-pass coordinate says nothing about what the returned MAPCODE decodes to.
  const decodedFromMapcode = parseMapionSelectedCoordinates('27.534034,142.229348');
  assert.equal(matchesMapionRoundTripCoordinates(decodedFromMapcode, 25.033964, 121.564468), false);
});

test('right-click menu coordinates reject a candidate when either axis differs at two decimals', () => {
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: 35.691, longitude: 139.767 }, 35.681, 139.767), false);
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: 35.681, longitude: 139.771 }, 35.681, 139.767), false);
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: -33.6899, longitude: -70.6699 }, -33.6811, -70.6611), true);
});

test('right-click menu coordinate sign, integer, invalid value and missing value are checked', () => {
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: -0.001, longitude: 139.76 }, 0.001, 139.76), false);
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: 36.68, longitude: 139.76 }, 35.68, 139.76), false);
  assert.equal(matchesMapionRoundTripCoordinates(null, 35.68, 139.76), false);
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: 91, longitude: 139.76 }, 35.68, 139.76), false);
  assert.equal(matchesMapionRoundTripCoordinates({ latitude: 35.68, longitude: 181 }, 35.68, 139.76), false);
});

test('six-decimal request correlation remains independent of two-decimal candidate acceptance', () => {
  assert.equal(matchesMapionRequestedCoordinates({ latitude: 35.681, longitude: 139.767 }, 35.682, 139.767), false);
});

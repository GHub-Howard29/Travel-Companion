import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeManualMapCodeInput,
  validateManualMapCode,
  buildMapionMapCodeSearchUrl,
} from '../src/utils/mapCodeManual.ts';

test('normalizes full-width digits and star immediately without guessing separators', () => {
  assert.equal(normalizeManualMapCodeInput('５５３ ０７５ ７６７＊７４'), '553 075 767*74');
  assert.equal(normalizeManualMapCodeInput('５５３０７５７６７'), '553075767');
});

test('accepts only the complete mandatory Zone Block Unit format and supported HR suffix', () => {
  for (const value of ['0 000 000', '1170 899 899', '553 075 767', '553 075 767*7', '553 075 767*74']) {
    assert.equal(validateManualMapCode(value), null, `${value} should be valid`);
  }
});

test('rejects missing Zone, malformed spacing, invalid ranges, and unsupported characters', () => {
  for (const value of ['000 000', ' 553 075 767', '553 075 767 ', '553  075 767', '553\t075 767', '553　075 767', '553075767', '1171 000 000', '553 900 767', '553 075 900', '553 075 767*89', '553 075 767*000', '553 075 767**74', '553 ABC 767']) {
    assert.notEqual(validateManualMapCode(value), null, `${JSON.stringify(value)} should be invalid`);
  }
});

test('builds Mapion deep links from the exact displayed code including spaces and HR suffix', () => {
  const url = new URL(buildMapionMapCodeSearchUrl('60 635 628*37'));
  assert.equal(url.origin, 'https://www.mapion.co.jp');
  assert.equal(url.searchParams.get('q'), 'mapcode: 60 635 628*37');
});

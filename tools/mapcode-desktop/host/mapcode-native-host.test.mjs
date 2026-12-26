import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { PassThrough } from 'node:stream';
import {
  createNativeMessageHost,
  encodeNativeMessageFrame,
} from './mapcode-native-host.mjs';

const EXTENSION_ORIGIN = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/';
const REQUEST = {
  type: 'convert',
  requestId: 'd45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11',
  latitude: 35.681045,
  longitude: 139.767058,
};

function createHarness(convert) {
  const input = new PassThrough();
  const output = new PassThrough();
  const messages = [];
  let buffer = Buffer.alloc(0);
  output.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = os.endianness() === 'LE' ? buffer.readUInt32LE(0) : buffer.readUInt32BE(0);
      if (buffer.length < length + 4) return;
      const frame = buffer.subarray(4, length + 4);
      buffer = buffer.subarray(length + 4);
      messages.push(JSON.parse(frame.toString('utf8')));
    }
  });
  const host = createNativeMessageHost({
    input,
    output,
    callerOrigin: EXTENSION_ORIGIN,
    expectedExtensionOrigin: EXTENSION_ORIGIN,
    convert,
  });
  return { input, messages, host };
}

async function waitForMessage(messages) {
  const deadline = Date.now() + 1000;
  while (messages.length === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(messages.length, 1, 'expected one Native Messaging response');
}

test('production Native Host releases a MAPCODE only when the second lookup coordinates match at two decimals', async () => {
  const { input, messages, host } = createHarness(async ({ requestId, latitude, longitude }) => ({
    status: 'accepted',
    requestId,
    latitude,
    longitude,
    encodedCoordinates: '35.689320,139.769280',
    decodedCoordinates: '35.681044,139.767057',
    mapcode: '647 313*21',
  }));
  input.write(encodeNativeMessageFrame(REQUEST));
  await waitForMessage(messages);
  assert.deepEqual(messages[0], {
    type: 'result',
    requestId: REQUEST.requestId,
    latitude: REQUEST.latitude,
    longitude: REQUEST.longitude,
    mapcode: '647 313*21',
  });
  input.end();
  await host.done;
});

test('production Native Host rejects a MAPCODE when its second lookup resolves elsewhere', async () => {
  for (const decodedCoordinates of [
    '35.691045,139.767058',
    '35.681045,139.771058',
  ]) {
    const { input, messages, host } = createHarness(async ({ requestId, latitude, longitude }) => ({
      status: 'rejected',
      rejectionCode: 'MAPCODE_COORDINATE_MISMATCH',
      requestId,
      latitude,
      longitude,
      mapcode: '647 313*21',
      encodedCoordinates: '35.681045,139.767058',
      decodedCoordinates,
    }));
    input.write(encodeNativeMessageFrame(REQUEST));
    await waitForMessage(messages);
    assert.equal(messages[0].type, 'error');
    assert.equal(messages[0].requestId, REQUEST.requestId);
    assert.equal(messages[0].error.code, 'MAPCODE_COORDINATE_MISMATCH');
    input.end();
    await host.done;
  }
});

test('production Native Host requires decoded coordinates and first-pass evidence', async () => {
  for (const resultFields of [
    { encodedCoordinates: '35.681045,139.767058' },
    { decodedCoordinates: '35.681045,139.767058' },
    { encodedCoordinates: '35.681045,139.767058', decodedCoordinates: '91,139.767058' },
    { encodedCoordinates: '', decodedCoordinates: '35.681045,139.767058' },
  ]) {
    const { input, messages, host } = createHarness(async ({ requestId, latitude, longitude }) => ({
      status: 'accepted', requestId, latitude, longitude, mapcode: '647 313*21', ...resultFields,
    }));
    input.write(encodeNativeMessageFrame(REQUEST));
    await waitForMessage(messages);
    assert.equal(messages[0].type, 'error');
    assert.equal(messages[0].requestId, REQUEST.requestId);
    assert.equal(messages[0].error.code, 'INVALID_MAPCODE_RESPONSE');
    input.end();
    await host.done;
  }
});

test('production Native Host rejects first-pass agreement when MAPCODE round-trip coordinates disagree', async () => {
  const { input, messages, host } = createHarness(async ({ requestId, latitude, longitude }) => ({
    status: 'rejected',
    rejectionCode: 'MAPCODE_COORDINATE_MISMATCH',
    requestId,
    latitude,
    longitude,
    encodedCoordinates: '25.033974,121.564468',
    decodedCoordinates: '27.534034,142.229348',
    mapcode: '1093 117 537*82',
  }));
  input.write(encodeNativeMessageFrame({ ...REQUEST, latitude: 25.033964, longitude: 121.564468 }));
  await waitForMessage(messages);
  assert.equal(messages[0].type, 'error');
  assert.equal(messages[0].error.code, 'MAPCODE_COORDINATE_MISMATCH');
  input.end();
  await host.done;
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { accessToken, validAccess } from '../access.ts';

const passphrase = 'test-only-generated-owner-passphrase';

test('private access fails closed when the owner passphrase is unavailable or too short', () => {
  assert.equal(validAccess(accessToken(''), ''), false);
  assert.equal(validAccess(accessToken('1234'), '1234'), false);
  assert.equal(validAccess(accessToken(passphrase), undefined), false);
});

test('only an unexpired session signed for the configured passphrase is accepted', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-08T12:00:00Z') });
  const token = accessToken(passphrase);
  assert.equal(validAccess(token, passphrase), true);
  assert.equal(validAccess(token + '0', passphrase), false);
  assert.equal(validAccess(token, passphrase + '-rotated'), false);
  assert.equal(validAccess(undefined, passphrase), false);
  t.mock.timers.tick(30 * 24 * 60 * 60 * 1000);
  assert.equal(validAccess(token, passphrase), false);
});

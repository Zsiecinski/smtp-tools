import test from 'node:test';
import assert from 'node:assert/strict';
import { isMailchimpIntent, parseDcFromKey } from '../mailchimp.js';

test('parseDcFromKey extracts dc', () => {
  const ok = parseDcFromKey('abcd-us6');
  assert.equal(ok.ok, true);
  assert.equal(ok.dc, 'us6');
});

test('parseDcFromKey fails without suffix', () => {
  const bad = parseDcFromKey('no-suffix');
  assert.equal(bad.ok, false);
});

test('isMailchimpIntent true by host', () => {
  assert.equal(isMailchimpIntent({ host:'smtp.mailchimp.com' }), true);
});

test('isMailchimpIntent true by key suffix', () => {
  assert.equal(isMailchimpIntent({ pass:'abc-us17' }), true);
});



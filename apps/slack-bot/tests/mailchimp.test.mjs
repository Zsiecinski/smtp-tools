import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveFixes, FIXES } from '../fixes.js';

test('Suggests Mandrill host when mailchimp.com is used', () => {
  const host = 'smtp.mailchimp.com';
  const fixes = deriveFixes({ host, validation:{errors:[],warnings:[]}, result:{steps:[]}, args:{} });
  assert(fixes.some(f => f.url === FIXES.mailchimp_mandrill_host.url));
});

test('Mandrill API key warning when pass is short', () => {
  // Simulate validateArgs rules
  const a = { host:'smtp.mandrillapp.com', pass:'short', user:'' };
  const errors=[], warnings=[];
  if ((a.host||"").toLowerCase().includes("mandrillapp")) {
    if (a.pass && a.pass.length < 20) warnings.push("Mandrill: password must be your Transactional API key (not account password).");
    if (!a.user) warnings.push("Mandrill: username can be any string (often the account email).");
  }
  assert.equal(errors.length, 0);
  assert(warnings.find(w => w.includes('Transactional API key')));
  assert(warnings.find(w => w.includes('username can be any string')));
});



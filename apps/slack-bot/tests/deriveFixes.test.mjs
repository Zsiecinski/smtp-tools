import { test, describe } from 'node:test';
import assert from 'node:assert';
import { deriveFixes, FIXES } from '../fixes.js';

describe('deriveFixes', () => {
  test('SendGrid auth failure should suggest cred fixes', () => {
    const result = {
      steps: [
        { step: 'tcp_connect', ok: true },
        { step: 'starttls', ok: true },
        { step: 'auth_login', ok: false }
      ]
    };
    
    const fixes = deriveFixes({
      host: 'smtp.sendgrid.net',
      validation: { errors: [], warnings: [] },
      result,
      args: { host: 'smtp.sendgrid.net' }
    });
    
    assert(fixes.length > 0);
    assert(fixes.some(f => f.url === FIXES.sendgrid_creds.url));
  });

  test('Mandrill should suggest API key fix', () => {
    const result = {
      steps: [
        { step: 'tcp_connect', ok: true },
        { step: 'auth_login', ok: false }
      ]
    };
    
    const fixes = deriveFixes({
      host: 'smtp.mandrillapp.com',
      validation: { errors: [], warnings: [] },
      result,
      args: { host: 'smtp.mandrillapp.com' }
    });
    
    assert(fixes.length > 0);
    assert(fixes.some(f => f.url === FIXES.mandrill_smtp.url));
  });

  test('M365 auth failure should suggest M365 fixes', () => {
    const result = {
      steps: [
        { step: 'tcp_connect', ok: true },
        { step: 'starttls', ok: true },
        { step: 'auth_login', ok: false }
      ]
    };
    
    const fixes = deriveFixes({
      host: 'smtp.office365.com',
      validation: { errors: [], warnings: [] },
      result,
      args: { host: 'smtp.office365.com' }
    });
    
    assert(fixes.length > 0);
    assert(fixes.some(f => f.url === FIXES.m365_auth_smtp.url));
  });

  test('SES region placeholder should suggest region fix', () => {
    const fixes = deriveFixes({
      host: 'email-smtp.<region>.amazonaws.com',
      validation: { errors: [], warnings: [] },
      result: { steps: [] },
      args: { host: 'email-smtp.<region>.amazonaws.com' }
    });
    
    assert(fixes.length > 0);
    assert(fixes.some(f => f.url === FIXES.ses_regions.url));
  });

  test('STARTTLS failure should suggest TLS fix', () => {
    const result = {
      steps: [
        { step: 'tcp_connect', ok: true },
        { step: 'starttls', ok: false }
      ]
    };
    
    const fixes = deriveFixes({
      host: 'smtp.example.com',
      validation: { errors: [], warnings: [] },
      result,
      args: { host: 'smtp.example.com' }
    });
    
    assert(fixes.length > 0);
    assert(fixes.some(f => f.url === FIXES.starttls_troubleshoot.url));
  });

  test('Should de-duplicate fixes by URL', () => {
    const result = {
      steps: [
        { step: 'tcp_connect', ok: true },
        { step: 'auth_login', ok: false }
      ]
    };
    
    const fixes = deriveFixes({
      host: 'smtp.sendgrid.net',
      validation: { errors: [], warnings: [] },
      result,
      args: { host: 'smtp.sendgrid.net' }
    });
    
    const urls = fixes.map(f => f.url);
    const uniqueUrls = new Set(urls);
    assert.strictEqual(urls.length, uniqueUrls.size, 'Should not have duplicate URLs');
  });
});
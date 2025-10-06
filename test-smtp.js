// test-smtp.js - Test SMTP check locally
// This file is for local testing only - replace with your own API keys

import { smtpCheck } from './apps/slack-bot/index.js';

async function testBrevo() {
  console.log('🧪 Testing Brevo SMTP...');
  
  // Replace with your own Brevo API key
  const result = await smtpCheck({
    server: 'smtp-relay.brevo.com',
    port: 587,
    tls: 'starttls',
    from: 'your-email@yourdomain.com',
    to: 'test@example.com',
    username: 'your-email@yourdomain.com',
    password: 'YOUR_BREVO_API_KEY_HERE',
    doAuth: true,
    doSend: false
  });
  
  console.log('📊 Result:', JSON.stringify(result, null, 2));
}

async function testSendGrid() {
  console.log('🧪 Testing SendGrid SMTP...');
  
  // Replace with your own SendGrid API key
  const result = await smtpCheck({
    server: 'smtp.sendgrid.net',
    port: 587,
    tls: 'starttls',
    from: 'your-email@yourdomain.com',
    to: 'test@example.com',
    username: 'apikey',
    password: 'YOUR_SENDGRID_API_KEY_HERE',
    doAuth: true,
    doSend: false
  });
  
  console.log('📊 Result:', JSON.stringify(result, null, 2));
}

// Uncomment to run tests (after adding your API keys)
// testBrevo().then(() => testSendGrid()).catch(console.error);

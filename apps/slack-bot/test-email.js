import { sendTestEmailWithFixes } from './email-sender.js';

// Test configuration - replace with your actual SMTP settings
const testConfig = {
  host: 'smtp.gmail.com',
  port: 587,
  tls: 'starttls',
  from: 'your-email@gmail.com',
  to: 'recipient@example.com',
  user: 'your-email@gmail.com',
  pass: 'your-app-password' // Use Gmail App Password, not regular password
};

console.log('🧪 Testing email sending functionality...');
console.log('📧 Config:', { ...testConfig, pass: '[REDACTED]' });

try {
  const result = await sendTestEmailWithFixes(testConfig);
  
  if (result.success) {
    console.log('✅ Test email sent successfully!');
    console.log('📧 Message ID:', result.messageId);
    console.log('📤 Response:', result.response);
    console.log('✅ Accepted:', result.accepted);
    console.log('❌ Rejected:', result.rejected);
  } else {
    console.log('❌ Test email failed:');
    console.log('🚨 Error:', result.error);
    console.log('🔢 Code:', result.code);
  }
} catch (error) {
  console.error('💥 Test failed with error:', error.message);
}

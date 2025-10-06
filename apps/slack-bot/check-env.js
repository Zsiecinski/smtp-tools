import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.join(__dirname, '.env') });

console.log('🔍 Environment Variables Check');
console.log('================================');

const requiredVars = [
  'SLACK_BOT_TOKEN',
  'SLACK_SIGNING_SECRET', 
  'SLACK_APP_TOKEN'
];

let allPresent = true;

requiredVars.forEach(varName => {
  const value = process.env[varName];
  const status = value ? '✅' : '❌';
  const masked = value ? `${value.slice(0, 8)}... (${value.length} chars)` : 'MISSING';
  
  console.log(`${status} ${varName}: ${masked}`);
  
  if (!value) {
    allPresent = false;
  }
});

console.log('================================');
if (allPresent) {
  console.log('🎉 All required environment variables are present!');
  console.log('✅ Your bot should be ready to run.');
} else {
  console.log('❌ Some environment variables are missing.');
  console.log('📝 Please check your .env file and add the missing variables.');
}

// Check if .env file exists
import { existsSync } from 'fs';
const envFile = path.join(__dirname, '.env');
if (existsSync(envFile)) {
  console.log('📄 .env file found');
} else {
  console.log('❌ .env file not found - please create it from .env.example');
}

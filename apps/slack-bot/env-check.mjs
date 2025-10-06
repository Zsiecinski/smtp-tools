import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.join(__dirname, '.env') });

const mask = v => v ? `${v.slice(0,6)}… (len=${v.length})` : '(missing)';
console.log('BOT:', mask(process.env.SLACK_BOT_TOKEN), 'APP:', mask(process.env.SLACK_APP_TOKEN));

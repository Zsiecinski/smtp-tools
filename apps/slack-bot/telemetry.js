import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// In-memory counters
let counters = {
  providers: {},
  totalRuns: 0
};

// Track events every N runs
const PERSIST_INTERVAL = 10;
let runCount = 0;

/**
 * Track an event for telemetry
 * @param {Object} event - Event to track
 * @param {string} event.provider - Provider name
 * @param {string} event.reason - Failure reason or 'success'
 * @param {string} event.host - SMTP host
 */
export function track(event) {
  const { provider, reason, host } = event;
  
  // Initialize provider if not exists
  if (!counters.providers[provider]) {
    counters.providers[provider] = {
      failures: {},
      totalRuns: 0
    };
  }
  
  // Increment counters
  counters.providers[provider].totalRuns++;
  counters.totalRuns++;
  
  if (reason !== 'success') {
    if (!counters.providers[provider].failures[reason]) {
      counters.providers[provider].failures[reason] = 0;
    }
    counters.providers[provider].failures[reason]++;
  }
  
  runCount++;
  
  // Persist periodically
  if (runCount >= PERSIST_INTERVAL) {
    persist();
    runCount = 0;
  }
}

/**
 * Get current telemetry snapshot
 * @returns {Object} Current counters
 */
export function snapshot() {
  return JSON.parse(JSON.stringify(counters));
}

/**
 * Persist telemetry data to file
 */
async function persist() {
  try {
    const dataDir = join(__dirname, '.data');
    await mkdir(dataDir, { recursive: true });
    
    const filePath = join(dataDir, 'telemetry.json');
    const data = {
      ...counters,
      lastUpdated: new Date().toISOString()
    };
    
    await writeFile(filePath, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('Failed to persist telemetry:', error.message);
  }
}

/**
 * Determine provider from host
 * @param {string} host - SMTP host
 * @returns {string} Provider name
 */
export function getProviderFromHost(host) {
  if (!host) return 'custom';
  
  const h = host.toLowerCase();
  if (h.includes('sendgrid')) return 'sendgrid';
  if (h.includes('office365') || h.includes('outlook')) return 'office365';
  if (h.includes('amazonaws.com')) return 'amazon';
  if (h.includes('brevo')) return 'brevo';
  if (h.includes('mandrill')) return 'mandrill';
  return 'custom';
}

/**
 * Determine failure reason from SMTP result
 * @param {Object} result - SMTP check result
 * @returns {string} Failure reason or 'success'
 */
export function getFailureReason(result) {
  if (!result?.steps) return 'input_error';
  
  const failedStep = result.steps.find(s => s.ok === false);
  if (!failedStep) return 'success';
  
  switch (failedStep.step) {
    case 'tcp_connect':
      return 'tcp_connect_fail';
    case 'starttls':
      return 'starttls_fail';
    case 'auth_login':
      return 'auth_fail';
    case 'send':
      return 'send_fail';
    default:
      return 'input_error';
  }
}

// Popup script for Evey SMTP Slash Builder
// Handles UI interactions and generates Slack commands

// Provider configurations
const PROVIDERS = {
  'brevo_service': {
    name: 'Brevo',
    host: 'smtp-relay.brevo.com',
    port: '587',
    tls: 'starttls',
    hint: 'Uses Brevo API (xkeysib-...) for authentication'
  },
  'send_grid_service': {
    name: 'SendGrid',
    host: 'smtp.sendgrid.net',
    port: '587',
    tls: 'starttls',
    hint: 'Uses SendGrid API key as password with user=apikey'
  },
  'aws_ses_service': {
    name: 'Amazon SES',
    host: 'email-smtp.<region>.amazonaws.com',
    port: '587',
    tls: 'starttls',
    hint: 'Use your AWS SES SMTP credentials'
  },
  'mailchimp_service': {
    name: 'Mailchimp',
    host: 'smtp.mandrillapp.com',
    port: '587',
    tls: 'ssl',
    hint: 'Use your Mandrill Transactional API key as password'
  },
  'gmail_service': {
    name: 'Gmail',
    host: 'smtp.gmail.com',
    port: '587',
    tls: 'starttls',
    hint: 'Use your full Gmail address as username and App Password (not regular password)'
  },
  'gmail_workspace_service': {
    name: 'Gmail Workspace Relay',
    host: 'smtp-relay.gmail.com',
    port: '587',
    tls: 'starttls',
    hint: 'Usually IP-whitelisted, no authentication required'
  },
  'office365_service': {
    name: 'Office 365',
    host: 'smtp.office365.com',
    port: '587',
    tls: 'starttls',
    hint: 'Use your Office 365 email address and App Password (16 lowercase letters, no symbols)'
  },
  'smtp_service': {
    name: 'Custom SMTP',
    host: '',
    port: '587',
    tls: 'starttls',
    hint: 'Enter your custom SMTP server details'
  }
};

// DOM elements
let elements = {};
let currentProvider = null;
let scrapeData = null;
let generatedCommand = '';

// Initialize popup
document.addEventListener('DOMContentLoaded', init);

async function init() {
  console.log('Initializing popup...');
  
  // Get DOM elements
  elements = {
    providerBanner: document.getElementById('providerBanner'),
    command: document.getElementById('command'),
    copyBtn: document.getElementById('copyCommand'),
    status: document.getElementById('statusMessage'),
    generateCommand: document.getElementById('generateCommand'),
    validationStatus: document.getElementById('validationStatus'),
    validationMessage: document.getElementById('validationMessage'),
    copyValidationBtn: document.getElementById('copyValidationMessage'),
    notes: document.getElementById('notes'),
    notesContent: document.getElementById('notesContent')
  };
  
  console.log('All elements found:', elements);
  console.log('Generate Command button element:', elements.generateCommand);
  console.log('Generate Command button exists:', !!elements.generateCommand);
  
  if (!elements.generateCommand) {
    console.error('Generate Command button not found!');
    return;
  }
  
  // Add event listeners
  elements.copyBtn.addEventListener('click', copyToClipboard);
  elements.copyValidationBtn.addEventListener('click', copyValidationMessage);
  elements.generateCommand.addEventListener('click', () => {
    console.log('Generate Command button clicked!');
    generateCommand();
  });
  
  // Load any previously scraped data
  await loadScrapeData();
  
  // Initial command update
  updateCommandDisplay();
  
  console.log('Popup initialized successfully');
}

// Execute script in all frames to find the right one
async function execInAllFrames(func) {
  console.log('execInAllFrames called');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  console.log('Current tab for execInAllFrames:', tab.url);
  
  const frames = await chrome.webNavigation.getAllFrames({ tabId: tab.id });
  console.log('Frames for execInAllFrames:', frames.length, frames.map(f => ({ id: f.frameId, url: f.url })));
  
  const results = [];
  
  for (const frame of frames) {
    try {
      console.log(`Executing script in frame ${frame.frameId}: ${frame.url}`);
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [frame.frameId] },
        func
      });
      console.log(`Frame ${frame.frameId} result:`, res?.result);
      results.push({ frameId: frame.frameId, url: frame.url, result: res?.result });
    } catch (e) {
      console.log(`Frame ${frame.frameId} execution failed:`, e.message);
      results.push({ frameId: frame.frameId, url: frame.url, result: null, error: e.message });
    }
  }
  
  console.log('execInAllFrames returning:', results);
  return results;
}

// Original working test scraper function
const testScraper = async (showStatusMessages = true) => {
  console.log('Test Scraper function called!');
  if (showStatusMessages) {
  showStatus('Testing scraper...', 'info');
  }
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log('Current tab for test:', tab.url);
    
    // Execute the fresh scrape function in all frames
    const results = await execInAllFrames(async () => {
      console.log('Running fresh scrape in frame:', location.origin);
      const payload = { origin: location.origin, url: location.href, data: {} };
      
      if (location.origin.includes("evey") || location.origin.includes("staytuned")) {
        console.log("Running fresh scrape in Evey app origin");
        const heading = await waitFor('h1, [role="heading"]').catch(() => null);
        payload.data.pageHeading = heading?.textContent?.trim() || "";
        const pick = (sels) => sels.map(s => document.querySelector(s)).find(Boolean);
        const senderEl = pick(['input[name="sender_email"]','input#sender_email','input[placeholder*="email"]']);
        const fromEl   = pick(['input[name="from_name"]','input#from_name','input[placeholder*="from"]']);
        const replyEl  = pick(['input[name="reply_to"]','input#reply_to','input[placeholder*="reply"]']);
        payload.data.senderEmail = senderEl?.value ?? "";
        payload.data.fromName    = fromEl?.value ?? "";
        payload.data.replyTo     = replyEl?.value ?? "";
        payload.data.switches = [...document.querySelectorAll('[role="switch"]')].map(s => ({
          label: s.getAttribute('aria-label') || s.textContent?.trim() || '',
          checked: s.getAttribute('aria-checked') || ''
        }));
        
        // Scrape provider-specific fields
        const getProviderSelect = () => {
          const selectors = ['#PolarisSelect1', 'select[id*="PolarisSelect"]', 'select[data-testid*="provider"]', 'select[data-testid*="service"]', 'select[name*="provider"]', 'select[name*="service"]', 'select'];
          for (const selector of selectors) {
            const select = document.querySelector(selector);
            if (select && select.options && select.options.length > 0) {
              const selectedOption = select.options[select.selectedIndex];
              if (selectedOption && selectedOption.value) return selectedOption.value;
            }
          }
          return '';
        };
        
        const getFromEmail = () => {
          const emailSelectors = ['#PolarisTextField3', '#PolarisTextField9', '#PolarisTextField12', 'input[id*="PolarisTextField"]', 'input[type="email"]', 'input[name*="email"]', 'input[name*="from"]', 'input[data-testid*="email"]', 'input[data-testid*="from"]', 'input[placeholder*="email"]', 'input[placeholder*="from"]'];
          for (const selector of emailSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value && field.value.includes('@')) return field.value;
          }
          return '';
        };
        
        const getSesRegion = () => {
          const selectors = ['#PolarisSelect3', 'select[id*="PolarisSelect"]', 'select[data-testid*="region"]', 'select[name*="region"]', 'select'];
          for (const selector of selectors) {
            const select = document.querySelector(selector);
            if (select && select.options && select.options.length > 0) {
              const selectedOption = select.options[select.selectedIndex];
              if (selectedOption && selectedOption.value && (selectedOption.value.includes('us-') || selectedOption.value.includes('eu-') || selectedOption.value.includes('ap-') || selectedOption.value.includes('ca-'))) {
                return selectedOption.value;
              }
            }
          }
          return '';
        };
        
        const getCustomHost = () => {
          // Look for SMTP host fields specifically - prioritize fields that look like SMTP servers
          const hostSelectors = [
            '#PolarisTextField4',  // Specific SMTP host field
            'input[name*="host"]',
            'input[name*="server"]', 
            'input[data-testid*="host"]',
            'input[data-testid*="server"]',
            'input[placeholder*="host"]',
            'input[placeholder*="server"]',
            'input[placeholder*="smtp"]'
          ];
          
          for (const selector of hostSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value) {
              const value = field.value.toLowerCase();
              // Prioritize values that look like SMTP servers
              if (value.includes('smtp') || value.includes('mail') || value.includes('relay')) {
                return field.value;
              }
            }
          }
          
          // Fallback: look for any field with a value that looks like an SMTP server
          const allTextFields = document.querySelectorAll('input[id*="PolarisTextField"]');
          for (const field of allTextFields) {
            if (field && field.value) {
              const value = field.value.toLowerCase();
              // Check if it looks like an SMTP server (contains smtp, mail, or relay)
              if ((value.includes('smtp') || value.includes('mail') || value.includes('relay')) && 
                  !value.includes('@') && // Not an email address
                  value.includes('.')) { // Contains dots (like a hostname)
                return field.value;
              }
            }
          }
          
          return '';
        };
        
        const getCustomDomain = () => {
          const domainSelectors = ['#PolarisTextField6', 'input[id*="PolarisTextField"]', 'input[name*="domain"]', 'input[data-testid*="domain"]', 'input[placeholder*="domain"]'];
          for (const selector of domainSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value && field.value.includes('.')) return field.value;
          }
          return '';
        };
        
        const getCustomUser = () => {
          // More specific selectors for username field
          const userSelectors = [
            '#PolarisTextField10',  // Username field (based on image)
            'input[name="username"]',
            'input[name="user"]', 
            'input[placeholder*="username"]',
            'input[placeholder*="Username"]',
            'input[placeholder*="user"]',
            'input[placeholder*="User"]',
            'input[data-testid*="username"]',
            'input[data-testid*="user"]',
            '#PolarisTextField7',   // Fallback
            'input[id*="PolarisTextField"]'
          ];
          
          // First, try to find fields that look like usernames (not emails, not passwords)
          for (const selector of userSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value) {
              const value = field.value.trim();
              // Skip if it looks like an email address
              if (value.includes('@')) {
                continue;
              }
              // Skip if it looks like a password (too long or has special chars)
              if (value.length > 20 || /[!@#$%^&*(),.?":{}|<>]/.test(value)) {
                continue;
              }
              console.log('Found username field:', selector, 'value:', value);
              return value;
            }
          }
          
          // Fallback: look for any text input that doesn't look like email or password
          const allTextFields = document.querySelectorAll('input[type="text"], input[type="email"]');
          for (const field of allTextFields) {
            if (field && field.value) {
              const value = field.value.trim();
              // Skip emails
              if (value.includes('@')) {
                continue;
              }
              // Skip if it looks like a password
              if (value.length > 20 || /[!@#$%^&*(),.?":{}|<>]/.test(value)) {
                continue;
              }
              // Skip if it looks like a hostname (contains dots)
              if (value.includes('.')) {
                continue;
              }
              // This might be a username
              console.log('Found potential username field:', field.id || field.name, 'value:', value);
              return value;
            }
          }
          
          return '';
        };
        
        const hasPasswordField = () => {
          const passwordField = document.querySelector('input[type="password"]');
          return !!passwordField;
        };
        
        const getApiToken = () => {
          // Look for API Token field - usually the first text field after provider selection
          const tokenSelectors = [
            'input[placeholder*="API token"]',
            'input[placeholder*="API Token"]', 
            'input[name*="api_token"]',
            'input[name*="apiToken"]',
            'input[id*="api_token"]',
            'input[id*="apiToken"]',
            '#PolarisTextField2',
            '#PolarisTextField10',
            '#PolarisTextField11'
          ];
          for (const selector of tokenSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value) {
              const value = field.value.toLowerCase();
              // Skip if this looks like an SMTP host (Office 365 case)
              if (value.includes('smtp') || value.includes('mail') || value.includes('relay')) {
                continue;
              }
              return field.value;
            }
          }
          return '';
        };
        
        const getSecretApiToken = () => {
          // Look for Secret API Token field - usually the second text field
          const secretTokenSelectors = [
            'input[placeholder*="Secret API token"]',
            'input[placeholder*="Secret API Token"]',
            'input[name*="secret_api_token"]',
            'input[name*="secretApiToken"]',
            'input[id*="secret_api_token"]',
            'input[id*="secretApiToken"]',
            '#PolarisTextField3',
            '#PolarisTextField11',
            '#PolarisTextField12'
          ];
          for (const selector of secretTokenSelectors) {
            const field = document.querySelector(selector);
            if (field && field.value) return field.value;
          }
          return '';
        };
        
        const getPassword = () => {
          const passwordField = document.querySelector('input[type="password"]');
          if (passwordField) return passwordField.value || '';
          return '';
        };
        
        const getOffice365Host = () => {
          // Look for Office 365 SMTP host in any field that contains smtp.office365.com
          const allTextFields = document.querySelectorAll('input[id*="PolarisTextField"]');
          for (const field of allTextFields) {
            if (field && field.value) {
              const value = field.value.toLowerCase();
              if (value === 'smtp.office365.com') {
                return field.value;
              }
            }
          }
          return '';
        };
        
        payload.data.providerSelect = getProviderSelect();
        payload.data.fromEmail = getFromEmail();
        payload.data.toEmail = getToEmail();
        payload.data.sesRegion = getSesRegion();
        payload.data.customHost = getCustomHost();
        payload.data.customDomain = getCustomDomain();
        payload.data.customUser = getCustomUser();
        payload.data.passPresent = hasPasswordField();
        payload.data.apiToken = getApiToken();
        payload.data.secretApiToken = getSecretApiToken();
        payload.data.password = getPassword();
        payload.data.office365Host = getOffice365Host();
        
        console.log("Fresh scrape data:", payload.data);
      } else {
        console.log("Running fresh scrape in other origin");
        payload.data.providerSelect = getProviderSelect();
        payload.data.fromEmail = getFromEmail();
        payload.data.toEmail = getToEmail();
        payload.data.sesRegion = getSesRegion();
        payload.data.customHost = getCustomHost();
        payload.data.customDomain = getCustomDomain();
        payload.data.customUser = getCustomUser();
        payload.data.passPresent = hasPasswordField();
        payload.data.apiToken = getApiToken();
        payload.data.secretApiToken = getSecretApiToken();
        payload.data.password = getPassword();
        payload.data.office365Host = getOffice365Host();
        console.log("Fresh scrape data (other origin):", payload.data);
      }
      
      return payload;
    });
    
    console.log('Test scraper results:', results);
    
    // Find the best result
    const bestResult = results.find(r => r.result && r.result.data && (
      r.result.data.providerSelect || 
      r.result.data.fromEmail || 
      r.result.data.customHost ||
      r.result.data.senderEmail ||
      r.result.data.fromName ||
      r.result.data.customUser ||
      r.result.data.office365Host ||
      r.result.data.customDomain ||
      r.result.data.apiToken ||
      r.result.data.password
    ));
    
    if (bestResult) {
      const scrapeData = bestResult.result.data;
      console.log('Best test result:', scrapeData);
      
      // Generate command from scraped data
      generatedCommand = buildCommandFromScrapedData(scrapeData);
      updateCommandDisplay();
      if (showStatusMessages) {
      showStatus(`Settings scraped from ${bestResult.result.origin}`, 'success');
      }
    } else {
      console.log('No valid SMTP data found in test');
      if (showStatusMessages) {
      showStatus('No SMTP settings detected. Navigate to Evey Email Settings page', 'error');
      }
    }
    
  } catch (error) {
    console.error('Test scraper error:', error);
    if (showStatusMessages) {
    showStatus('Test scraper error: ' + error.message, 'error');
    }
  }
};

const scrapeSettings = async (showStatusMessages = true) => {
  console.log('Scrape & Test function called!');
  if (showStatusMessages) {
  showStatus('Scraping settings from all frames...', 'info');
  }
  
  try {
    console.log('Getting current tab...');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log('Current tab:', tab.url);
    
    // Clear old results first to get fresh data
    console.log('Clearing old results...');
    const keyFor = (tabId) => `scrape:${tabId}`;
    await chrome.storage.session.remove(keyFor(tab.id));
    
    // Force content scripts to re-run by injecting a fresh scrape function
    console.log('Re-injecting fresh scrape function...');
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: () => {
          // Force a fresh scrape by running the main scraping logic
          const DIAGNOSTICS = true;
          const dlog = (...args) => DIAGNOSTICS && console.log("[FRESH-SCRAPE]", ...args);
          const waitFor = (sel, root = document, timeout = 15000) =>
            new Promise((resolve, reject) => {
              const el = root.querySelector(sel);
              if (el) return resolve(el);
              const obs = new MutationObserver((_, observer) => {
                const el = root.querySelector(sel);
                if (el) { observer.disconnect(); resolve(el); }
              });
              obs.observe(root, { childList: true, subtree: true });
              setTimeout(() => { obs.disconnect(); reject(new Error('Timeout')); }, timeout);
            });

          (async () => {
            try {
              dlog("FRESH SCRAPE - origin=", location.origin, "frameId=", window.name || 'main');
              const payload = { origin: location.origin, url: location.href, data: {} };

              if (location.origin.endsWith("admin.shopify.com")) {
                dlog("Running fresh scrape in Shopify Admin origin");
                const nav = await waitFor('nav.Polaris-Navigation').catch(() => null);
                payload.data.navItems = nav ? [...nav.querySelectorAll('.Polaris-Navigation__Item .Polaris-Text--bodyMd')]
                  .map(n => n.textContent.trim()).filter(Boolean) : [];
                const appIframe = document.querySelector('iframe[name="app-iframe"]');
                payload.data.appFrameSrc = appIframe?.src || null;
                dlog("fresh admin data", payload.data);
              }

              if (location.origin.includes("evey") || location.origin.includes("staytuned")) {
                dlog("Running fresh scrape in Evey app origin");
                const heading = await waitFor('h1, [role="heading"]').catch(() => null);
                payload.data.pageHeading = heading?.textContent?.trim() || "";
                const pick = (sels) => sels.map(s => document.querySelector(s)).find(Boolean);
                const senderEl = pick(['input[name="sender_email"]','input#sender_email','input[placeholder*="email"]']);
                const fromEl   = pick(['input[name="from_name"]','input#from_name','input[placeholder*="from"]']);
                const replyEl  = pick(['input[name="reply_to"]','input#reply_to','input[placeholder*="reply"]']);
                payload.data.senderEmail = senderEl?.value ?? "";
                payload.data.fromName    = fromEl?.value ?? "";
                payload.data.replyTo     = replyEl?.value ?? "";
                payload.data.switches = [...document.querySelectorAll('[role="switch"]')].map(s => ({
                  label: s.getAttribute('aria-label') || s.textContent?.trim() || '',
                  checked: s.getAttribute('aria-checked') || ''
                }));
                
                // Scrape provider-specific fields
                const getProviderSelect = () => {
                  const selectors = ['#PolarisSelect1', 'select[id*="PolarisSelect"]', 'select[data-testid*="provider"]', 'select[data-testid*="service"]', 'select[name*="provider"]', 'select[name*="service"]', 'select'];
                  for (const selector of selectors) {
                    const select = document.querySelector(selector);
                    if (select && select.options && select.options.length > 0) {
                      const selectedOption = select.options[select.selectedIndex];
                      if (selectedOption && selectedOption.value) return selectedOption.value;
                    }
                  }
                  return '';
                };
                
                const getFromEmail = () => {
                  const emailSelectors = ['#PolarisTextField3', '#PolarisTextField9', '#PolarisTextField12', 'input[id*="PolarisTextField"]', 'input[type="email"]', 'input[name*="email"]', 'input[name*="from"]', 'input[data-testid*="email"]', 'input[data-testid*="from"]', 'input[placeholder*="email"]', 'input[placeholder*="from"]'];
                  for (const selector of emailSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value && field.value.includes('@')) return field.value;
                  }
                  return '';
                };
                
                const getSesRegion = () => {
                  const selectors = ['#PolarisSelect3', 'select[id*="PolarisSelect"]', 'select[data-testid*="region"]', 'select[name*="region"]', 'select'];
                  for (const selector of selectors) {
                    const select = document.querySelector(selector);
                    if (select && select.options && select.options.length > 0) {
                      const selectedOption = select.options[select.selectedIndex];
                      if (selectedOption && selectedOption.value && (selectedOption.value.includes('us-') || selectedOption.value.includes('eu-') || selectedOption.value.includes('ap-') || selectedOption.value.includes('ca-'))) {
                        return selectedOption.value;
                      }
                    }
                  }
                  return '';
                };
                
                const getCustomHost = () => {
                  // Look for SMTP host fields specifically - prioritize fields that look like SMTP servers
                  const hostSelectors = [
                    '#PolarisTextField4',  // Specific SMTP host field
                    'input[name*="host"]',
                    'input[name*="server"]', 
                    'input[data-testid*="host"]',
                    'input[data-testid*="server"]',
                    'input[placeholder*="host"]',
                    'input[placeholder*="server"]',
                    'input[placeholder*="smtp"]'
                  ];
                  
                  for (const selector of hostSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value) {
                      const value = field.value.toLowerCase();
                      // Prioritize values that look like SMTP servers
                      if (value.includes('smtp') || value.includes('mail') || value.includes('relay')) {
                        return field.value;
                      }
                    }
                  }
                  
                  // Fallback: look for any field with a value that looks like an SMTP server
                  const allTextFields = document.querySelectorAll('input[id*="PolarisTextField"]');
                  for (const field of allTextFields) {
                    if (field && field.value) {
                      const value = field.value.toLowerCase();
                      // Check if it looks like an SMTP server (contains smtp, mail, or relay)
                      if ((value.includes('smtp') || value.includes('mail') || value.includes('relay')) && 
                          !value.includes('@') && // Not an email address
                          value.includes('.')) { // Contains dots (like a hostname)
                        return field.value;
                      }
                    }
                  }
                  
                  return '';
                };
                
                const getCustomDomain = () => {
                  const domainSelectors = ['#PolarisTextField6', 'input[id*="PolarisTextField"]', 'input[name*="domain"]', 'input[data-testid*="domain"]', 'input[placeholder*="domain"]'];
                  for (const selector of domainSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value && field.value.includes('.')) return field.value;
                  }
                  return '';
                };
                
                const getCustomUser = () => {
                  const userSelectors = ['#PolarisTextField7', 'input[id*="PolarisTextField"]', 'input[name*="user"]', 'input[name*="username"]', 'input[data-testid*="user"]', 'input[data-testid*="username"]', 'input[placeholder*="user"]', 'input[placeholder*="username"]'];
                  for (const selector of userSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value) return field.value;
                  }
                  return '';
                };
                
                const hasPasswordField = () => {
                  const passwordField = document.querySelector('input[type="password"]');
                  return !!passwordField;
                };
                
                const getApiToken = () => {
                  // Look for API Token field - usually the first text field after provider selection
                  const tokenSelectors = [
                    'input[placeholder*="API token"]',
                    'input[placeholder*="API Token"]', 
                    'input[name*="api_token"]',
                    'input[name*="apiToken"]',
                    'input[id*="api_token"]',
                    'input[id*="apiToken"]',
                    '#PolarisTextField2',
                    '#PolarisTextField10',
                    '#PolarisTextField11'
                  ];
                  for (const selector of tokenSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value) return field.value;
                  }
                  return '';
                };
                
                const getSecretApiToken = () => {
                  // Look for Secret API Token field - usually the second text field
                  const secretTokenSelectors = [
                    'input[placeholder*="Secret API token"]',
                    'input[placeholder*="Secret API Token"]',
                    'input[name*="secret_api_token"]',
                    'input[name*="secretApiToken"]',
                    'input[id*="secret_api_token"]',
                    'input[id*="secretApiToken"]',
                    '#PolarisTextField3',
                    '#PolarisTextField11',
                    '#PolarisTextField12'
                  ];
                  for (const selector of secretTokenSelectors) {
                    const field = document.querySelector(selector);
                    if (field && field.value) return field.value;
                  }
                  return '';
                };
                
                const getPassword = () => {
                  const passwordField = document.querySelector('input[type="password"]');
                  if (passwordField) return passwordField.value || '';
                  return '';
                };
                
                payload.data.providerSelect = getProviderSelect();
                payload.data.fromEmail = getFromEmail();
                payload.data.sesRegion = getSesRegion();
                payload.data.customHost = getCustomHost();
                payload.data.customDomain = getCustomDomain();
                payload.data.customUser = getCustomUser();
                payload.data.passPresent = hasPasswordField();
                payload.data.apiToken = getApiToken();
                payload.data.secretApiToken = getSecretApiToken();
                payload.data.password = getPassword();
                dlog("fresh app data", payload.data);
              }
              
              chrome.runtime.sendMessage({ type: "scrapeResult", payload: payload });
              dlog("Sent fresh scrape result to background");
    } catch (e) {
              dlog("fresh scrape error", e);
              chrome.runtime.sendMessage({ type: "scrapeResult", payload: { origin: location.origin, url: location.href, error: String(e) } });
            }
          })();
        }
      });
    } catch (e) {
      console.log('Fresh scrape injection failed:', e.message);
    }
    
    // Wait a moment for content scripts to run and send fresh data
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Request merged results from background script
    console.log('Requesting merged scrape results...');
    console.log('Current tab ID:', tab.id);
    const results = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'getScrapeResults', tabId: tab.id }, (response) => {
        console.log('Response from background:', response);
        if (chrome.runtime.lastError) {
          console.error('Chrome runtime error:', chrome.runtime.lastError);
        }
        resolve(response || []);
      });
    });
    
    console.log('Received merged results:', results);
    
    // Display all results for debugging
    if (results.length > 0) {
      console.log('=== ALL FRAME RESULTS ===');
      results.forEach((result, i) => {
        console.log(`--- Frame ${i} (${result.frameId}) ---`);
        console.log(`Origin: ${result.origin}`);
        console.log(`Data:`, result.data);
      });
      console.log('=== END RESULTS ===');
    }
    
    if (results.length > 0) {
      // Debug: Log all results with their data
      console.log('=== ANALYZING RESULTS ===');
      results.forEach((result, i) => {
        console.log(`Frame ${i} (${result.frameId}):`, {
          origin: result.origin,
          hasData: !!result.data,
          dataKeys: result.data ? Object.keys(result.data) : [],
          providerSelect: result.data?.providerSelect,
          fromEmail: result.data?.fromEmail,
          customHost: result.data?.customHost,
          senderEmail: result.data?.senderEmail,
          fullData: result.data
        });
      });
      
      // Find the best result by looking for any SMTP-related data
      const sortedResults = results
        .filter(r => r.data && (
          r.data.providerSelect || 
          r.data.fromEmail || 
          r.data.customHost ||
          r.data.senderEmail ||
          r.data.fromName ||
          r.data.customUser ||
          r.data.apiToken ||
          r.data.password ||
          r.data.office365Host ||
          r.data.customDomain
        ))
        .sort((a, b) => {
          // Prioritize by frame ID (higher = more recent)
          if (a.frameId !== b.frameId) return b.frameId - a.frameId;
          
          // Then prioritize by data completeness
          const aScore = getProviderCompletenessScore(a.data);
          const bScore = getProviderCompletenessScore(b.data);
          return bScore - aScore;
        });
      
      const bestResult = sortedResults[0];
      console.log('Filtered results count:', sortedResults.length);
    console.log('Best result found:', bestResult);
    
    if (bestResult) {
        const scrapeData = bestResult.data;
      console.log('Best scraped data:', scrapeData);
      
      // Generate command from scraped data
      generatedCommand = buildCommandFromScrapedData(scrapeData);
      updateCommandDisplay();
      if (showStatusMessages) {
        showStatus(`Settings scraped from ${bestResult.origin}`, 'success');
      }
      } else {
        console.log('No valid SMTP data found in any frame');
      if (showStatusMessages) {
        showStatus('No SMTP settings detected. Navigate to Evey Email Settings page', 'error');
      }
      }
    } else {
      console.log('No results received from background');
      if (showStatusMessages) {
      showStatus('No data available. Make sure you are on a supported page', 'error');
      }
    }
    
  } catch (error) {
    console.error('Scraping error:', error);
    if (showStatusMessages) {
    showStatus('Scraping error: ' + error.message, 'error');
    }
  }
};

// Helper functions for scraping (these will be injected into frames)
function getProviderSelect() {
  // Look for the provider select dropdown with multiple fallback selectors
  const selectors = [
    '#PolarisSelect1',
    'select[id*="PolarisSelect"]',
    'select[data-testid*="provider"]',
    'select[data-testid*="service"]',
    'select[name*="provider"]',
    'select[name*="service"]',
    'select'
  ];
  
  for (const selector of selectors) {
    const select = document.querySelector(selector);
    if (select && select.options && select.options.length > 0) {
      const selectedOption = select.options[select.selectedIndex];
      if (selectedOption && selectedOption.value) {
        return selectedOption.value;
      }
    }
  }
  
  // Also check for text content that might indicate provider
  const providerTexts = ['Mailchimp', 'Brevo', 'SendGrid', 'Amazon SES', 'Custom SMTP'];
  for (const text of providerTexts) {
    const element = Array.from(document.querySelectorAll('*')).find(el => 
      el.textContent && el.textContent.includes(text)
    );
    if (element) {
      // Try to find a nearby select or input
      const nearbySelect = element.closest('form')?.querySelector('select') || 
                          element.parentElement?.querySelector('select') ||
                          element.querySelector('select');
      if (nearbySelect && nearbySelect.options) {
        const selectedOption = nearbySelect.options[nearbySelect.selectedIndex];
        if (selectedOption && selectedOption.value) {
          return selectedOption.value;
        }
      }
    }
  }
  
  return '';
}

function getFromEmail() {
  // Look for from email field - should be the first email field (not "Enter email address")
  const emailFields = document.querySelectorAll('input[type="email"], input[placeholder*="email"], input[id*="PolarisTextField"]');
  
  for (const field of emailFields) {
    if (field && field.value && field.value.includes('@')) {
      // Skip fields with "Enter email address" placeholder (those are "to" fields)
      if (field.placeholder && field.placeholder.includes('Enter email address')) {
        continue;
      }
      console.log('Found from email field:', field.id, field.placeholder, field.value);
      return field.value;
    }
  }
  
  // Fallback to specific selectors
  const emailSelectors = [
    '#PolarisTextField3',  // Mailchimp
    '#PolarisTextField9',  // Custom SMTP
    '#PolarisTextField12', // Other providers
    'input[name*="from"]',
    'input[data-testid*="from"]'
  ];
  
  for (const selector of emailSelectors) {
    const field = document.querySelector(selector);
    if (field && field.value && field.value.includes('@')) {
      console.log('Found from email field (fallback):', selector, field.value);
      return field.value;
    }
  }
  
  return '';
}

function getToEmail() {
  // Look for to email field - should have "Enter email address" placeholder
  const toEmailFields = document.querySelectorAll('input[placeholder*="Enter email address"]');
  
  for (const field of toEmailFields) {
    if (field && field.value && field.value.includes('@')) {
      console.log('Found to email field:', field.id, field.placeholder, field.value);
      return field.value;
    }
  }
  
  // Fallback to specific selectors
  const emailSelectors = [
    '#PolarisTextField1',  // To email field
    'input[placeholder*="to"]',
    'input[name*="to"]',
    'input[data-testid*="to"]'
  ];
  
  for (const selector of emailSelectors) {
    const field = document.querySelector(selector);
    if (field && field.value && field.value.includes('@')) {
      console.log('Found to email field (fallback):', selector, field.value);
      return field.value;
    }
  }
  
  return '';
}

function getSesRegion() {
  // Look for SES region select with fallback selectors
  const selectors = [
    '#PolarisSelect2',  // AWS region select
    '#PolarisSelect3',
    'select[id*="PolarisSelect"]',
    'select[data-testid*="region"]',
    'select[name*="region"]',
    'select'
  ];
  
  for (const selector of selectors) {
    const select = document.querySelector(selector);
    if (select && select.options && select.options.length > 0) {
      const selectedOption = select.options[select.selectedIndex];
      if (selectedOption && selectedOption.value && 
          (selectedOption.value.includes('us-') || selectedOption.value.includes('eu-') || 
           selectedOption.value.includes('ap-') || selectedOption.value.includes('ca-') ||
           selectedOption.value.includes('af-') || selectedOption.value.includes('me-') ||
           selectedOption.value.includes('sa-'))) {
        console.log('Found SES region:', selectedOption.value);
        return selectedOption.value;
      }
    }
  }
  
  // Also try to find by looking for AWS region text
  const regionTexts = document.querySelectorAll('.Polaris-Select__SelectedOption');
  for (const textEl of regionTexts) {
    const text = textEl.textContent;
    if (text && (text.includes('us-') || text.includes('eu-') || text.includes('ap-'))) {
      // Extract region from text like "Europe (Ireland) - eu-west-1"
      const match = text.match(/- ([a-z]+-[a-z]+-[0-9]+)$/);
      if (match) {
        console.log('Found SES region from text:', match[1]);
        return match[1];
      }
    }
  }
  
  return '';
}

function getCustomHost() {
  // Look for custom SMTP host field with fallback selectors
  const hostSelectors = [
    '#PolarisTextField4',
    'input[id*="PolarisTextField"]',
    'input[name*="host"]',
    'input[name*="server"]',
    'input[data-testid*="host"]',
    'input[data-testid*="server"]',
    'input[placeholder*="host"]',
    'input[placeholder*="server"]'
  ];
  
  for (const selector of hostSelectors) {
    const field = document.querySelector(selector);
    if (field && field.value && (field.value.includes('.') || field.value.includes('smtp'))) {
      return field.value;
    }
  }
  
  return '';
}

function getCustomDomain() {
  // Look for custom SMTP domain field with fallback selectors
  const domainSelectors = [
    '#PolarisTextField6',
    'input[id*="PolarisTextField"]',
    'input[name*="domain"]',
    'input[data-testid*="domain"]',
    'input[placeholder*="domain"]'
  ];
  
  for (const selector of domainSelectors) {
    const field = document.querySelector(selector);
    if (field && field.value && field.value.includes('.')) {
      return field.value;
    }
  }
  
  return '';
}

function getCustomUser() {
  // More specific selectors for username field
  const userSelectors = [
    '#PolarisTextField10',  // Username field (based on image)
    'input[name="username"]',
    'input[name="user"]', 
    'input[placeholder*="username"]',
    'input[placeholder*="Username"]',
    'input[placeholder*="user"]',
    'input[placeholder*="User"]',
    'input[data-testid*="username"]',
    'input[data-testid*="user"]',
    '#PolarisTextField7',   // Fallback
    'input[id*="PolarisTextField"]'
  ];
  
  // First, try to find fields that look like usernames (not emails, not passwords)
  for (const selector of userSelectors) {
    const field = document.querySelector(selector);
    if (field && field.value) {
      const value = field.value.trim();
      // Skip if it looks like an email address
      if (value.includes('@')) {
        continue;
      }
      // Skip if it looks like a password (too long or has special chars)
      if (value.length > 20 || /[!@#$%^&*(),.?":{}|<>]/.test(value)) {
        continue;
      }
      console.log('Found username field:', selector, 'value:', value);
      return value;
    }
  }
  
  // Fallback: look for any text input that doesn't look like email or password
  const allTextFields = document.querySelectorAll('input[type="text"], input[type="email"]');
  for (const field of allTextFields) {
    if (field && field.value) {
      const value = field.value.trim();
      // Skip emails
      if (value.includes('@')) {
        continue;
      }
      // Skip if it looks like a password
      if (value.length > 20 || /[!@#$%^&*(),.?":{}|<>]/.test(value)) {
        continue;
      }
      // Skip if it looks like a hostname (contains dots)
      if (value.includes('.')) {
        continue;
      }
      // This might be a username
      console.log('Found potential username field:', field.id || field.name, 'value:', value);
      return value;
    }
  }
  
  return '';
}

function hasPasswordField() {
  const passwordField = document.querySelector('input[type="password"]');
  return !!passwordField;
}




// Update provider banner
function updateProviderBanner(provider, details = '') {
  if (provider) {
    elements.providerBanner.innerHTML = `<div class="provider-name">${provider.name}</div><div class="provider-details">${details}</div>`;
    elements.providerBanner.className = 'provider-banner detected';
  } else {
    elements.providerBanner.innerHTML = '<div class="provider-name">No provider detected</div><div class="provider-details">Navigate to Evey Email Settings page to auto-detect</div>';
    elements.providerBanner.className = 'provider-banner';
  }
}


// Load previously scraped data
async function loadScrapeData() {
  try {
    const result = await chrome.storage.session.get(['smtp_scrape']);
    scrapeData = result.smtp_scrape || null;
    
    if (scrapeData) {
      generatedCommand = buildCommandFromScrapedData(scrapeData);
    }
    
    updateCommandDisplay();
  } catch (error) {
    console.error('Error loading scrape data:', error);
    showStatus('Error loading page data', 'error');
  }
}

// Build Slack command from scraped data
function buildCommandFromScrapedData(data) {
  if (!data) {
    return 'No SMTP settings detected. Navigate to Evey Email Settings page and try again.';
  }

  // Determine provider and get configuration
  let provider = null;
  let host = '';
  let port = '587';
  let tls = 'starttls';
  let user = '';
  let pass = '';
  let from = '';

  // Get from email
  from = data.fromEmail || data.senderEmail || '';
  if (!from) {
    return 'No from email detected. Please check your Evey Email Settings.';
  }

  // Determine provider and configuration
  if (data.providerSelect) {
    provider = PROVIDERS[data.providerSelect];
    if (provider) {
      host = provider.host;
      port = provider.port;
      tls = provider.tls;
      
      // Handle Amazon SES region
      if (provider.name === 'Amazon SES' && data.sesRegion) {
        host = host.replace('<region>', data.sesRegion);
      }
      
      // Handle Custom SMTP - override with scraped values
      if (provider.name === 'Custom SMTP') {
        host = data.customHost || data.customDomain || '';
        user = data.customUser || '';
        pass = data.password || '';
      }
    }
  }

  // Check for Office 365 detection first (from any field)
  if (data.office365Host) {
    provider = PROVIDERS['office365_service'];
    host = provider.host;
    port = provider.port;
    tls = provider.tls;
    // For Office 365, use the custom user if available, otherwise use from email
    user = data.customUser || from;
    pass = data.password || '';
  }
  // Check for Gmail detection from custom host
  else if (data.customHost) {
    const customHost = data.customHost.toLowerCase();
    if (customHost === 'smtp.gmail.com') {
      provider = PROVIDERS['gmail_service'];
      host = provider.host;
      port = provider.port;
      tls = provider.tls;
      // For Gmail, use the custom user if available, otherwise use from email
      user = data.customUser || from;
      pass = data.password || data.apiToken || '';
    } else if (customHost === 'smtp-relay.gmail.com') {
      provider = PROVIDERS['gmail_workspace_service'];
      host = provider.host;
      port = provider.port;
      tls = provider.tls;
      // For Gmail Workspace Relay, use custom user if available
      user = data.customUser || '';
      pass = data.password || '';
    } else if (data.providerSelect === 'smtp_service') {
      // Custom SMTP
      host = data.customHost || data.customDomain || '';
      port = data.customPort || '587';
      tls = data.customTls || 'starttls';
      user = data.customUser || '';
      pass = data.password || '';
    }
  }

  // Handle Custom SMTP case where no specific provider is detected
  if (!provider && data.providerSelect === 'smtp_service') {
    // Custom SMTP - use the scraped values directly
    // Use customDomain as host if customHost is empty
    host = data.customHost || data.customDomain || '';
    user = data.customUser || '';
    pass = data.password || '';
  }
  
  // Get credentials based on provider
  if (provider) {
    if (provider.name === 'Mailchimp') {
      // For Mailchimp (Mandrill), username should be the from email, password is the API key
      user = from; // Use from email as username
      pass = data.apiToken || data.password || '';
    } else if (provider.name === 'SendGrid') {
      // For SendGrid SMTP, username must be 'apikey' and password is the API key
      user = 'apikey';
      pass = data.apiToken || data.password || '';
    } else if (provider.name === 'Brevo') {
      // For Brevo, use API transport instead of SMTP
      // This will be handled by the API command generation below
    } else if (provider.name === 'Amazon SES') {
      // For Amazon SES, use API Token as username and Secret API Token as password
      user = data.apiToken || data.customUser || '';
      pass = data.secretApiToken || data.password || '';
    } else if (provider.name === 'Office 365') {
      // For Office 365, use the custom user if available, otherwise use from email
      user = data.customUser || from;
      pass = data.password || '';
    }
  }

  // Build the command
  let command = '';
  
  // Special handling for Brevo - use API transport
  if (provider && provider.name === 'Brevo') {
    command = `/smtpcheck provider=brevo from=${from}`;
    if (data.toEmail) command += ` to=${data.toEmail}`;
    if (data.apiToken || data.password) {
      const apiKey = data.apiToken || data.password || '';
      command += ` apiKey="${apiKey}"`;
    }
    command += ` doSend=true`; // Default to real send for Brevo
  } else {
    // Standard SMTP command for all other providers
    command = `/smtpcheck host=${host} from=${from}`;
    if (data.toEmail) command += ` to=${data.toEmail}`;
    if (user) command += ` user=${user}`;
    if (pass) command += ` pass=${pass}`;
    if (port) command += ` port=${port}`;
    if (tls) command += ` tls=${tls}`;
    
    // Auto-add send=1 if there's a to email (user wants to send test email)
    if (data.toEmail) command += ` send=1`;
  }

  // Update provider banner
  if (provider) {
    if (provider.name === 'Brevo') {
      updateProviderBanner(provider, 'API Transport');
    } else {
      updateProviderBanner(provider, `${host}, ${tls}/${port}`);
    }
  } else {
    updateProviderBanner(null);
  }
  
  return command;
}

// Generate Command - combines test scraper and scrape settings
async function generateCommand() {
  console.log('Generate Command function called!');
  
  // Disable button and show loading state
  elements.generateCommand.disabled = true;
  elements.generateCommand.textContent = 'Generating...';
  showStatus('Testing scraper and generating command...', 'info');
  
  try {
    // Step 1: Run test scraper first (without status messages)
    console.log('Step 1: Running test scraper...');
    await testScraper(false);
    
    // Step 2: Wait a moment for data to be processed
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Step 3: Run scrape settings to get the final command (without status messages)
    console.log('Step 2: Running scrape settings...');
    await scrapeSettings(false);
    
    showStatus('Command generated successfully!', 'success');
  } catch (error) {
    console.error('Generate Command error:', error);
    showStatus('Error generating command: ' + error.message, 'error');
  } finally {
    // Re-enable button
    elements.generateCommand.disabled = false;
    elements.generateCommand.textContent = 'Generate Command';
  }
}

// Update command display
function updateCommandDisplay() {
  elements.command.textContent = generatedCommand || 'Click "Generate Command" to scrape settings and create a Slack command from Evey Email Settings';
  
  // Show validation if we have a command
  if (generatedCommand && !generatedCommand.includes('Click "Generate Command"')) {
    validateCommand(generatedCommand);
  } else {
    hideValidation();
  }
}

// Validate the generated command
function validateCommand(command) {
  const validation = checkCommandValidation(command);
  
  if (validation.isValid) {
    showValidation('Good to go!', 'success');
  } else {
    showValidation(validation.error, 'error');
  }
}

// Check command validation
function checkCommandValidation(command) {
  // Extract parameters from command
  const params = {};
  const matches = command.match(/(\w+)=([^\s]+)/g);
  if (matches) {
    matches.forEach(match => {
      const [key, value] = match.split('=');
      params[key] = value.replace(/"/g, ''); // Remove quotes
    });
  }
  
  // Check email format
  if (params.from && !isValidEmail(params.from)) {
    return { isValid: false, error: 'Invalid email format' };
  }
  
  if (params.to && !isValidEmail(params.to)) {
    return { isValid: false, error: 'Invalid "to" email format' };
  }
  
  // Check host format
  if (params.host && !isValidHost(params.host)) {
    return { isValid: false, error: 'Host looks invalid' };
  }
  
  // Check for placeholder regions in AWS hosts
  if (params.host && params.host.includes('<region>')) {
    return { isValid: false, error: 'AWS region not set (should be us-east-1, us-west-2, etc.)' };
  }
  
  // Check port
  if (params.port && !isValidPort(params.port)) {
    return { isValid: false, error: 'Port should be 25, 465, 587, 993, or 995' };
  }
  
  // Provider-specific validations
  if (params.host) {
    const host = params.host.toLowerCase();
    
    // Mailchimp validation
    if (host.includes('mandrillapp.com')) {
      if (params.pass) {
        // Check for marketing API key (32 chars + -usX suffix)
        if (/^[a-f0-9]{32}-us\d+$/i.test(params.pass)) {
          return { 
            isValid: false, 
            error: '🚨 Wrong API Key Type!\n\nYou\'re using a **Mailchimp Marketing API key** (ends with -usX) instead of a **Mandrill Transactional API key**.\n\n**Quick Fix:**\n• Go to Mailchimp → Account & Billing → Integrations → Mandrill\n• Copy the **SMTP credentials** or **API key** (not the Marketing API key)\n• Use the 22-character key for SMTP authentication\n\n**Key Format Examples:**\n• ❌ Marketing: `1a2b3c4d5e6f7g8h9i0j1234567890ab-us6`\n• ✅ Transactional: `1a2b3c4d5e6f7g8h9i0jkl`\n\n**Customer Message:** "You\'re using your Mailchimp Marketing API key for SMTP. Please get your Mandrill Transactional API key from Account & Billing → Integrations → Mandrill in your Mailchimp account."'
          };
        }
        // Check for transactional API key format (22 chars, no suffix)
        else if (/^[a-z0-9]{22}$/i.test(params.pass)) {
          // Valid transactional key format - no error
        }
        // Check for new md- format (32 hex chars after md-)
        else if (params.pass.startsWith('md-') && params.pass.length === 35) {
          // Valid md- format: md- + 32 hex characters
          if (!/^md-[a-f0-9]{32}$/i.test(params.pass)) {
            return { isValid: false, error: 'Mailchimp API key format invalid (md- followed by 32 hex chars)' };
          }
        } else {
          return { isValid: false, error: 'Expected 22-character Transactional API key (no -usX suffix) or md- prefixed key.' };
        }
      }
    }
    
    // Amazon SES validation
    if (host.includes('amazonaws.com')) {
      if (!params.user || params.user.length < 15) {
        return { isValid: false, error: 'Amazon SES API token too short (expected ~20 chars)' };
      }
      if (!params.pass || params.pass.length < 15) {
        return { isValid: false, error: 'Amazon SES secret token too short (expected ~20 chars)' };
      }
    }
    
    // Gmail validation
    if (host.includes('gmail.com')) {
      if (params.pass) {
        // Gmail App passwords are exactly 16 characters (no spaces) or 19 with spaces
        if (params.pass.length < 16) {
          return { isValid: false, error: 'Gmail App password too short (should be 16 characters)' };
        }
        if (params.pass.length > 19) {
          return { isValid: false, error: 'Gmail App password too long (should be 16 characters)' };
        }
        // Check if it looks like a proper App password (alphanumeric)
        if (!/^[A-Za-z0-9\s]+$/.test(params.pass)) {
          return { isValid: false, error: 'Gmail App password should contain only letters and numbers' };
        }
      }
    }
    
    // SendGrid validation
    if (host.includes('sendgrid.net')) {
      if (params.pass && params.pass.length < 60) {
        return { isValid: false, error: 'SendGrid API key too short (expected ~70 chars)' };
      }
    }
    
    // Office 365 validation
    if (host.includes('office365.com')) {
      if (params.pass) {
        // Check if it's a Microsoft 365 app password (16 lowercase letters, no symbols)
        const cleanPass = params.pass.replace(/\s/g, ''); // Remove spaces
        if (cleanPass.length === 16 && /^[a-z]+$/.test(cleanPass)) {
          // Valid app password format
          return { isValid: true };
        }
        
        // If it's not an app password, check if it looks like a regular password
        if (params.pass.includes('!') || /[A-Z]/.test(params.pass)) {
          return { 
            isValid: false, 
            error: 'Hi there! 👋\n\nBased on our check, it looks like **2-step verification (MFA)** isn\'t enabled yet on your Microsoft 365 account. To send via Outlook/Office 365 in Evey, you\'ll need to:\n\n1. **Turn on 2-step verification** for the mailbox you\'ll use to send.\n2. **Create an app password** (Microsoft will generate a 16-letter password).\n3. **Use that app password** in Evey\'s SMTP settings instead of your normal password.\n\nFull guide + video walkthrough here:\nhttps://intercom.help/evey-event-and-tickets/en/articles/12227774-setting-up-microsoft-365-outlook-smtp'
          };
        }
        
        // Generic validation for other cases
        if (params.pass.length < 8) {
          return { isValid: false, error: 'Office 365 password too short (minimum 8 characters)' };
        }
      }
    }
  }
  
  return { isValid: true };
}

// Helper validation functions
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function isValidHost(host) {
  // Basic host validation - should contain dots and not have spaces
  if (!host.includes('.') || host.includes(' ') || host.length < 4) {
    return false;
  }
  
  // Check for common typos in known hosts
  const hostLower = host.toLowerCase();
  if (hostLower.includes('gmail.co') && !hostLower.includes('gmail.com')) {
    return false; // Missing 'm' in gmail.com
  }
  
  return true;
}

function isValidPort(port) {
  const validPorts = ['25', '465', '587', '993', '995'];
  return validPorts.includes(port);
}

// Show validation message
function showValidation(message, type) {
  // Store the plain text version for copying (without bold formatting)
  const plainTextMessage = message
    .replace(/\*\*(.*?)\*\*/g, '$1'); // Remove ** formatting for plain text
  
  // Handle multi-line messages by converting \n to <br> and preserving formatting
  const formattedMessage = message
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // Convert **text** to <strong>text</strong>
    .replace(/\n/g, '<br>'); // Convert \n to <br>
  
  elements.validationMessage.innerHTML = formattedMessage;
  elements.validationStatus.className = `validation-status ${type}`;
  elements.validationStatus.style.display = 'block';
  
  // Store plain text for copying and show copy button for error messages
  elements.validationMessage.dataset.plainText = plainTextMessage;
  if (type === 'error') {
    elements.copyValidationBtn.style.display = 'inline-block';
  } else {
    elements.copyValidationBtn.style.display = 'none';
  }
}

// Hide validation message
function hideValidation() {
  elements.validationStatus.style.display = 'none';
  elements.copyValidationBtn.style.display = 'none';
}

// Copy to clipboard
async function copyToClipboard() {
  try {
    await navigator.clipboard.writeText(elements.command.textContent);
    showStatus('Command copied to clipboard!', 'success');
  } catch (error) {
    console.error('Copy failed:', error);
    showStatus('Copy failed. Please select and copy manually.', 'error');
  }
}

// Copy validation message to clipboard
async function copyValidationMessage() {
  try {
    const plainTextMessage = elements.validationMessage.dataset.plainText;
    if (plainTextMessage) {
      await navigator.clipboard.writeText(plainTextMessage);
      showStatus('Validation message copied to clipboard!', 'success');
    }
  } catch (error) {
    console.error('Copy validation message failed:', error);
    showStatus('Copy failed. Please select and copy manually.', 'error');
  }
}



// Helper function to score provider completeness
function getProviderCompletenessScore(data) {
  let score = 0;
  
  // Base score for having a provider
  if (data.providerSelect) score += 10;
  
  // Score for having email
  if (data.fromEmail || data.senderEmail) score += 5;
  
  // Score for provider-specific fields
  if (data.providerSelect === 'smtp_service') {
    // Custom SMTP needs host
    if (data.customHost) score += 10;
    if (data.customUser) score += 5;
    if (data.password) score += 5;
    
    // Bonus for Gmail detection
    if (data.customHost && (data.customHost.toLowerCase() === 'smtp.gmail.com' || data.customHost.toLowerCase() === 'smtp-relay.gmail.com')) {
      score += 5;
    }
    
    // Bonus for Office 365 detection
    if (data.office365Host) {
      score += 15; // High priority for Office 365
    }
  } else if (data.providerSelect === 'gmail_service') {
    // Gmail needs full email as username and App Password
    if (data.customUser && data.customUser.includes('@')) score += 10;
    if (data.password) score += 10;
  } else if (data.providerSelect === 'gmail_workspace_service') {
    // Gmail Workspace Relay usually doesn't need auth
    if (data.customHost) score += 10;
  } else if (data.providerSelect === 'send_grid_service') {
    // SendGrid needs API token
    if (data.apiToken) score += 10;
    if (data.customUser) score += 5;
  } else if (data.providerSelect === 'mailchimp_service') {
    // Mailchimp needs API token (usually in customUser)
    if (data.customUser) score += 10;
  } else if (data.providerSelect === 'aws_ses_service') {
    // SES needs region and credentials
    if (data.sesRegion) score += 5;
    if (data.customUser) score += 5;
    if (data.password) score += 5;
  }
  
  // General Office 365 detection (regardless of provider select)
  if (data.office365Host) {
    score += 20; // Highest priority for Office 365
  }
  
  return score;
}



// Show status message
function showStatus(message, type = 'info') {
  elements.status.textContent = message;
  elements.status.className = `status-message ${type}`;
  elements.status.style.display = 'block';
  
  // Clear status after 3 seconds
  setTimeout(() => {
    elements.status.textContent = '';
    elements.status.className = 'status-message';
    elements.status.style.display = 'none';
  }, 3000);
}

// Global error handler
window.addEventListener('error', (event) => {
  console.error('JavaScript error:', event.error);
  showStatus('JavaScript error: ' + event.error.message, 'error');
});

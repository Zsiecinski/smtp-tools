// Content script for Shopify Admin + App Scraper
// Runs in all frames (including iframes) to capture form data from both origins

const DIAGNOSTICS = true;

const dlog = (...args) => DIAGNOSTICS && console.log("[SCRAPER]", ...args);

const waitFor = (sel, root = document, timeout = 15000) =>
  new Promise((resolve, reject) => {
    const first = root.querySelector(sel);
    if (first) return resolve(first);
    const obs = new MutationObserver(() => {
      const el = root.querySelector(sel);
      if (el) { obs.disconnect(); resolve(el); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => { obs.disconnect(); reject(new Error(`Timeout for ${sel}`)); }, timeout);
  });

(async () => {
  try {
    dlog("origin=", location.origin, "frameId=", window.name || 'main');
    const payload = { origin: location.origin, url: location.href, data: {} };
    
    // Add a small delay to ensure page is loaded
    await new Promise(resolve => setTimeout(resolve, 1000));

    if (location.origin.endsWith("admin.shopify.com")) {
      dlog("Running in Shopify Admin origin");
      
      // Scrape admin navigation items
      const nav = await waitFor('nav.Polaris-Navigation').catch(() => null);
      payload.data.navItems = nav ? [...nav.querySelectorAll('.Polaris-Navigation__Item .Polaris-Text--bodyMd')]
        .map(n => n.textContent.trim()).filter(Boolean) : [];
      
      // Find app iframe and log its source
      const appIframe = document.querySelector('iframe[name="app-iframe"]');
      payload.data.appFrameSrc = appIframe?.src || null;
      
      dlog("admin data", payload.data);
    }

    if (location.origin.includes("evey") || location.origin.includes("staytuned")) {
      dlog("Running in Evey app origin");
      
      // Scrape page heading
      const heading = await waitFor('h1, [role="heading"]').catch(() => null);
      payload.data.pageHeading = heading?.textContent?.trim() || "";

      // Scrape form fields with multiple selector strategies
      const pick = (sels) => sels.map(s => document.querySelector(s)).find(Boolean);
      
      const senderEl = pick(['input[name="sender_email"]','input#sender_email','input[placeholder*="email"]']);
      const fromEl   = pick(['input[name="from_name"]','input#from_name','input[placeholder*="from"]']);
      const replyEl  = pick(['input[name="reply_to"]','input#reply_to','input[placeholder*="reply"]']);

      payload.data.senderEmail = senderEl?.value ?? "";
      payload.data.fromName    = fromEl?.value ?? "";
      payload.data.replyTo     = replyEl?.value ?? "";

      // Scrape switches/toggles
      payload.data.switches = [...document.querySelectorAll('[role="switch"]')].map(s => ({
        label: s.getAttribute('aria-label') || s.textContent?.trim() || '',
        checked: s.getAttribute('aria-checked') || ''
      }));

      // Scrape SMTP-specific fields
      payload.data.providerSelect = getProviderSelect();
      payload.data.fromEmail = getFromEmail();
      payload.data.toEmail = getToEmail();
      payload.data.sesRegion = getSesRegion();
      payload.data.customHost = getCustomHost();
      payload.data.customDomain = getCustomDomain();
      payload.data.customUser = getCustomUser();
      payload.data.passPresent = hasPasswordField();
      payload.data.apiToken = getApiToken();
      payload.data.password = getPassword();
      payload.data.office365Host = getOffice365Host();

      dlog("app data", payload.data);
    } else {
      // Also try to scrape SMTP fields from any origin (in case the app is in a different domain)
      dlog("Running in other origin, attempting SMTP field detection");
      dlog("Current URL:", location.href);
      dlog("Document ready state:", document.readyState);
      dlog("Number of inputs found:", document.querySelectorAll('input').length);
      dlog("Number of selects found:", document.querySelectorAll('select').length);
      
      // Scrape SMTP-specific fields
      payload.data.providerSelect = getProviderSelect();
      payload.data.fromEmail = getFromEmail();
      payload.data.toEmail = getToEmail();
      payload.data.sesRegion = getSesRegion();
      payload.data.customHost = getCustomHost();
      payload.data.customDomain = getCustomDomain();
      payload.data.customUser = getCustomUser();
      payload.data.passPresent = hasPasswordField();
      payload.data.apiToken = getApiToken();
      payload.data.password = getPassword();
      payload.data.office365Host = getOffice365Host();
      
      dlog("Scraped SMTP data:", payload.data);
      
      // Check if we found any SMTP data
      const hasSmptData = payload.data.providerSelect || payload.data.fromEmail || payload.data.customHost || payload.data.customUser;
      if (hasSmptData) {
        dlog("Found SMTP data in other origin:", payload.data);
      } else {
        dlog("No SMTP data found in other origin");
      }
    }

    // Send structured message to background
    chrome.runtime.sendMessage({
      type: "scrapeResult",
      payload: payload
    });

    dlog("Sent scrape result to background");
  } catch (e) {
    dlog("error", e);
    chrome.runtime.sendMessage({ 
      type: "scrapeResult", 
      payload: { origin: location.origin, url: location.href, error: String(e) } 
    });
  }
})();

// Helper functions for scraping specific fields
function getProviderSelect() {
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
    '#PolarisTextField3',
    '#PolarisTextField9', 
    '#PolarisTextField12',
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
  console.log('Looking for SES region...');
  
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
    console.log(`Checking selector ${selector}:`, select);
    if (select && select.options && select.options.length > 0) {
      console.log(`Select found with ${select.options.length} options`);
      console.log('Selected index:', select.selectedIndex);
      const selectedOption = select.options[select.selectedIndex];
      console.log('Selected option:', selectedOption);
      if (selectedOption) {
        console.log('Selected option value:', selectedOption.value);
        console.log('Selected option text:', selectedOption.textContent);
      }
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
  console.log('Looking for region text in .Polaris-Select__SelectedOption elements...');
  const regionTexts = document.querySelectorAll('.Polaris-Select__SelectedOption');
  console.log('Found region text elements:', regionTexts.length);
  for (const textEl of regionTexts) {
    const text = textEl.textContent;
    console.log('Region text element:', text);
    if (text && (text.includes('us-') || text.includes('eu-') || text.includes('ap-') || 
                 text.includes('af-') || text.includes('me-') || text.includes('sa-') ||
                 text.includes('ca-'))) {
      // Extract region from text like "Europe (Ireland) - eu-west-1"
      const match = text.match(/- ([a-z]+-[a-z]+-[0-9]+)$/);
      if (match) {
        console.log('Found SES region from text:', match[1]);
        return match[1];
      }
    }
  }
  
  // Also try a more direct approach - look for any span with region text
  console.log('Looking for any span with region text...');
  const allSpans = document.querySelectorAll('span');
  for (const span of allSpans) {
    const text = span.textContent;
    if (text && (text.includes('us-') || text.includes('eu-') || text.includes('ap-') || 
                 text.includes('af-') || text.includes('me-') || text.includes('sa-') ||
                 text.includes('ca-'))) {
      console.log('Found span with region text:', text);
      const match = text.match(/- ([a-z]+-[a-z]+-[0-9]+)$/);
      if (match) {
        console.log('Extracted region from span:', match[1]);
        return match[1];
      }
    }
  }
  
  console.log('No SES region found');
  return '';
}

function getCustomHost() {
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
}

function getCustomDomain() {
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

function getApiToken() {
  const tokenFields = [
    '#PolarisTextField2',
    '#PolarisTextField10',
    '#PolarisTextField11',
    'input[id*="PolarisTextField"]',
    'input[name*="token"]',
    'input[name*="key"]',
    'input[name*="api"]',
    'input[data-testid*="token"]',
    'input[data-testid*="key"]',
    'input[data-testid*="api"]'
  ];
  
  for (const selector of tokenFields) {
    const field = document.querySelector(selector);
    if (field && field.value) {
      return field.value;
    }
  }
  
  return '';
}

function getPassword() {
  const passwordField = document.querySelector('input[type="password"]');
  if (passwordField) {
    return passwordField.value || '';
  }
  return '';
}

function getOffice365Host() {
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
}

// Listen for messages from popup (for backward compatibility)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'scrapeSettings') {
    dlog('Scraping request received from popup');
  const scrapeData = {
    frameUrl: location.href,
      providerSelect: getProviderSelect(),
      fromEmail: getFromEmail(),
    sesRegion: getSesRegion(),
    customHost: getCustomHost(),
    customDomain: getCustomDomain(),
    customUser: getCustomUser(),
    passPresent: hasPasswordField()
  };
    sendResponse({ success: true, data: scrapeData });
  } else if (request.action === 'readPassword') {
    dlog('Password read request received from popup');
    const password = readPassword();
    sendResponse({ success: true, password: password });
  } else if (request.action === 'readApiToken') {
    dlog('API token read request received from popup');
    const apiToken = readApiToken();
    sendResponse({ success: true, apiToken: apiToken });
  }
});

// Helper functions for reading sensitive data
function readPassword() {
  const passwordField = document.querySelector('input[type="password"]');
  if (passwordField) {
    return passwordField.value || '';
  }
  return '';
}

function readApiToken() {
  const tokenFields = [
    '#PolarisTextField2',
    '#PolarisTextField10',
    '#PolarisTextField11',
    'input[id*="PolarisTextField"]',
    'input[name*="token"]',
    'input[name*="key"]',
    'input[name*="api"]',
    'input[data-testid*="token"]',
    'input[data-testid*="key"]',
    'input[data-testid*="api"]'
  ];
  
  for (const selector of tokenFields) {
    const field = document.querySelector(selector);
    if (field && field.value) {
      return field.value;
    }
  }
  
  return '';
}
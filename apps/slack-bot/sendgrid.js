// sendgrid.js - SendGrid API integration for checking Sender Authentication

/**
 * Check SendGrid Sender Authentication status for a domain
 * @param {string} apiKey - SendGrid API key
 * @param {string} fromEmail - From email address to check domain
 * @returns {Promise<{ok: boolean, authenticated: boolean, domain: string, error?: string, dnsRecords?: Array}>}
 */
export async function checkSendGridSenderAuth(apiKey, fromEmail) {
  if (!apiKey || !fromEmail) {
    return { ok: false, error: "API key and from email required" };
  }

  // Extract domain from email
  const domain = fromEmail.split('@')[1];
  if (!domain) {
    return { ok: false, error: "Invalid email format" };
  }

  try {
    // Check if API key is valid by making a test request
    const testResponse = await fetch('https://api.sendgrid.com/v3/user/account', {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    if (!testResponse.ok) {
      if (testResponse.status === 401) {
        return { ok: false, error: "Invalid SendGrid API key" };
      }
      return { ok: false, error: `SendGrid API error: ${testResponse.status}` };
    }

    // Check domain authentication status
    const domainResponse = await fetch(`https://api.sendgrid.com/v3/whitelabel/domains`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    if (!domainResponse.ok) {
      return { ok: false, error: `Failed to fetch domain auth status: ${domainResponse.status}` };
    }

    const domains = await domainResponse.json();
    
    // Look for our domain in the authenticated domains
    const ourDomain = domains.find(d => d.domain === domain);
    
    if (!ourDomain) {
      return { 
        ok: true, 
        authenticated: false, 
        domain,
        error: "Domain not found in SendGrid authenticated domains"
      };
    }

    // Check if domain is verified
    const isVerified = ourDomain.valid && ourDomain.valid.valid;
    const dnsRecords = ourDomain.dns || [];

    return {
      ok: true,
      authenticated: isVerified,
      domain,
      dnsRecords: dnsRecords.filter(record => record.type === 'cname'),
      valid: ourDomain.valid
    };

  } catch (error) {
    console.error('SendGrid API check error:', error);
    return { 
      ok: false, 
      error: `API check failed: ${error.message}` 
    };
  }
}

/**
 * Check DNS records for SendGrid domain authentication
 * @param {string} domain - Domain to check
 * @returns {Promise<{ok: boolean, records: Array, error?: string}>}
 */
export async function checkSendGridDNS(domain) {
  if (!domain) {
    return { ok: false, error: "Domain required" };
  }

  try {
    // Check for common SendGrid DNS records
    const dns = await import('dns').then(m => m.promises);
    const records = [];

    // Check for SendGrid CNAME records
    const cnameRecords = await dns.resolveCname(`em${domain}`).catch(() => []);
    const s1Records = await dns.resolveCname(`s1._domainkey.${domain}`).catch(() => []);
    const s2Records = await dns.resolveCname(`s2._domainkey.${domain}`).catch(() => []);

    if (cnameRecords.length > 0) {
      records.push({
        type: 'CNAME',
        name: `em${domain}`,
        value: cnameRecords[0],
        purpose: 'Email authentication'
      });
    }

    if (s1Records.length > 0) {
      records.push({
        type: 'CNAME',
        name: `s1._domainkey.${domain}`,
        value: s1Records[0],
        purpose: 'DKIM authentication'
      });
    }

    if (s2Records.length > 0) {
      records.push({
        type: 'CNAME',
        name: `s2._domainkey.${domain}`,
        value: s2Records[0],
        purpose: 'DKIM authentication'
      });
    }

    return {
      ok: true,
      records,
      hasAuthRecords: records.length > 0
    };

  } catch (error) {
    console.error('DNS check error:', error);
    return { 
      ok: false, 
      error: `DNS check failed: ${error.message}`,
      records: [],
      hasAuthRecords: false
    };
  }
}

/**
 * Get SendGrid account info for validation
 * @param {string} apiKey - SendGrid API key
 * @returns {Promise<{ok: boolean, account?: object, error?: string}>}
 */
export async function getSendGridAccount(apiKey) {
  try {
    const response = await fetch('https://api.sendgrid.com/v3/user/account', {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      return { ok: false, error: `API error: ${response.status}` };
    }

    const account = await response.json();
    return { ok: true, account };

  } catch (error) {
    return { ok: false, error: error.message };
  }
}

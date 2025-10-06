import { promises as dns } from 'node:dns';

/**
 * Extract domain from email address
 * @param {string} email - Email address
 * @returns {string} Domain part
 */
export function getDomainFromEmail(email) {
  if (!email || !email.includes('@')) return null;
  return email.split('@')[1].toLowerCase();
}

/**
 * Lookup MX records for a domain, sorted by priority
 * @param {string} domain - Domain to lookup
 * @returns {Promise<Array>} Array of MX records sorted by priority
 */
export async function lookupMX(domain) {
  try {
    const records = await dns.resolveMx(domain);
    return records.sort((a, b) => a.priority - b.priority);
  } catch (error) {
    return [];
  }
}

/**
 * Lookup TXT records for a domain
 * @param {string} domain - Domain to lookup
 * @returns {Promise<Array>} Array of TXT record strings
 */
export async function lookupTXT(domain) {
  try {
    const records = await dns.resolveTxt(domain);
    return records.flat();
  } catch (error) {
    return [];
  }
}

/**
 * Parse SPF record from TXT records
 * @param {Array<string>} txtRecords - Array of TXT record strings
 * @returns {Object} Parsed SPF information
 */
export function parseSPF(txtRecords) {
  const spfRecord = txtRecords.find(record => 
    record.toLowerCase().startsWith('v=spf1')
  );
  
  if (!spfRecord) {
    return {
      has_spf: false,
      record: null,
      mechanisms: [],
      includes: []
    };
  }

  const mechanisms = [];
  const includes = [];
  
  // Parse mechanisms
  const parts = spfRecord.split(/\s+/);
  for (const part of parts) {
    if (part.startsWith('include:')) {
      const include = part.substring(8);
      includes.push(include);
      mechanisms.push(`include:${include}`);
    } else if (part.startsWith('ip4:') || part.startsWith('ip6:')) {
      mechanisms.push(part);
    } else if (part === 'a' || part === 'mx' || part === 'ptr') {
      mechanisms.push(part);
    } else if (part === '~all' || part === '-all' || part === '+all') {
      mechanisms.push(part);
    }
  }

  return {
    has_spf: true,
    record: spfRecord,
    mechanisms,
    includes
  };
}

/**
 * Parse DMARC record from TXT records
 * @param {Array<string>} txtRecords - Array of TXT record strings
 * @returns {Object} Parsed DMARC information
 */
export function parseDMARC(txtRecords) {
  const dmarcRecord = txtRecords.find(record => 
    record.toLowerCase().startsWith('v=dmarc1')
  );
  
  if (!dmarcRecord) {
    return {
      has_dmarc: false,
      record: null,
      policy: null,
      rua: [],
      ruf: [],
      pct: null,
      alignment: {
        spf: null,
        dkim: null
      }
    };
  }

  const policy = extractTag(dmarcRecord, 'p') || 'none';
  const rua = extractTag(dmarcRecord, 'rua')?.split(',').map(s => s.trim()) || [];
  const ruf = extractTag(dmarcRecord, 'ruf')?.split(',').map(s => s.trim()) || [];
  const pct = extractTag(dmarcRecord, 'pct') ? parseInt(extractTag(dmarcRecord, 'pct')) : null;
  const adkim = extractTag(dmarcRecord, 'adkim') || 'r';
  const aspf = extractTag(dmarcRecord, 'aspf') || 'r';

  return {
    has_dmarc: true,
    record: dmarcRecord,
    policy,
    rua,
    ruf,
    pct,
    alignment: {
      spf: aspf,
      dkim: adkim
    }
  };
}

/**
 * Lookup DKIM selectors for a domain
 * @param {string} domain - Domain to lookup
 * @param {Array<string>} selectors - Array of selector names
 * @returns {Promise<Object>} Map of selector to DKIM info
 */
export async function lookupDKIM(domain, selectors = []) {
  const results = {};
  
  for (const selector of selectors) {
    try {
      const dkimDomain = `${selector}._domainkey.${domain}`;
      const records = await dns.resolveTxt(dkimDomain);
      const dkimRecord = records.flat().find(record => 
        record.includes('v=DKIM1')
      );
      
      if (dkimRecord) {
        const keyFragment = extractTag(dkimRecord, 'p');
        results[selector] = {
          exists: true,
          keyFragment: keyFragment ? keyFragment.substring(0, 40) + '...' : null
        };
      } else {
        results[selector] = { exists: false };
      }
    } catch (error) {
      results[selector] = { exists: false };
    }
  }
  
  return results;
}

/**
 * Get comprehensive DNS summary for a domain
 * @param {string} domain - Domain to analyze
 * @param {Array<string>} dkimSelectors - Optional DKIM selectors to check
 * @returns {Promise<Object>} Complete DNS summary
 */
export async function getDNSSummary(domain, dkimSelectors = []) {
  const [mxRecords, txtRecords] = await Promise.all([
    lookupMX(domain),
    lookupTXT(domain)
  ]);
  
  const spf = parseSPF(txtRecords);
  const dmarc = parseDMARC(txtRecords);
  const dkim = dkimSelectors.length > 0 ? await lookupDKIM(domain, dkimSelectors) : {};
  
  return {
    domain,
    mx: mxRecords,
    spf,
    dmarc,
    dkim
  };
}

/**
 * Helper function to extract tag values from DNS records
 * @param {string} record - DNS record string
 * @param {string} tag - Tag name to extract
 * @returns {string|null} Tag value or null
 */
function extractTag(record, tag) {
  const regex = new RegExp(`${tag}=([^;\\s]+)`, 'i');
  const match = record.match(regex);
  return match ? match[1] : null;
}

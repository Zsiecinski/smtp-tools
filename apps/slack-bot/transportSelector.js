/**
 * Transport selector for choosing between SMTP and API transports
 */

/**
 * Selects the appropriate transport based on the provided options
 * @param {Object} opts - Options containing provider, apiKey, etc.
 * @returns {string} - Transport type: 'brevo_api' or 'smtp'
 */
export function selectTransport(opts) {
  // Check if we should use SendGrid API
  if (opts.provider === 'sendgrid' && opts.apiKey) {
    console.log("🚀 Using transport: sendgrid_api");
    return 'sendgrid_api';
  }
  
  // Check if we should use Brevo API
  if (opts.provider === 'brevo' && opts.apiKey) {
    console.log("🚀 Using transport: brevo_api");
    return 'brevo_api';
  }
  
  // Default to SMTP for all other cases
  console.log("🚀 Using transport: smtp");
  return 'smtp';
}

/**
 * Validates that required credentials are present for the selected transport
 * @param {string} transport - Transport type ('brevo_api' or 'smtp')
 * @param {Object} opts - Options containing credentials
 * @returns {Object} - Validation result with errors array
 */
export function validateTransportCredentials(transport, opts) {
  const errors = [];
  
  if (transport === 'sendgrid_api') {
    if (!opts.apiKey) {
      errors.push("For SendGrid API, provide apiKey (SG.…) or switch to SMTP with user=apikey pass=<API key>.");
    }
    if (!opts.from) {
      errors.push("From email address is required for SendGrid API.");
    }
  } else if (transport === 'brevo_api') {
    if (!opts.apiKey) {
      errors.push("For Brevo API, provide apiKey (xkeysib-…) or switch to SMTP with user=<SMTP Login> pass=<SMTP key>.");
    }
    if (!opts.from) {
      errors.push("From email address is required for Brevo API.");
    }
  } else if (transport === 'smtp') {
    if (!opts.host) {
      errors.push("SMTP host is required for SMTP transport.");
    }
    if (!opts.from) {
      errors.push("From email address is required for SMTP transport.");
    }
  }
  
  return { errors };
}

/**
 * Creates redacted options for logging (removes secrets)
 * @param {Object} opts - Original options
 * @returns {Object} - Options with secrets redacted
 */
export function redactSecrets(opts) {
  const redacted = { ...opts };
  
  if (redacted.apiKey) {
    redacted.apiKey = '***';
  }
  if (redacted.password) {
    redacted.password = '***';
  }
  if (redacted.pass) {
    redacted.pass = '***';
  }
  
  return redacted;
}

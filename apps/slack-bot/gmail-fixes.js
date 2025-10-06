// gmail-fixes.js - Gmail-specific SMTP configuration fixes
export function applyProviderFixes(input) {
  const opts = { ...input };
  const host = (opts.server || opts.host || '').toLowerCase();
  const isGmail = host === 'smtp.gmail.com';
  const isGmailRelay = host === 'smtp-relay.gmail.com';
  const isBrevo = host === 'smtp-relay.brevo.com';

  // Workspace relay: usually IP-allowed, no auth
  if (isGmailRelay && opts.doAuth !== false) {
    opts.doAuth = false;
  }

  if (isGmail) {
    // Username must be full mailbox
    const looksLikeEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(opts.username || '');
    if (opts.doAuth && !looksLikeEmail) {
      opts.username = opts.from; // fall back to From address
    }

    // App Password may be pasted with spaces – strip them
    if (opts.password) {
      opts.password = String(opts.password).replace(/\s+/g, '');
    }

    // Mode selection
    const tls = String(opts.tls || '').toLowerCase();
    if (tls === 'ssl' || Number(opts.port) === 465) {
      opts.port = 465;
      opts.secure = true;          // direct TLS
      opts.tls = 'ssl';
    } else {
      opts.port = 587;
      opts.secure = false;         // plain first, then STARTTLS
      opts.requireTLS = true;
      opts.tls = 'starttls';
    }

    // Harden TLS + timeouts
    opts.tlsOptions = {
      ...(opts.tlsOptions || {}),
      servername: host,
      minVersion: 'TLSv1.2',
    };
    opts.connectionTimeout ??= 10_000;
    opts.greetingTimeout ??= 10_000;
    opts.socketTimeout ??= 15_000;
  }

  // Brevo-specific fixes
  if (isBrevo) {
    // For Brevo, username should be the email address, password is the API key
    const looksLikeEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(opts.username || '');
    if (opts.doAuth && !looksLikeEmail) {
      opts.username = opts.from; // Use from email as username
    }

    // Mode selection for Brevo - prefer STARTTLS on port 587
    const tls = String(opts.tls || '').toLowerCase();
    if (tls === 'ssl' || Number(opts.port) === 465) {
      opts.port = 465;
      opts.secure = true;          // direct TLS
      opts.tls = 'ssl';
    } else {
      opts.port = 587;
      opts.secure = false;         // plain first, then STARTTLS
      opts.requireTLS = true;
      opts.tls = 'starttls';
    }

    // Brevo TLS configuration
    opts.tlsOptions = {
      ...(opts.tlsOptions || {}),
      servername: host,
      minVersion: 'TLSv1.2',
    };
    opts.connectionTimeout ??= 10_000;
    opts.greetingTimeout ??= 10_000;
    opts.socketTimeout ??= 15_000;
  }

  return opts;
}

// Validation helper for Gmail-specific requirements
export function validateGmailAuth(opts) {
  const host = (opts.server || opts.host || '').toLowerCase();
  const isGmail = host === 'smtp.gmail.com';
  
  if (!isGmail || !opts.doAuth) {
    return { valid: true };
  }

  const errors = [];
  const warnings = [];

  // Check if username is a valid email after normalization
  const looksLikeEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(opts.username || '');
  if (!looksLikeEmail) {
    errors.push(`Gmail: Username must be a full email address (got: ${opts.username || 'undefined'})`);
  }

  // Check if password looks like an App Password (16 chars, no spaces after stripping)
  if (opts.password) {
    const cleanPass = String(opts.password).replace(/\s+/g, '');
    if (cleanPass.length !== 16) {
      warnings.push(`Gmail: App Password should be 16 characters (got: ${cleanPass.length} after removing spaces)`);
    }
  } else {
    errors.push('Gmail: App Password is required for authentication');
  }

  return { valid: errors.length === 0, errors, warnings };
}

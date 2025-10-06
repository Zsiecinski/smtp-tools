/**
 * Build a /smtpcheck slash command string from parsed arguments
 * @param {Object} args - Parsed arguments object
 * @returns {string} Formatted slash command string
 */
export function buildSlashCommand(args) {
  if (!args || typeof args !== 'object') {
    return '';
  }

  // Required fields
  if (!args.host || !args.from) {
    return '';
  }

  const parts = ['/smtpcheck'];
  
  // Required fields
  parts.push(`host=${args.host}`);
  parts.push(`from=${args.from}`);

  // User field - default to from if not provided
  const user = args.user || args.from;
  parts.push(`user=${user}`);

  // Password field - wrap in quotes and escape internal quotes
  if (args.pass) {
    const escapedPass = args.pass.replace(/"/g, '\\"');
    parts.push(`pass="${escapedPass}"`);
  }

  // Port field - default based on tls type
  let port = args.port;
  if (!port) {
    port = args.tls === 'ssl' ? 465 : 587;
  }
  parts.push(`port=${port}`);

  // TLS field - default to starttls
  const tls = args.tls || 'starttls';
  parts.push(`tls=${tls}`);

  // To field - default to from if not provided
  if (args.to) {
    parts.push(`to=${args.to}`);
  } else if (!args.to && args.from) {
    parts.push(`to=${args.from}`);
  }

  // Send field - only include if truthy
  if (args.send) {
    parts.push('send=1');
  }

  return parts.join(' ');
}
